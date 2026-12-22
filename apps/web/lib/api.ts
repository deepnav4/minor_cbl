import type { ChatMessage, Question, SyllabusTree } from "./types";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/** Shrinks a photo to at most 2000px on its long side (models downscale anyway) and returns a JPEG data URL. */
async function toDataUrl(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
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
    throw new Error(`can't reach the api at ${API}; is it running?`);
  }
}

async function post<T>(path: string, payload: unknown): Promise<T> {
  const res = await send(path, payload);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `api returned ${res.status}`);
  return body as T;
}

export async function syllabusFromImages(files: File[]): Promise<SyllabusTree> {
  const images = await Promise.all(files.map(toDataUrl));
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
