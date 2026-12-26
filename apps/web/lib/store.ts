"use client";
// Data layer: the user's subjects, reports and progress, kept in localStorage.
// In phase 2 these functions become calls to apps/api; the pages don't need to change.
import { useEffect, useState } from "react";
import type { ChatMessage, Report, Subject } from "./types";

/** AI tutor chats: subjectId → pageId → messages. */
type Chats = Record<string, Record<string, ChatMessage[]>>;

export interface State {
  subjects: Subject[];
  reports: Report[];
  studied: Record<string, string[]>;
  chats: Chats;
  /** subjectId → topicIds whose study material is being written right now (not persisted). */
  generating: Record<string, string[]>;
}

interface Saved {
  subjects: Subject[];
  reports: Report[];
  studied: Record<string, string[]>;
  chats: Chats;
}

const LEGACY_KEY = "studysense-v2";
/** Each account has its own data in this browser. layout.tsx puts the user id on <html>; signing in or out reloads the page. */
const key = () => `${LEGACY_KEY}:${document.documentElement.dataset.user ?? ""}`;
const listeners = new Set<() => void>();
let saved: Saved | null = null;
let generating: Record<string, string[]> = {};

function read(): Saved {
  if (saved) return saved;
  saved = { subjects: [], reports: [], studied: {}, chats: {} };
  try {
    let raw = localStorage.getItem(key());
    if (!raw && document.documentElement.dataset.user) {
      // Data from before accounts existed goes to the first person who signs in.
      raw = localStorage.getItem(LEGACY_KEY);
      if (raw) {
        localStorage.setItem(key(), raw);
        localStorage.removeItem(LEGACY_KEY);
      }
    }
    if (raw) saved = { ...saved, ...JSON.parse(raw) };
  } catch {
    // storage unavailable: keep data in memory only
  }
  return saved!;
}

function write(next: Saved) {
  saved = next;
  try {
    localStorage.setItem(key(), JSON.stringify(next));
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

function snapshot(): State {
  const s = read();
  const ids = new Set(s.subjects.map((x) => x.id));
  return {
    subjects: s.subjects,
    // Quizzes taken on the old demo subjects may still be saved; without their subject they can't be shown.
    reports: s.reports.filter((r) => ids.has(r.subjectId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    studied: s.studied,
    chats: s.chats,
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

export function getChat(subjectId: string, pageId: string): ChatMessage[] {
  return read().chats[subjectId]?.[pageId] ?? [];
}

function writeChat(subjectId: string, pageId: string, messages: ChatMessage[]) {
  const s = read();
  write({ ...s, chats: { ...s.chats, [subjectId]: { ...s.chats[subjectId], [pageId]: messages } } });
}

/** Keeps the last 40 messages per page: browser storage is limited. */
export function saveChatMessage(subjectId: string, pageId: string, message: ChatMessage) {
  if (!getSubject(subjectId)) return; // deleted while waiting for the answer
  writeChat(subjectId, pageId, [...getChat(subjectId, pageId), message].slice(-40));
}

export function clearChat(subjectId: string, pageId: string) {
  writeChat(subjectId, pageId, []);
}

/**
 * Deletes a subject and everything that belongs to it: its syllabus tree, study pages, generated questions
 * (all stored on the subject), its quiz reports, tutor chats and study progress. Running generation stops on its own:
 * workers check that the subject still exists before each topic, and late results are dropped by updateSubject.
 */
export function deleteSubject(id: string) {
  const s = read();
  const studied = { ...s.studied };
  delete studied[id];
  const chats = { ...s.chats };
  delete chats[id];
  const { [id]: _, ...rest } = generating;
  generating = rest;
  write({
    subjects: s.subjects.filter((x) => x.id !== id),
    reports: s.reports.filter((r) => r.subjectId !== id),
    studied,
    chats,
  });
}

export function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
