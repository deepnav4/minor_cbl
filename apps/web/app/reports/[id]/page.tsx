"use client";
import Link from "next/link";
import { notFound } from "next/navigation";
import { use, useState } from "react";
import { QuestionTimeChart } from "@/components/charts";
import { formatDate, Loading, Meter, QuadrantBadge, QuadrantBar, QuadrantMatrix, Stat, StatStrip, TimeBar } from "@/components/ui";
import { CONFIDENCE_LABELS, formatDuration } from "@/lib/cbl";
import { byDifficulty, earlierReports, nextSteps, summary, timing, topicRows } from "@/lib/insights";
import { useStore } from "@/lib/store";
import type { Response } from "@/lib/types";

const FILTERS: { key: string; label: string; test: (r: Response) => boolean }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "wrong", label: "Wrong", test: (r) => !r.correct },
  { key: "slow", label: "Over ideal time", test: (r) => r.timeSec > r.idealSec },
];

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const duration = (sec: number | null) => (sec === null ? "—" : formatDuration(sec));

export default function ReportDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const state = useStore();
  const [filter, setFilter] = useState("all");
  if (!state) return <Loading />;

  const report = state.reports.find((r) => r.id === id);
  if (!report) notFound();
  const subject = state.subjects.find((s) => s.id === report.subjectId);
  if (!subject) notFound();

  const questions = new Map(subject.questions.map((q) => [q.id, q]));
  const topicName = (tid: string) => subject.topics.find((t) => t.id === tid)?.name ?? tid;
  const hasNotes = (tid: string) => subject.pages.some((p) => p.topicId === tid);
  const earlier = earlierReports(report, state.reports);
  const previous = earlier.at(-1);
  const change = previous ? report.proficiency - previous.proficiency : null;
  const time = timing(report);
  const difficulty = byDifficulty(report, questions);
  // Reports from before per-question timers have no limit; compare those with the ideal time.
  const timed = report.responses.every((r) => r.limitSec);
  const timeData = report.responses.map((r, i) => ({ label: `Q${i + 1}`, taken: r.timeSec, reference: r.limitSec ?? r.idealSec }));
  const shown = report.responses.map((r, i) => ({ r, n: i + 1 })).filter(({ r }) => FILTERS.find((f) => f.key === filter)!.test(r));

  return (
    <>
      <div className="page-head">
        <div>
          <div className="crumbs">
            <Link href="/">Dashboard</Link> / <Link href={`/subjects/${subject.id}`}>{subject.name}</Link> / Report
          </div>
          <h1>{report.kind === "diagnostic" ? "Diagnostic" : "Practice"} report</h1>
          <p>
            {subject.name} · {formatDate(report.createdAt)} · {report.responses.length} questions
          </p>
        </div>
        <Link href={`/subjects/${subject.id}/quiz`} className="btn btn-primary">
          Take next quiz
        </Link>
      </div>

      <StatStrip>
        <Stat
          label="Proficiency"
          value={`${report.proficiency}%`}
          sub={change === null ? "first test" : change === 0 ? "same as last quiz" : `${signed(change)} since last quiz`}
        />
        <Stat
          label="Accuracy"
          value={`${report.accuracy}%`}
          sub={`${report.responses.filter((r) => r.correct).length} of ${report.responses.length} correct`}
        />
        <Stat label="Marks" value={signed(report.marks).replace("+", "")} sub={`out of ${report.maxMarks}`} />
        <Stat
          label="Time taken"
          value={formatDuration(report.totalTimeSec)}
          sub={timed ? `of ${formatDuration(report.timeLimitSec)} allowed` : `${formatDuration(time.average)} per question`}
        />
      </StatStrip>

      <div className="grid grid-2 section">
        <div className="card">
          <div className="card-head">
            <h2>Summary</h2>
          </div>
          <p style={{ margin: 0 }}>{summary(report, previous).join(" ")}</p>
          <h3 style={{ margin: "24px 0 4px" }}>What to do next</h3>
          <ol className="steps">
            {nextSteps(report).map((s) => (
              <li key={s.title}>
                <strong>{s.title}</strong>
                <div className="small muted">{s.detail}</div>
                {s.topicIds.length ? (
                  <div className="small">
                    {s.topicIds.map((t, i) => (
                      <span key={t}>
                        {i ? " · " : ""}
                        {hasNotes(t) ? <Link href={`/subjects/${subject.id}/study?topic=${t}`}>{topicName(t)}</Link> : topicName(t)}
                      </span>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Knowledge quadrants</h2>
              <p>Your answers by correctness and confidence</p>
            </div>
          </div>
          <QuadrantMatrix counts={report.quadrants} />
        </div>
      </div>

      <div className="card section">
        <div className="card-head">
          <div>
            <h2>Time per question</h2>
            <p>{timed ? "Time you took against the time allowed" : "Time you took against the ideal time"}</p>
          </div>
        </div>
        <QuestionTimeChart data={timeData} referenceName={timed ? "Time allowed" : "Ideal time"} />
        <div className="facts">
          <Stat label="Average" value={formatDuration(time.average)} sub={`ideal ${formatDuration(time.averageIdeal)}`} />
          <Stat label="When correct" value={duration(time.whenCorrect)} sub="average" />
          <Stat label="When wrong" value={duration(time.whenWrong)} sub="average" />
          <Stat label="Within ideal time" value={`${time.withinIdeal} of ${report.responses.length}`} sub="questions" />
          <Stat label="Ran out of time" value={timed ? time.timedOut : "—"} sub="questions" />
        </div>
      </div>

      <div className="card section">
        <div className="card-head">
          <div>
            <h2>By topic</h2>
            <p>Weakest first</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Topic</th>
                <th>Correct</th>
                <th>Avg time</th>
                <th style={{ width: "20%" }}>Proficiency</th>
                <th>Change</th>
                <th style={{ width: "16%" }}>Answers</th>
                <th>Verdict</th>
              </tr>
            </thead>
            <tbody>
              {topicRows(report, earlier, subject).map((t) => (
                <tr key={t.topicId}>
                  <td><strong>{t.name}</strong></td>
                  <td>{t.correct} of {t.questions}</td>
                  <td>{formatDuration(t.avgTime)}</td>
                  <td><Meter value={t.proficiency} /></td>
                  <td className={t.change ? (t.change > 0 ? "ok" : "bad") : "muted"}>{t.change === null ? "New" : signed(t.change)}</td>
                  <td><QuadrantBar counts={t.quadrants} /></td>
                  <td>
                    {t.quadrants.misinformed > 0 ? (
                      <span className="badge q-misinformed">Misconception</span>
                    ) : t.proficiency >= 70 ? (
                      <span className="badge q-mastery">Good</span>
                    ) : t.proficiency >= 40 ? (
                      <span className="badge q-doubt">Fragile</span>
                    ) : (
                      <span className="badge q-uninformed">Weak</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {difficulty.length > 1 ? (
        <div className="card section">
          <div className="card-head">
            <div>
              <h2>By question type</h2>
              <p>How you did on facts, concepts and problems</p>
            </div>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Correct</th>
                <th>Avg time</th>
                <th style={{ width: "40%" }}>Accuracy</th>
              </tr>
            </thead>
            <tbody>
              {difficulty.map((d) => (
                <tr key={d.label}>
                  <td><strong>{d.label}</strong></td>
                  <td>{d.correct} of {d.total}</td>
                  <td>{formatDuration(d.avgTime)}</td>
                  <td><Meter value={Math.round((d.correct / d.total) * 100)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="card">
        <div className="card-head">
          <div>
            <h2>Question review</h2>
            <p>Every answer, with its timing and explanation</p>
          </div>
          <div className="segmented" role="group" aria-label="Filter questions">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" className={filter === f.key ? "active" : ""} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                {f.label} <span className="muted">{report.responses.filter(f.test).length}</span>
              </button>
            ))}
          </div>
        </div>
        {shown.length ? null : <div className="empty">No questions here.</div>}
        {shown.map(({ r, n }) => {
          const q = questions.get(r.questionId);
          if (!q) return null;
          return (
            <div key={n} className="review-item">
              <span className="num">{n}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row between" style={{ alignItems: "flex-start", flexWrap: "nowrap", gap: 20 }}>
                  <strong>{q.prompt}</strong>
                  <QuadrantBadge q={r.quadrant} />
                </div>
                <div className="answer-line">
                  Your answer:{" "}
                  <span className={r.correct ? "ok" : "bad"}>
                    {r.chosen === null ? "Not answered" : q.options[r.chosen]} {r.correct ? "✓" : "✗"}
                  </span>
                  {!r.correct ? (
                    <>
                      {" "}· Correct: <span className="ok">{q.options[q.answer]}</span>
                    </>
                  ) : null}
                </div>
                <TimeBar taken={r.timeSec} ideal={r.idealSec} limit={r.limitSec} timedOut={r.timedOut} />
                <div className="answer-line muted small">
                  {topicName(q.topicId)} ·{" "}
                  {r.confidence ? `${CONFIDENCE_LABELS[r.confidence]} confidence (${Math.round((r.confidenceScore ?? 0) * 100)}%)` : "No answer"} ·{" "}
                  {r.switches ? `changed answer ${r.switches}× · ` : ""}
                  {signed(r.marks)} marks
                </div>
                <div className="answer-line">{q.explanation}</div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
