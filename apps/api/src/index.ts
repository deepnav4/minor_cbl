import express from "express";
import cors from "cors";
import { createPdfClient } from "@minor/pdf-client";
import { syllabusFromImages } from "./syllabus.js";
import { generateQuiz, topicMaterial, tutorReply, type QuizTopic, type TutorMessage } from "./study.js";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const pdf = createPdfClient(process.env.PDF_SERVICE_URL);

app.use(cors());
app.use(express.json({ limit: "25mb" })); // syllabus photos arrive as base64 data URLs

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Checks whether the structured-pdf-data microservice is reachable.
app.get("/pdf/health", async (_req, res) => {
  try {
    res.json(await pdf.health());
  } catch (err) {
    res.status(502).json({ error: String(err) });
  }
});

// GET /pdf/process?source=<pdf url> → markdown (small doc) or chunks (large doc)
app.get("/pdf/process", async (req, res) => {
  const source = req.query.source;
  if (typeof source !== "string" || !source) {
    res.status(400).json({ error: "query param `source` (PDF URL) is required" });
    return;
  }
  try {
    res.json(await pdf.processDocument(source));
  } catch (err) {
    res.status(502).json({ error: String(err) });
  }
});

// POST /syllabus/image  { images: ["data:image/jpeg;base64,…", …] } → SyllabusTree
app.post("/syllabus/image", async (req, res) => {
  const images = req.body?.images;
  const valid = Array.isArray(images) && images.length > 0 && images.length <= 6 &&
    images.every((i) => typeof i === "string" && i.startsWith("data:image/"));
  if (!valid) {
    res.status(400).json({ error: "body must be { images: [1–6 image data URLs] }" });
    return;
  }
  try {
    res.json(await syllabusFromImages(images));
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

// POST /study/topic  { subject, unit, topic, subtopics[], siblings[] } → { markdown }
app.post("/study/topic", async (req, res) => {
  const b = req.body ?? {};
  if (!str(b.subject) || !str(b.topic)) {
    res.status(400).json({ error: "subject and topic are required" });
    return;
  }
  try {
    const markdown = await topicMaterial({
      subject: str(b.subject),
      unit: str(b.unit),
      topic: str(b.topic),
      subtopics: strs(b.subtopics),
      siblings: strs(b.siblings),
    });
    res.json({ markdown });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// POST /study/ask  { subject, topic, notes, messages: [{ role, text, quote? }] } → one JSON object per line:
// { add } more text · { text } replace everything so far · { done } the finished markdown · { error }
app.post("/study/ask", async (req, res) => {
  const b = req.body ?? {};
  const messages: TutorMessage[] = (Array.isArray(b.messages) ? b.messages : [])
    .map((m: Record<string, unknown>) => ({
      role: m?.role === "assistant" ? ("assistant" as const) : ("user" as const),
      text: str(m?.text).slice(0, 4000),
      quote: str(m?.quote).slice(0, 700) || undefined,
    }))
    .filter((m: TutorMessage) => m.text)
    .slice(-9); // the question plus the last few turns; free models have small per-minute limits
  while (messages[0]?.role === "assistant") messages.shift();
  if (!str(b.subject) || !str(b.topic) || messages.at(-1)?.role !== "user") {
    res.status(400).json({ error: "subject, topic and a question are required" });
    return;
  }
  const gone = new AbortController();
  res.on("close", () => gone.abort()); // the student pressed Stop or left: don't keep the model writing
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.flushHeaders();
  const send = (line: { add: string } | { text: string } | { done: string } | { error: string }) => res.write(`${JSON.stringify(line)}\n`);
  let sent = "";
  try {
    const markdown = await tutorReply(
      { subject: str(b.subject), topic: str(b.topic), notes: str(b.notes), messages },
      (text) => {
        send(text.startsWith(sent) ? { add: text.slice(sent.length) } : { text });
        sent = text;
      },
      gone.signal,
    );
    send({ done: markdown });
  } catch (err) {
    if (gone.signal.aborted) return;
    send({ error: err instanceof Error ? err.message : String(err) });
  }
  res.end();
});

// POST /quiz/generate  { subject, topics: [{ id, name, subtopics[], count, notes? }] } → { questions }
app.post("/quiz/generate", async (req, res) => {
  const b = req.body ?? {};
  const topics: QuizTopic[] = (Array.isArray(b.topics) ? b.topics : [])
    .map((t: Record<string, unknown>) => ({
      id: str(t?.id),
      name: str(t?.name),
      subtopics: strs(t?.subtopics),
      count: Math.max(0, Math.min(10, Math.round(Number(t?.count) || 0))),
      notes: str(t?.notes) || undefined,
    }))
    .filter((t: QuizTopic) => t.id && t.name && t.count > 0);
  const total = topics.reduce((s, t) => s + t.count, 0);
  if (!str(b.subject) || !topics.length || total > 30) {
    res.status(400).json({ error: "subject and 1–30 questions across topics are required" });
    return;
  }
  try {
    res.json({ questions: await generateQuiz(str(b.subject), topics) });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.listen(port, () => {
  console.log(`api listening on http://localhost:${port}`);
});
