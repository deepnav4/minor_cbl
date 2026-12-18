"use client";
// Phase-1 data layer: mock seed data + the user's own activity kept in localStorage.
// In phase 2 these functions become calls to apps/api; the pages don't need to change.
import { useEffect, useState } from "react";
import { seedReports, seedStudied, seedSubjects } from "./mock";
import type { Report, Subject } from "./types";

export interface State {
  subjects: Subject[];
  reports: Report[];
  studied: Record<string, string[]>;
  /** subjectId → topicIds whose study material is being written right now (not persisted). */
  generating: Record<string, string[]>;
}

interface Saved {
  subjects: Subject[];
  reports: Report[];
  studied: Record<string, string[]>;
  /** Demo (seed) subjects the user deleted; seeds can't be removed from mock.ts, so they are hidden. */
  removed: string[];
}

const KEY = "studysense-v2";
const listeners = new Set<() => void>();
let saved: Saved | null = null;
let generating: Record<string, string[]> = {};

function read(): Saved {
  if (saved) return saved;
  saved = { subjects: [], reports: [], studied: {}, removed: [] };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) saved = { ...saved, ...JSON.parse(raw) };
  } catch {
    // storage unavailable: run on seed data only
  }
  return saved!;
}

function write(next: Saved) {
  saved = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

function snapshot(): State {
  const s = read();
  const gone = new Set(s.removed ?? []);
  const studied: Record<string, string[]> = {};
  for (const [k, v] of Object.entries({ ...seedStudied, ...s.studied })) if (!gone.has(k)) studied[k] = v;
  return {
    subjects: [...seedSubjects, ...s.subjects].filter((x) => !gone.has(x.id)),
    reports: [...seedReports, ...s.reports].filter((r) => !gone.has(r.subjectId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    studied,
    generating,
  };
}

/** Returns null until mounted on the client (avoids hydration mismatches). */
export function useStore(): State | null {
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    const update = () => setState(snapshot());
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return state;
}

export function addReport(report: Report) {
  const s = read();
  write({ ...s, reports: [...s.reports, report] });
}

export function getSubject(id: string): Subject | undefined {
  return snapshot().subjects.find((s) => s.id === id);
}

/** Updates a user-added subject (seed subjects are read-only). */
export function updateSubject(id: string, fn: (s: Subject) => Subject) {
  const s = read();
  if (!s.subjects.some((x) => x.id === id)) return;
  write({ ...s, subjects: s.subjects.map((x) => (x.id === id ? fn(x) : x)) });
}

export function setGenerating(subjectId: string, topicIds: string[]) {
  generating = { ...generating, [subjectId]: topicIds };
  listeners.forEach((l) => l());
}

export function addSubject(subject: Subject) {
  const s = read();
  write({ ...s, subjects: [...s.subjects, subject] });
}

export function markStudied(subjectId: string, pageId: string) {
  const current = snapshot().studied[subjectId] ?? [];
  if (current.includes(pageId)) return;
  const s = read();
  write({ ...s, studied: { ...s.studied, [subjectId]: [...current, pageId] } });
}

/**
 * Deletes a subject and everything that belongs to it: its syllabus tree, study pages, generated questions
 * (all stored on the subject), its quiz reports and its study progress. Running generation stops on its own:
 * workers check that the subject still exists before each topic, and late results are dropped by updateSubject.
 */
export function deleteSubject(id: string) {
  const s = read();
  const isSeed = seedSubjects.some((x) => x.id === id);
  const studied = { ...s.studied };
  delete studied[id];
  const { [id]: _, ...rest } = generating;
  generating = rest;
  write({
    subjects: s.subjects.filter((x) => x.id !== id),
    reports: s.reports.filter((r) => r.subjectId !== id),
    studied,
    removed: isSeed ? [...new Set([...(s.removed ?? []), id])] : (s.removed ?? []),
  });
}

export function resetDemo() {
  write({ subjects: [], reports: [], studied: {}, removed: [] });
}

export function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
