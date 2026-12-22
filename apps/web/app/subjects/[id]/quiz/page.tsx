"use client";
import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { CountSlider } from "@/components/count-slider";
import { Loading, Stat, StatStrip } from "@/components/ui";
import { generateQuiz } from "@/lib/api";
import { allocateQuestions, buildReport, formatDuration, personalPace, pickQuestions, scoreResponse, timeLimitFor, topicStandings } from "@/lib/cbl";
import { syllabusTopics } from "@/lib/generate";
import { addReport, newId, updateSubject, useStore } from "@/lib/store";
import type { Question } from "@/lib/types";

/** The api writes at most 30 questions per quiz and 10 per topic. */
const MAX_QUESTIONS = 30;
const MAX_PER_TOPIC = 10;
const LOW_TIME_SEC = 10;

export default function Quiz({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const state = useStore();
  const router = useRouter();

  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<(number | null)[]>([]);
  /** answer changes per question: a hesitation signal */
  const [switches, setSwitches] = useState<number[]>([]);
  /** Seconds left on the current question's timer. */
  const [remaining, setRemaining] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [count, setCount] = useState(10);
  /** Generated questions waiting for the user to press Start (fullscreen needs a fresh click). */
  const [prepared, setPrepared] = useState<Question[] | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [prepError, setPrepError] = useState<string | null>(null);

  const questionStartedAt = useRef(0);
  /** One entry per finished question. */
  const log = useRef<{ timeSec: number; timedOut: boolean }[]>([]);

  const subject = state?.subjects.find((s) => s.id === id);
  const reports = state ? state.reports.filter((r) => r.subjectId === id) : [];
  const isDiagnostic = reports.length === 0;
  /** Subjects made from a syllabus get fresh LLM questions; demo subjects draw from their fixed bank. */
  const generated = !!subject?.syllabus;
  const available = generated ? Infinity : (subject?.questions.length ?? 0);
  const maxCount = Math.max(1, Math.min(MAX_QUESTIONS, generated ? (subject?.topics.length ?? 0) * MAX_PER_TOPIC : available));
  const planned = Math.min(count, maxCount);
  const pace = personalPace(reports);
  const limitOf = (q: Question) => timeLimitFor(q, pace);

  const finish = () => {
    if (!questions || !subject) return;
    setFinishing(true);
    const responses = questions.map((q, i) =>
      scoreResponse(q, chosen[i] ?? null, Math.max(1, Math.round(log.current[i].timeSec)), switches[i] ?? 0, pace, {
        limitSec: limitOf(q),
        timedOut: log.current[i].timedOut,
      }),
    );
    const report = buildReport({
      id: newId("r"),
      subjectId: subject.id,
      createdAt: new Date().toISOString(),
      kind: isDiagnostic ? "diagnostic" : "practice",
      timeLimitSec: questions.reduce((s, q) => s + limitOf(q), 0),
      responses,
    });
    addReport(report);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    router.push(`/subjects/${subject.id}?thanks=${report.id}`);
  };

  /** Closes the current question (by button or by timer) and opens the next one. */
  const advance = (timedOut: boolean) => {
    if (!questions || log.current.length !== index) return; // already closed
    const now = Date.now();
    const limit = limitOf(questions[index]);
    log.current.push({ timeSec: timedOut ? limit : Math.min(limit, (now - questionStartedAt.current) / 1000), timedOut });
    if (index === questions.length - 1) return finish();
    questionStartedAt.current = now;
    setRemaining(limitOf(questions[index + 1]));
    setIndex(index + 1);
  };

  // Each question has its own countdown. At zero the picked answer (if any) is kept and the quiz moves on.
  const tick = useRef(() => {});
  useEffect(() => {
    tick.current = () => {
      if (!questions || log.current.length !== index) return;
      const left = limitOf(questions[index]) - (Date.now() - questionStartedAt.current) / 1000;
      if (left <= 0) advance(true);
      else setRemaining(left);
    };
  });
  const running = !!questions && !finishing;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick.current(), 200);
    return () => clearInterval(t);
  }, [running]);

  if (!state) return <Loading />;
  if (!subject) notFound();

  if (!generated && subject.questions.length === 0) {
    return (
      <div className="card empty">
        This subject has no topics to quiz on yet. <Link href={`/subjects/${id}`}>Back to subject</Link>
      </div>
    );
  }

  const standings = topicStandings(subject, reports, state.studied[id] ?? []);

  const prepare = async () => {
    setPreparing(true);
    setPrepError(null);
    try {
      const info = new Map(syllabusTopics(subject).map((t) => [t.id, t]));
      const topics = allocateQuestions(subject, standings, !isDiagnostic, planned).map(({ topicId, count: n }) => ({
        id: topicId,
        name: info.get(topicId)?.name ?? subject.topics.find((t) => t.id === topicId)?.name ?? topicId,
        subtopics: info.get(topicId)?.subtopics ?? [],
        count: n,
        notes: subject.pages.find((p) => p.topicId === topicId)?.markdown,
      }));
      const made = (await generateQuiz(subject.syllabus?.subject || subject.name, topics)).map((q) => ({ ...q, id: newId("q") }));
      // Keep them on the subject so reports can show every question later.
      updateSubject(subject.id, (s) => ({ ...s, questions: [...s.questions, ...made] }));
      setPrepared(made.sort(() => Math.random() - 0.5));
    } catch (err) {
      setPrepError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreparing(false);
    }
  };

  const start = () => {
    const qs = prepared ?? pickQuestions(subject, reports, standings, planned);
    setQuestions(qs);
    setChosen(qs.map(() => null));
    setSwitches(qs.map(() => 0));
    log.current = [];
    setIndex(0);
    questionStartedAt.current = Date.now();
    setRemaining(limitOf(qs[0]));
    document.documentElement.requestFullscreen?.().catch(() => {});
  };

  // Before the questions are known, estimate from the ones this subject already has.
  const pool = prepared ?? subject.questions;
  const totalLimit = pool.reduce((s, q) => s + limitOf(q), 0);
  const averageLimit = pool.length ? totalLimit / pool.length : null;

  // ---- intro ----
  if (!questions) {
    return (
      <div className="narrow">
        <div className="crumbs">
          <Link href={`/subjects/${id}`}>{subject.name}</Link> / Quiz
        </div>
        <h1>{isDiagnostic ? "First test" : "Practice quiz"}</h1>
        <p className="muted" style={{ margin: "6px 0 0" }}>
          {isDiagnostic
            ? "Questions are spread across the whole syllabus to find your starting point."
            : "This quiz focuses on your weakest topics."}
        </p>
        <div className="card" style={{ margin: "28px 0 20px" }}>
          <CountSlider
            label="Number of questions"
            value={planned}
            max={maxCount}
            disabled={preparing}
            onChange={(n) => {
              setCount(n);
              setPrepared(null);
            }}
          />
        </div>
        <StatStrip>
          <Stat
            label="Time per question"
            value={averageLimit ? `About ${formatDuration(averageLimit)}` : "Timed"}
            sub="set by length and difficulty"
          />
          <Stat
            label="Whole quiz"
            value={prepared ? `Up to ${formatDuration(totalLimit)}` : averageLimit ? `About ${Math.max(1, Math.round((averageLimit * planned) / 60))} min` : "—"}
            sub={averageLimit ? "if you use all the time" : "known once questions are written"}
          />
        </StatStrip>
        {prepError ? (
          <div className="banner banner-error small">
            <strong>Couldn&apos;t generate the quiz.</strong> {prepError}
          </div>
        ) : null}
        {generated && !prepared ? (
          <button className="btn btn-primary btn-lg" onClick={prepare} disabled={preparing}>
            {preparing ? `Writing ${planned} ${planned === 1 ? "question" : "questions"}…` : `Generate ${planned} ${planned === 1 ? "question" : "questions"}`}
          </button>
        ) : (
          <div className="row">
            <button className="btn btn-primary btn-lg" onClick={start}>
              Start quiz in full screen
            </button>
            {prepared ? <span className="small muted">{prepared.length} questions ready</span> : null}
          </div>
        )}
        <h2 className="section-title">How you are marked</h2>
        <p style={{ margin: "0 0 20px" }}>
          Each question has its own timer. When it runs out, the answer you picked is kept and the next question opens. Your <strong>confidence is measured automatically</strong> from how long you take and how often you
          change your answer.
        </p>
        <table className="table">
          <thead>
            <tr>
              <th>How you answer</th>
              <th>Confidence</th>
              <th>If correct</th>
              <th>If wrong</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>Within the ideal time, no changes</td><td>High</td><td className="ok">+3</td><td className="bad">−6</td></tr>
            <tr><td>Somewhat slow, or one change</td><td>Medium</td><td className="ok">+2</td><td className="bad">−2</td></tr>
            <tr><td>Much slower, or several changes</td><td>Low</td><td className="ok">+1</td><td>0</td></tr>
          </tbody>
        </table>
        <p className="small muted">
          Answering quickly but wrongly counts as a misconception, and those are what the next quiz targets first. Your normal speed is
          learned from earlier quizzes, so slow readers aren&rsquo;t penalised.
        </p>
      </div>
    );
  }

  // ---- running ----
  const q = questions[index];
  const last = index === questions.length - 1;
  const canNext = chosen[index] !== null;
  const limit = limitOf(q);
  const secondsLeft = Math.ceil(remaining);
  const low = secondsLeft <= LOW_TIME_SEC;

  const choose = (i: number) => {
    // Ignore a click meant for the previous question, if the timer moved on just before it.
    if (chosen[index] === i || finishing || Date.now() - questionStartedAt.current < 400) return;
    if (chosen[index] !== null) setSwitches(switches.map((s, j) => (j === index ? s + 1 : s)));
    setChosen(chosen.map((c, j) => (j === index ? i : c)));
  };

  const topicName = subject.topics.find((t) => t.id === q.topicId)?.name;

  return (
    <div className="quiz-shell">
      <div className="quiz-top">
        <strong>{subject.name}</strong>
        <span className="badge">{isDiagnostic ? "Diagnostic" : "Practice"}</span>
        <span className="spacer" />
        <span className="small muted">
          Question {index + 1} of {questions.length}
        </span>
      </div>
      <div className="bar">
        <div style={{ width: `${(index / questions.length) * 100}%`, borderRadius: 0 }} />
      </div>
      <div className="quiz-body">
        <div className="row between" style={{ flexWrap: "nowrap" }}>
          <span className="small muted">{topicName}</span>
          <span className={`timer ${low ? "low" : ""}`} role="timer" aria-label={`${secondsLeft} seconds left`}>
            {Math.floor(secondsLeft / 60)}:{(secondsLeft % 60).toString().padStart(2, "0")}
          </span>
        </div>
        <div className={`bar time-left ${low ? "low" : ""}`} aria-hidden>
          <div style={{ width: `${(remaining / limit) * 100}%` }} />
        </div>
        <h2>{q.prompt}</h2>
        <div className="stack" style={{ gap: 10 }}>
          {q.options.map((opt, i) => (
            <button key={i} className={`option ${chosen[index] === i ? "selected" : ""}`} aria-pressed={chosen[index] === i} onClick={() => choose(i)}>
              <span className="letter">{String.fromCharCode(65 + i)}</span>
              {opt}
            </button>
          ))}
        </div>

        <div className="row" style={{ marginTop: 28 }}>
          <span className="small muted">{canNext ? "" : "Choose an answer to continue."}</span>
          <span className="spacer" />
          <button className="btn btn-primary btn-lg" disabled={!canNext || finishing} onClick={() => advance(false)}>
            {last ? (finishing ? "Generating report…" : "Finish quiz") : "Next question"}
          </button>
        </div>
      </div>
    </div>
  );
}
