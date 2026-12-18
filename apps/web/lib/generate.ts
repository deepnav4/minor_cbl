"use client";
// Writes study material topic by topic (3 at a time) for subjects made from a syllabus.
// Runs in the browser and saves each page as soon as it arrives, so the UI updates live.
// If the tab is closed, <GenerationRunner> picks up the remaining topics on the next visit.
import { topicMaterial } from "./api";
import { getSubject, setGenerating, updateSubject } from "./store";
import type { Subject } from "./types";

const CONCURRENCY = 3;

export interface SyllabusTopic {
  id: string;
  name: string;
  unit: string;
  subtopics: string[];
  siblings: string[];
}

/** Syllabus topics in order, matched to subject.topics (same order as when the subject was created). */
export function syllabusTopics(subject: Subject): SyllabusTopic[] {
  if (!subject.syllabus) {
    return subject.topics.map((t) => ({ id: t.id, name: t.name, unit: "", subtopics: [], siblings: [] }));
  }
  let n = 0;
  return subject.syllabus.units.flatMap((u) =>
    u.topics.map((t) => ({
      id: subject.topics[n++]?.id ?? "",
      name: t.title,
      unit: u.title,
      subtopics: t.subtopics,
      siblings: u.topics.map((x) => x.title).filter((x) => x !== t.title),
    })),
  ).filter((t) => t.id);
}

export function needsMaterial(subject: Subject): boolean {
  return !!subject.syllabus && subject.pages.length < subject.topics.length;
}

/** Per subject: how many workers are running and which topics they are writing. */
const running = new Map<string, { workers: number; topics: Set<string> }>();

/** Starts (or resumes) material generation for a subject. Safe to call repeatedly. */
export function ensureMaterial(subjectId: string, opts: { retryFailed?: boolean } = {}) {
  if (opts.retryFailed) updateSubject(subjectId, (s) => ({ ...s, failedTopics: {} }));
  const subject = getSubject(subjectId);
  if (!subject || !needsMaterial(subject)) return;

  const run = running.get(subjectId) ?? { workers: 0, topics: new Set<string>() };
  running.set(subjectId, run);
  // Count first: a worker with nothing to do finishes synchronously, so a `while (workers < N)` loop would never end.
  const toStart = CONCURRENCY - run.workers;
  for (let i = 0; i < toStart; i++) {
    run.workers++;
    void worker(subjectId, run);
  }
}

async function worker(subjectId: string, run: { workers: number; topics: Set<string> }) {
  try {
    for (;;) {
      const subject = getSubject(subjectId);
      if (!subject) return;
      const done = new Set(subject.pages.map((p) => p.topicId));
      const failed = subject.failedTopics ?? {};
      const topics = syllabusTopics(subject);
      const next = topics.find((t) => !done.has(t.id) && !run.topics.has(t.id) && !failed[t.id]);
      if (!next) return;

      run.topics.add(next.id);
      setGenerating(subjectId, [...run.topics]);
      try {
        const markdown = await topicMaterial({
          subject: subject.syllabus?.subject || subject.name,
          unit: next.unit,
          topic: next.name,
          subtopics: next.subtopics,
          siblings: next.siblings,
        });
        const order = new Map(topics.map((t, i) => [t.id, i]));
        updateSubject(subjectId, (s) => {
          if (s.pages.some((p) => p.topicId === next.id)) return s;
          const pages = [...s.pages, { id: `${next.id}-p1`, topicId: next.id, title: next.name, markdown }].sort(
            (a, b) => (order.get(a.topicId) ?? 0) - (order.get(b.topicId) ?? 0),
          );
          return { ...s, pages, status: pages.length >= s.topics.length ? "ready" : s.status };
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        updateSubject(subjectId, (s) => ({ ...s, failedTopics: { ...s.failedTopics, [next.id]: message } }));
      } finally {
        run.topics.delete(next.id);
        setGenerating(subjectId, [...run.topics]);
      }
    }
  } finally {
    run.workers--;
    if (run.workers === 0) running.delete(subjectId);
  }
}
