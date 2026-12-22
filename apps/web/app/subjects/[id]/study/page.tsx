"use client";
import Link from "next/link";
import { notFound } from "next/navigation";
import { use, useRef, useState } from "react";
import { Markdown } from "@/components/markdown";
import { SelectionToolbar, TutorPanel, useTutor } from "@/components/tutor";
import { Loading, ProgressBar } from "@/components/ui";
import { hasVisuals, rewritePages } from "@/lib/generate";
import { markStudied, useStore } from "@/lib/store";
import type { ChatMessage } from "@/lib/types";

const NO_MESSAGES: ChatMessage[] = [];

export default function Study({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ topic?: string }>;
}) {
  const { id } = use(params);
  const { topic: startTopic } = use(searchParams);
  const state = useStore();
  const [chosenIndex, setIndex] = useState<number | null>(null);
  const [update, setUpdate] = useState<{ done: number; total: number; error?: string } | null>(null);
  const tutor = useTutor();
  const [tutorOpen, setTutorOpen] = useState(false);
  const [quote, setQuote] = useState("");
  const notes = useRef<HTMLElement>(null);
  if (!state) return <Loading />;

  const subject = state.subjects.find((s) => s.id === id);
  if (!subject) notFound();
  const pages = subject.pages;
  const studied = state.studied[id] ?? [];

  if (!pages.length) {
    return (
      <div className="card empty">
        No study content yet. <Link href={`/subjects/${id}`}>Back to subject</Link>
      </div>
    );
  }

  // Open at the topic from ?topic= the first time; after that, follow the pager.
  const startIndex = Math.max(0, pages.findIndex((p) => p.topicId === startTopic));
  const index = Math.min(chosenIndex ?? startIndex, pages.length - 1);
  const stillWriting = subject.topics.length - new Set(pages.map((p) => p.topicId)).size;
  const page = pages[index];
  const topic = subject.topics.find((t) => t.id === page.topicId);
  const isDone = studied.includes(page.id);
  const pct = Math.round((studied.length / pages.length) * 100);

  /** AI-written pages from before notes had diagrams. */
  const plain = subject.syllabus ? pages.filter((p) => !hasVisuals(p.markdown)) : [];
  const updating = !!update && !update.error;
  const addVisuals = async (pageIds: string[]) => {
    setUpdate({ done: 0, total: pageIds.length });
    try {
      await rewritePages(id, pageIds, (done) => setUpdate({ done, total: pageIds.length }));
      setUpdate(null);
    } catch (err) {
      setUpdate({ done: 0, total: pageIds.length, error: err instanceof Error ? err.message : String(err) });
    }
  };

  const go = (i: number) => {
    setIndex(i);
    setQuote("");
    window.scrollTo({ top: 0 });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="crumbs">
            <Link href="/">Dashboard</Link> / <Link href={`/subjects/${id}`}>{subject.name}</Link> / Study
          </div>
          <h1>{subject.name}</h1>
        </div>
      </div>

      <div className={tutorOpen ? "reader with-tutor" : "reader"}>
        <nav className="toc" aria-label="Pages">
          <div className="row between small muted" style={{ marginBottom: 6 }}>
            <span>Studied</span>
            <span>
              {studied.length} of {pages.length}
            </span>
          </div>
          <ProgressBar value={pct} />
          <ol>
            {pages.map((p, i) => (
              <li key={p.id}>
                <button aria-current={i === index ? "page" : undefined} onClick={() => go(i)}>
                  {studied.includes(p.id) ? (
                    <span className="mark done" aria-label="Studied">✓</span>
                  ) : (
                    <span className="mark">{i + 1}</span>
                  )}
                  <span>{p.title}</span>
                </button>
              </li>
            ))}
          </ol>
          {subject.syllabus && stillWriting > 0 ? (
            <p className="small muted">{stillWriting} more {stillWriting === 1 ? "topic" : "topics"} being written</p>
          ) : null}
        </nav>

        <div className="card reader-page">
          <div className="row between small muted" style={{ marginBottom: 20 }}>
            <span>{topic?.name === page.title ? null : topic?.name}</span>
            <span>
              Page {index + 1} of {pages.length}
            </span>
          </div>
          {updating || plain.includes(page) ? (
            <div className="banner row small">
              <span style={{ flex: "1 1 220px" }} role="status">
                {updating
                  ? `Rewriting with diagrams: ${update.done} of ${update.total} done. You can keep reading.`
                  : update?.error
                    ? `Couldn't rewrite the notes. ${update.error}`
                    : "This page has no diagrams yet. The AI can rewrite it with flowcharts and charts."}
              </span>
              {updating ? null : (
                <>
                  <button className="btn btn-sm" onClick={() => addVisuals([page.id])}>Rewrite this page</button>
                  {plain.length > 1 ? (
                    <button className="btn btn-sm" onClick={() => addVisuals(plain.map((p) => p.id))}>Rewrite all {plain.length}</button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
          <article className="prose" ref={notes} key={page.id}>
            {subject.syllabus ? <h2 className="page-title">{page.title}</h2> : null}
            <Markdown key={page.id}>{page.markdown}</Markdown>
          </article>
          <div className="reader-foot">
            <button className="btn" disabled={index === 0} onClick={() => go(index - 1)}>
              Previous
            </button>
            <span className="spacer" />
            {!isDone ? (
              <button className="btn" onClick={() => markStudied(id, page.id)}>
                Mark as studied
              </button>
            ) : null}
            {index < pages.length - 1 ? (
              <button
                className="btn btn-primary"
                onClick={() => {
                  markStudied(id, page.id);
                  go(index + 1);
                }}
              >
                Next
              </button>
            ) : (
              <Link
                href={`/subjects/${id}/quiz`}
                className="btn btn-primary"
                onClick={() => markStudied(id, page.id)}
              >
                Finish and take a quiz
              </Link>
            )}
          </div>
        </div>

      </div>
      <TutorPanel
        subject={subject}
        page={page}
        messages={state.chats[id]?.[page.id] ?? NO_MESSAGES}
        tutor={tutor}
        open={tutorOpen}
        quote={quote}
        onQuote={setQuote}
        onOpen={() => setTutorOpen(true)}
        onClose={() => setTutorOpen(false)}
      />
      <SelectionToolbar
        area={notes}
        onAsk={(selected, text) => {
          setTutorOpen(true);
          if (text) void tutor.ask(subject, page, { text, quote: selected });
          else setQuote(selected);
        }}
      />
    </>
  );
}
