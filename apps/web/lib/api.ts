import type { ChatMessage, Question, SyllabusTree } from "./types";

const API = "/api";
/** Vercel refuses requests over 4.5 MB, so all photos together must stay below this many characters. */
const MAX_UPLOAD = 4_000_000;
/** [longest side in px, JPEG quality], best first. */
const PHOTO_SIZES = [[2000, 0.85], [1600, 0.8], [1400, 0.7], [1200, 0.6], [1000, 0.5]] as const;

/** Shrinks a photo to at most 2000px on its long side (models downscale anyway), or smaller to fit `budget`. Returns a JPEG data URL. */
async function toDataUrl(file: File, budget: number): Promise<string> {
  const img = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  let url = "";
  for (const [side, quality] of PHOTO_SIZES) {
    const scale = Math.min(1, side / Math.max(img.width, img.height));
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= budget) break;
  }
  return url;
}

async function send(path: string, payload: unknown, signal?: AbortSignal): Promise<Response> {
  try {
    return await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error("can't reach the server; check your connection");
  }
}

async function post<T>(path: string, payload: unknown): Promise<T> {
  const res = await send(path, payload);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `api returned ${res.status}`);
  return body as T;
}

export async function syllabusFromImages(files: File[]): Promise<SyllabusTree> {
  const images = await Promise.all(files.map((f) => toDataUrl(f, MAX_UPLOAD / files.length)));
  return post<SyllabusTree>("/syllabus/image", { images });
}

export async function topicMaterial(req: {
  subject: string;
  unit: string;
  topic: string;
  subtopics: string[];
  siblings: string[];
}): Promise<string> {
  return (await post<{ markdown: string }>("/study/topic", req)).markdown;
}

/** Streams the tutor's answer: `onText` gets all the text so far. Resolves with the finished answer. */
export async function askTutor(
  req: { subject: string; topic: string; notes: string; messages: ChatMessage[] },
  onText: (soFar: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const res = await send("/study/ask", req, signal);
  if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? `api returned ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw new Error("the connection closed before the answer was finished");
    rest += value;
    const lines = rest.split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      const part = JSON.parse(line) as { add?: string; text?: string; done?: string; error?: string };
      if (part.error !== undefined) throw new Error(part.error);
      if (part.done !== undefined) return part.done;
      text = part.text ?? text + (part.add ?? "");
    }
    onText(text);
  }
}

export type GeneratedQuestion = Omit<Question, "id">;

export async function generateQuiz(
  subject: string,
  topics: { id: string; name: string; subtopics: string[]; count: number; notes?: string }[],
): Promise<GeneratedQuestion[]> {
  return (await post<{ questions: GeneratedQuestion[] }>("/quiz/generate", { subject, topics })).questions;
}
