// Study material per topic, and quiz questions for a set of topics.
import { chat, parseJson, type Message } from "./llm.js";

export interface MaterialRequest {
  subject: string;
  unit: string;
  topic: string;
  subtopics: string[];
  /** Other topics in the same unit, so the notes don't repeat them. */
  siblings: string[];
}

// The web app draws these blocks: components/mermaid-diagram.tsx and lib/chart-spec.ts.
const VISUALS = `DIAGRAMS: a fenced block with the language "mermaid". Pick the kind that fits:
- flowchart TD or LR: algorithms, processes, decisions, hierarchies, architecture
- sequenceDiagram: messages between parties (protocols, handshakes, system calls)
- stateDiagram-v2: states and transitions
- classDiagram: classes and relationships
- erDiagram: database entities
- gantt: schedules and timelines. For CPU scheduling use "dateFormat X", "axisFormat %s" and tasks like "P1 :0, 5" (start, end).
- mindmap: how the ideas of a topic group together
Mermaid rules:
- In flowcharts put EVERY node and edge label in double quotes: A["wait (P)"] -->|"S = 0"| B{"Free?"}. Use simple ids (A, B, C1), never the word "end" as an id.
- At most 12 nodes, labels under 6 words. No styling, classes, colours, HTML, markdown, emojis or click actions.

CHARTS: a fenced block with the language "chart" containing one JSON object:
{"type": "bar", "title": "...", "xLabel": "...", "yLabel": "...", "unit": "ms", "labels": ["A", "B"], "series": [{"name": "...", "values": [1, 2]}]}
- type: "bar" (compare items), "hbar" (compare items with long names), "stacked" (parts of several totals), "line" (a trend, or y against x), "area" (one quantity building up), "pie" or "donut" (parts of one whole, up to 6), "radar" (rate a few options on several criteria), "scatter" (paired numbers; use "points": [[x, y], ...] in each series instead of "values", and no "labels").
- Every "values" list has exactly as many plain numbers as "labels". At most 5 series; pie and donut take one. "unit" is optional. "xLabel" names the items and "yLabel" the values, for every type including hbar.
- Never invent measurements. Chart only values you worked out in the notes, values that follow from a formula, or well-established facts. If numbers are only there to show a shape, add "note": "Illustrative values".
- If the topic involves quantities (times, costs, sizes, rates, growth, complexity, worked numbers), at least one visual MUST be a chart, e.g. the average waiting time of each algorithm in your worked example, or n² against n log₂ n for a few n.
- For topics with no numbers, use diagrams only.`;

/** Notes without their diagram and chart source, for prompts that only need the text. */
const withoutVisuals = (markdown: string) => markdown.replace(/^```(?:mermaid|chart)\b[\s\S]*?^```\s*$/gm, "");

/** Tidies a markdown reply; throws if a code block was left open (the rest of the page would turn into code). */
function readMarkdown(text: string): string {
  const markdown = text.replace(/^```(?:markdown|md)\s*\n([\s\S]*)\n```\s*$/, "$1")
    // Some models label a diagram with its own kind (```gantt) instead of ```mermaid.
    .replace(/^```(gantt|flowchart|graph|sequenceDiagram|stateDiagram(?:-v2)?|classDiagram|erDiagram|mindmap)\b([^\n]*)\n(\s*\1\b)?/gm, (_, kind, rest, repeated) => "```mermaid\n" + (repeated ?? `${kind}${rest}\n`))
    .trim();
  if ((markdown.match(/^\s*```/gm) ?? []).length % 2) throw new Error("the reply had an unfinished code block");
  return markdown;
}

export async function topicMaterial(r: MaterialRequest): Promise<string> {
  const prompt = `Write study notes for a university student on one syllabus topic.

Course: ${r.subject}
Unit: ${r.unit}
Topic: ${r.topic}
${r.subtopics.length ? `Cover these subtopics: ${r.subtopics.join(", ")}` : ""}
${r.siblings.length ? `Other topics in this unit (have their own notes, only mention them briefly if needed): ${r.siblings.join(", ")}` : ""}

Format: GitHub markdown, 500–900 words.
- Start with a one-paragraph overview (no top-level "#" title; the app shows the topic name).
- Use "##" sections for the main ideas, short paragraphs, bullet lists, and a small table or worked example where it helps.
- Put code, formulas or algorithms in fenced code blocks.
- Include 2–4 visuals (diagrams or charts, described below), each placed right after the text it explains. Use a visual only where it teaches something; vary the kinds.
- End with "## Key points" (4–6 bullets) that a student could revise from before an exam.

${VISUALS}

Be accurate and exam-oriented. Reply with the markdown only.`;

  return chat([{ role: "user", content: prompt }], { maxTokens: 4000 }, (text) => {
    const markdown = readMarkdown(text);
    if (markdown.split(/\s+/).length < 200) throw new Error("the notes were too short");
    return markdown;
  });
}

export interface TutorMessage {
  role: "user" | "assistant";
  text: string;
  /** Text the student selected in the notes. */
  quote?: string;
}

/** Answers a student's question about the page they are reading, streaming it to `onText`. The last message is the new question. */
export async function tutorReply(
  r: { subject: string; topic: string; notes: string; messages: TutorMessage[] },
  onText: (soFar: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const system = `You are a friendly, precise tutor. A university student is reading the study notes below and asks you about them.

Course: ${r.subject}
Page: ${r.topic}

<notes>
${r.notes.slice(0, 9000)}
</notes>

How to answer:
- Answer the question directly in simple words, usually 60–150 words. Go longer only if asked.
- Use the notes first and your general course knowledge where they fall short. If the notes contain a mistake, say so.
- If you aren't sure, say so. If the question has nothing to do with the course, say so in one sentence and steer back.
- When the student asks to be tested, ask ONE question and stop; don't reveal the answer. When they reply, say whether it is right, explain why, then offer another.
- When the student wants to teach the topic back, invite them to explain it. After they do, say what was right, what was wrong and what they left out.
- Format: markdown with short paragraphs or a short list. No headings and no LaTeX; write formulas as plain text or in a code block.
- A small diagram is welcome when it explains better than words: one fenced "mermaid" block (flowchart TD or sequenceDiagram, every flowchart label in double quotes). It is shown in a narrow column, so keep it tall and slim: at most 6 nodes, labels under 5 words, at most one branch.`;

  const messages: Message[] = r.messages.map((m) => ({
    role: m.role,
    content: m.quote ? `About this part of the notes:\n"""${m.quote}"""\n\n${m.text}` : m.text,
  }));
  return chat([{ role: "system", content: system }, ...messages], { maxTokens: 1200, fast: true, onText, signal }, readMarkdown);
}

export interface QuizTopic {
  id: string;
  name: string;
  subtopics: string[];
  /** How many questions to write for this topic. */
  count: number;
  /** Start of the topic's study notes, so questions match what was studied. */
  notes?: string;
}

export interface QuizQuestion {
  topicId: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
  difficulty: 1 | 2 | 3;
}

export async function generateQuiz(subject: string, topics: QuizTopic[]): Promise<QuizQuestion[]> {
  const total = topics.reduce((s, t) => s + t.count, 0);
  const list = topics
    .map(
      (t) =>
        `- topicId "${t.id}": ${t.name}${t.subtopics.length ? ` (${t.subtopics.join(", ")})` : ""} → ${t.count} question${t.count > 1 ? "s" : ""}` +
        (t.notes ? `\n  Notes excerpt: ${withoutVisuals(t.notes).slice(0, 1200).replace(/\s+/g, " ")}` : ""),
    )
    .join("\n");

  const prompt = `Write ${total} multiple-choice questions for a "${subject}" quiz, exactly as many per topic as listed:
${list}

Reply with JSON only:
{"questions": [{"topicId": string, "prompt": string, "options": [4 strings], "answer": index of the correct option (0-3), "explanation": one or two sentences, "difficulty": 1 | 2 | 3}]}

Rules:
- Exactly 4 options, one clearly correct; distractors should be plausible common mistakes.
- difficulty: 1 = recall a fact, 2 = understand/compare, 3 = apply/calculate/multi-step. Mix them.
- Questions must be answerable from standard course knowledge of that topic; no "all of the above" or "none of the above".
- Keep prompts under 40 words and options under 15 words each.`;

  return chat([{ role: "user", content: prompt }], { json: true, maxTokens: 400 + total * 250 }, (text) => readQuestions(text, topics));
}

function readQuestions(text: string, topics: QuizTopic[]): QuizQuestion[] {
  const raw = parseJson(text) as { questions?: unknown };
  // Models sometimes write a few extra; keep only as many per topic as were asked for.
  const left = new Map(topics.map((t) => [t.id, t.count]));
  const out: QuizQuestion[] = [];
  for (const q of Array.isArray(raw.questions) ? raw.questions : []) {
    const options = Array.isArray(q?.options) ? q.options.map((o: unknown) => String(o).trim()).filter(Boolean) : [];
    const answer = Number(q?.answer);
    if (!left.get(q?.topicId) || typeof q?.prompt !== "string" || options.length !== 4 || !(answer >= 0 && answer < 4)) continue;
    left.set(q.topicId, left.get(q.topicId)! - 1);
    // Models favour putting the answer first; shuffle so the position carries no hint.
    const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
    out.push({
      topicId: q.topicId,
      prompt: q.prompt.trim(),
      options: order.map((i) => options[i]),
      answer: order.indexOf(answer),
      explanation: String(q.explanation ?? "").trim(),
      difficulty: ([1, 2, 3].includes(Number(q.difficulty)) ? Number(q.difficulty) : 2) as 1 | 2 | 3,
    });
  }
  if (!out.length) throw new Error("the model returned no usable questions; try again");
  return out;
}
