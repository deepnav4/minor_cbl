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

/** True once a page has at least one diagram or chart. */
export const hasVisuals = (markdown: string) => /^```(mermaid|chart)\b/m.test(markdown);

const rewriting = new Set<string>();

/**
 * Writes existing pages again, e.g. to add diagrams to notes made before the app supported them.
 * Each old page stays until its replacement arrives; study progress is kept because the page id doesn't change.
 */
export async function rewritePages(subjectId: string, pageIds: string[], onProgress: (done: number) => void): Promise<void> {
  const queue = pageIds.filter((p) => !rewriting.has(p));
  queue.forEach((p) => rewriting.add(p));
  let done = 0;
  let failure: unknown;
  const work = async () => {
    for (let pageId = queue.shift(); pageId; pageId = queue.shift()) {
      try {
        const subject = getSubject(subjectId);
        const page = subject?.pages.find((p) => p.id === pageId);
        const topic = subject && page && syllabusTopics(subject).find((t) => t.id === page.topicId);
        if (failure || !subject || !topic) continue;
        const markdown = await writeTopic(subject, topic);
        updateSubject(subjectId, (s) => ({ ...s, pages: s.pages.map((p) => (p.id === pageId ? { ...p, markdown } : p)) }));
        onProgress(++done);
      } catch (err) {
        failure = err; // usually credits or connection: stop instead of failing every page
      } finally {
        rewriting.delete(pageId);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, work));
  if (failure) throw failure;
}

function writeTopic(subject: Subject, topic: SyllabusTopic): Promise<string> {
  return topicMaterial({
    subject: subject.syllabus?.subject || subject.name,
    unit: topic.unit,
    topic: topic.name,
    subtopics: topic.subtopics,
    siblings: topic.siblings,
  });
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
        const markdown = await writeTopic(subject, next);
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
