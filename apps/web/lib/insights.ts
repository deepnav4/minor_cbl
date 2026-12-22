// Everything the report page says about a quiz, worked out from the stored responses (no LLM call).
import { formatDuration } from "./cbl";
import type { Question, Report, Response, Subject, TopicResult } from "./types";

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Reports of the same subject taken before this one, oldest first. */
export function earlierReports(report: Report, all: Report[]): Report[] {
  return all
    .filter((r) => r.subjectId === report.subjectId && r.createdAt < report.createdAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function timing(report: Report) {
  const rs = report.responses;
  const seconds = (list: Response[]) => avg(list.map((r) => r.timeSec));
  return {
    average: seconds(rs) ?? 0,
    averageIdeal: avg(rs.map((r) => r.idealSec)) ?? 0,
    whenCorrect: seconds(rs.filter((r) => r.correct)),
    whenWrong: seconds(rs.filter((r) => !r.correct)),
    withinIdeal: rs.filter((r) => r.chosen !== null && r.timeSec <= r.idealSec).length,
    timedOut: rs.filter((r) => r.timedOut).length,
  };
}

/** Plain-language summary, one sentence per finding. */
export function summary(report: Report, previous: Report | undefined): string[] {
  const n = report.responses.length;
  const correct = report.responses.filter((r) => r.correct).length;
  const t = timing(report);
  const out = [`You answered ${correct} of ${n} correctly and earned ${report.marks} of ${report.maxMarks} marks, which is ${report.proficiency}% proficiency.`];

  if (previous) {
    const d = report.proficiency - previous.proficiency;
    out.push(d === 0 ? "That is the same as your last quiz." : `That is ${plural(Math.abs(d), "point")} ${d > 0 ? "higher" : "lower"} than your last quiz.`);
  } else {
    out.push("This is your first test, so it sets your starting point.");
  }
  if (report.accuracy - report.proficiency >= 10) {
    out.push("Proficiency is lower than accuracy because some answers were slow, unsure, or confidently wrong.");
  }
  out.push(`You took ${formatDuration(t.average)} per question on average; the ideal was ${formatDuration(t.averageIdeal)}.`);
  if (t.timedOut) out.push(`Time ran out on ${plural(t.timedOut, "question")}.`);
  return out;
}

export interface NextStep {
  title: string;
  detail: string;
  topicIds: string[];
}

/** What to do now, most important first. */
export function nextSteps(report: Report): NextStep[] {
  const topicsWith = (test: (r: Response) => boolean) => [...new Set(report.responses.filter(test).map((r) => r.topicId))];
  const { misinformed, uninformed, doubt } = report.quadrants;
  const timedOut = timing(report).timedOut;
  const steps: NextStep[] = [];
  if (misinformed) {
    steps.push({
      title: `Fix ${plural(misinformed, "misconception")}`,
      detail: "You were confident but wrong here. Read the explanation, then the notes.",
      topicIds: topicsWith((r) => r.quadrant === "misinformed"),
    });
  }
  if (uninformed) {
    steps.push({
      title: `Fill ${plural(uninformed, "gap")}`,
      detail: "You were unsure and missed these. Study the topic before the next quiz.",
      topicIds: topicsWith((r) => r.quadrant === "uninformed"),
    });
  }
  if (doubt) {
    steps.push({
      title: `Strengthen ${plural(doubt, "shaky answer")}`,
      detail: "Correct, but slow or hesitant. A little more practice will make these quick.",
      topicIds: topicsWith((r) => r.quadrant === "doubt"),
    });
  }
  if (timedOut) {
    steps.push({ title: "Watch the clock", detail: "Pick your best answer before time runs out. A slow correct answer still earns a mark.", topicIds: [] });
  }
  if (!steps.length) steps.push({ title: "Keep going", detail: "Every answer was correct and confident. Try a longer quiz next.", topicIds: [] });
  return steps;
}

export interface TopicRow extends TopicResult {
  name: string;
  avgTime: number;
  /** Change in proficiency since this topic was last tested; null if it's new. */
  change: number | null;
}

/** Weakest topic first. */
export function topicRows(report: Report, earlier: Report[], subject: Subject): TopicRow[] {
  return report.topics
    .map((t) => {
      const before = earlier.flatMap((r) => r.topics.filter((x) => x.topicId === t.topicId)).at(-1);
      return {
        ...t,
        name: subject.topics.find((x) => x.id === t.topicId)?.name ?? t.topicId,
        avgTime: avg(report.responses.filter((r) => r.topicId === t.topicId).map((r) => r.timeSec)) ?? 0,
        change: before ? t.proficiency - before.proficiency : null,
      };
    })
    .sort((a, b) => a.proficiency - b.proficiency);
}

const DIFFICULTY = { 1: "Recall", 2: "Understanding", 3: "Problem solving" } as const;

export function byDifficulty(report: Report, questions: Map<string, Question>) {
  return ([1, 2, 3] as const)
    .map((level) => {
      const rs = report.responses.filter((r) => questions.has(r.questionId) && (questions.get(r.questionId)!.difficulty ?? 2) === level);
      return { label: DIFFICULTY[level], total: rs.length, correct: rs.filter((r) => r.correct).length, avgTime: avg(rs.map((r) => r.timeSec)) ?? 0 };
    })
    .filter((d) => d.total > 0);
}
