"use client";
// The AI tutor beside the study notes: ask about the page, or about a piece of text selected in it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { askTutor } from "@/lib/api";
import { clearChat, getChat, saveChatMessage } from "@/lib/store";
import type { ChatMessage, StudyPage, Subject } from "@/lib/types";
import { Markdown } from "./markdown";

const STARTERS = [
  { label: "Explain it simply", hint: "The main idea in plain words", text: "Explain this page in simple words, as if I'm new to it." },
  { label: "Real-life example", hint: "Something easy to remember", text: "Give me a real-life example or analogy that makes this easy to remember." },
  { label: "Test me", hint: "One question, then feedback", text: "Test me: ask me one question about this page, wait for my answer, then check it." },
  { label: "Let me teach it", hint: "You explain, AI finds the gaps", text: "Let me teach this topic back to you. Ask me to explain it, then tell me what I got right, wrong or left out." },
];

const MAX_QUOTE = 600;
/** Same as the panel's slide in globals.css. */
const GLIDE_MS = 420;

/** Sends questions and holds the answers being written. Finished answers are saved even if the panel is closed. */
export function useTutor() {
  /** "subject/page" → answer so far. */
  const [live, setLive] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const requests = useRef(new Map<string, AbortController>());

  /** Without `question`, sends the saved chat again (used by "Try again"). */
  const ask = useCallback(async (subject: Subject, page: StudyPage, question?: { text: string; quote?: string }) => {
    const key = `${subject.id}/${page.id}`;
    if (requests.current.has(key)) return;
    const request = new AbortController();
    requests.current.set(key, request);
    setErrors(({ [key]: _, ...rest }) => rest);
    setLive((l) => ({ ...l, [key]: "" }));
    if (question) saveChatMessage(subject.id, page.id, { role: "user", ...question });
    let soFar = "";
    try {
      const text = await askTutor(
        { subject: subject.name, topic: page.title, notes: page.markdown, messages: getChat(subject.id, page.id) },
        (t) => {
          soFar = t;
          setLive((l) => ({ ...l, [key]: t }));
        },
        request.signal,
      );
      saveChatMessage(subject.id, page.id, { role: "assistant", text });
    } catch (err) {
      if (!request.signal.aborted) setErrors((e) => ({ ...e, [key]: err instanceof Error ? err.message : String(err) }));
      // Stopped by the student: keep what was already written.
      else if (soFar.trim()) saveChatMessage(subject.id, page.id, { role: "assistant", text: closed(soFar).text.trim() || "Stopped." });
    } finally {
      requests.current.delete(key);
      setLive(({ [key]: _, ...rest }) => rest);
    }
  }, []);

  const stop = useCallback((key: string) => requests.current.get(key)?.abort(), []);
  return { ask, stop, live, errors };
}

/** Makes half-written markdown safe to show: hides an unfinished diagram and closes unfinished bold text. */
function closed(text: string): { text: string; drawing: boolean } {
  const fences = [...text.matchAll(/^```.*$/gm)];
  if (fences.length % 2) {
    const open = fences.at(-1)!;
    const drawing = /^```(mermaid|chart)/.test(open[0]);
    // The language name may still be arriving, so an opening line without its line break stays hidden too.
    const naming = open.index + open[0].length === text.length;
    return { text: drawing || naming ? text.slice(0, open.index) : text, drawing };
  }
  const start = text.lastIndexOf("\n\n") + 1;
  let last = text.slice(start).replace(/[*`]+$/, "");
  if ((last.match(/`/g) ?? []).length % 2) last += "`";
  else if ((last.match(/\*\*/g) ?? []).length % 2) last += "**";
  return { text: text.slice(0, start) + last, drawing: false };
}

/** Answers arrive in uneven bursts; this lets them out at a steady reading flow. Saved answers show at once. */
function Answer({ text, writing }: { text: string; writing: boolean }) {
  const [shown, setShown] = useState(() => (matchMedia("(prefers-reduced-motion: reduce)").matches ? Infinity : text.length));
  const target = useRef(text.length);
  useLayoutEffect(() => {
    target.current = text.length;
  }, [text]);
  const behind = shown < text.length;

  useEffect(() => {
    if (!behind) return;
    let frame = 0;
    let before = performance.now();
    let at = shown;
    const step = (now: number) => {
      const seconds = Math.min(0.1, (now - before) / 1000);
      before = now;
      at = Math.min(target.current, at + seconds * Math.max(220, (target.current - at) * 1.6));
      setShown(Math.floor(at));
      if (at < target.current) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // `shown` only sets the starting point; the loop keeps its own count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [behind]);

  if (!text) {
    return (
      <div className="chat-dots" role="status" aria-label="Thinking">
        <i />
        <i />
        <i />
      </div>
    );
  }
  if (!behind && !writing) return <Markdown>{text}</Markdown>;
  const part = closed(text.slice(0, shown));
  return (
    <>
      <Markdown>{part.text}</Markdown>
      {part.drawing ? <p className="chat-drawing">Drawing a diagram…</p> : null}
    </>
  );
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}
const CLOSE = <Icon><path d="M6 6l12 12M18 6L6 18" /></Icon>;

export function TutorPanel({
  subject,
  page,
  messages,
  tutor,
  open,
  quote,
  onQuote,
  onOpen,
  onClose,
}: {
  subject: Subject;
  page: StudyPage;
  messages: ChatMessage[];
  tutor: ReturnType<typeof useTutor>;
  open: boolean;
  quote: string;
  onQuote: (quote: string) => void;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const key = `${subject.id}/${page.id}`;
  const live = tutor.live[key];
  const waiting = live !== undefined;
  const error = tutor.errors[key];
  // A question saved without its answer: it failed, was stopped, or the tab was closed.
  const unanswered = !waiting && messages.at(-1)?.role === "user";
  // The answer being written takes the place it will have once saved, so nothing is redrawn when it finishes.
  const shown: ChatMessage[] = waiting && messages.at(-1)?.role === "user" ? [...messages, { role: "assistant", text: live }] : messages;
  /** Messages up to here were already in the chat when it was opened; only later ones animate in. */
  const [seen, setSeen] = useState({ key, count: messages.length });
  if (seen.key !== key || messages.length < seen.count) setSeen({ key, count: messages.length });

  useEffect(() => {
    // After the slide, and not on touch screens, where the keyboard would cover the answer.
    if (!open || !matchMedia("(pointer: fine)").matches) return;
    const timer = setTimeout(() => input.current?.focus({ preventScroll: true }), GLIDE_MS);
    return () => clearTimeout(timer);
  }, [open, quote, page.id]);

  // Closing hands the keyboard back to the button that opened the panel.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) opener.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  // Opening a page's chat shows its latest messages.
  useLayoutEffect(() => {
    const box = log.current;
    if (!box) return;
    box.style.removeProperty("--room");
    box.scrollTop = box.scrollHeight;
  }, [key]);

  // A new question glides to the top and its answer is written below it, so the text never moves while being read.
  useLayoutEffect(() => {
    const box = log.current;
    const question = [...(box?.querySelectorAll<HTMLElement>(".question") ?? [])].at(-1);
    if (!waiting || !box || !question) return;
    box.style.setProperty("--room", `${Math.max(0, box.clientHeight - question.offsetHeight - 54)}px`);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top: question.offsetTop - 12, behavior: calm ? "auto" : "smooth" });
  }, [waiting, key]);

  const send = (text: string) => {
    if (!text.trim() || waiting) return;
    void tutor.ask(subject, page, { text: text.trim(), ...(quote ? { quote } : {}) });
    setDraft("");
    onQuote("");
  };

  return (
    <>
      <button ref={opener} className={`btn tutor-open${open ? " away" : ""}`} aria-expanded={open} onClick={onOpen}>
        <Icon><path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 20l1.9-4.6A7.5 7.5 0 1 1 20 11.5z" /></Icon>
        Ask AI
      </button>
      <aside className={`tutor${open ? " open" : ""}`} inert={!open} aria-label="AI tutor" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="tutor-head">
          <div className="tutor-title">
            <h2>Ask AI</h2>
            <div className="small muted">{page.title}</div>
          </div>
          <button className="icon-btn" aria-label="Clear chat" title="Clear chat" disabled={!messages.length || waiting} onClick={() => clearChat(subject.id, page.id)}>
            <Icon><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></Icon>
          </button>
          <button className="icon-btn" aria-label="Close" title="Close" onClick={onClose}>{CLOSE}</button>
        </div>

        <div className="tutor-log" ref={log} key={`${key}${shown.length ? "" : "-empty"}`}>
          {shown.length ? (
            shown.map((m, i) => (
              <div key={i} className={`chat-msg ${m.role === "user" ? "question" : "answer prose"}${i >= seen.count ? " new" : ""}`}>
                {m.quote ? <blockquote>“{m.quote}”</blockquote> : null}
                {m.role === "user" ? m.text : <Answer text={m.text} writing={waiting && i === shown.length - 1} />}
              </div>
            ))
          ) : (
            <div className="tutor-empty">
              <h3>What would you like to know?</h3>
              <p>Ask about this page, or select any text in the notes.</p>
              <div className="tutor-starters">
                {STARTERS.map((s) => (
                  <button key={s.label} onClick={() => send(s.text)}>
                    {s.label}
                    <small>{s.hint}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          {unanswered ? (
            <div className="chat-error small" role="alert">
              <p>{error ? `Couldn't get an answer. ${error}` : "This question wasn't answered."}</p>
              <button className="btn btn-sm" onClick={() => tutor.ask(subject, page)}>Try again</button>
            </div>
          ) : null}
        </div>
        {/* Read out once, when finished, instead of word by word. */}
        <div className="sr-only" aria-live="polite">{!waiting && shown.length > seen.count && shown.at(-1)?.role === "assistant" ? shown.at(-1)!.text : ""}</div>

        <form
          className="tutor-form"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <div className="composer">
            {quote ? (
              <div className="composer-quote">
                <span>“{quote}”</span>
                <button type="button" className="icon-btn" aria-label="Remove selected text" onClick={() => onQuote("")}>{CLOSE}</button>
              </div>
            ) : null}
            <div className="composer-row">
              <textarea
                ref={input}
                rows={1}
                maxLength={1500}
                value={draft}
                aria-label="Your question"
                placeholder={quote ? "Ask about this text" : shown.length ? "Reply or ask something else" : "Ask a question"}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send(draft);
                  }
                }}
              />
              {waiting ? (
                <button type="button" key="stop" className="icon-btn send-btn" aria-label="Stop" title="Stop" onClick={() => tutor.stop(key)}>
                  <Icon><rect x="8" y="8" width="8" height="8" rx="1.5" fill="currentColor" stroke="none" /></Icon>
                </button>
              ) : (
                <button key="send" className="icon-btn send-btn" aria-label="Send" title="Send" disabled={!draft.trim()}>
                  <Icon><path d="M12 19V5M6 11l6-6 6 6" /></Icon>
                </button>
              )}
            </div>
          </div>
          <p className="tutor-note">AI can make mistakes. Check important facts.</p>
        </form>
      </aside>
    </>
  );
}

/** Small toolbar under text selected inside `area`. */
export function SelectionToolbar({
  area,
  onAsk,
}: {
  area: RefObject<HTMLElement | null>;
  /** Without `text` the student wants to type their own question about the quote. */
  onAsk: (quote: string, text?: string) => void;
}) {
  const [at, setAt] = useState<{ quote: string; left: number; top: number } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const read = () => {
      const selection = window.getSelection();
      const quote = selection?.toString().replace(/\s+/g, " ").trim() ?? "";
      if (!selection?.rangeCount || quote.length < 2 || !area.current?.contains(selection.getRangeAt(0).commonAncestorContainer)) {
        setAt(null);
        return;
      }
      const box = selection.getRangeAt(0).getBoundingClientRect();
      const half = 125;
      setAt({
        quote: quote.length > MAX_QUOTE ? `${quote.slice(0, MAX_QUOTE)}…` : quote,
        left: window.scrollX + Math.min(Math.max(box.left + box.width / 2, half + 8), document.documentElement.clientWidth - half - 8),
        top: window.scrollY + box.bottom + 8,
      });
    };
    // Wait until the selection stops changing, so the toolbar doesn't chase the pointer.
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(read, 250);
    };
    document.addEventListener("selectionchange", later);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", later);
    };
  }, [area]);

  if (!at) return null;
  const pick = (text?: string) => {
    onAsk(at.quote, text);
    window.getSelection()?.removeAllRanges();
    setAt(null);
  };
  return createPortal(
    // Keep the text selected while a button is pressed.
    <div className="selection-bar" role="toolbar" aria-label="Ask AI about the selected text" style={{ left: at.left, top: at.top }} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
      <button onClick={() => pick("Explain this in simple words.")}>Explain</button>
      <button onClick={() => pick("Give me an example of this.")}>Example</button>
      <button onClick={() => pick()}>Ask…</button>
    </div>,
    document.body,
  );
}
