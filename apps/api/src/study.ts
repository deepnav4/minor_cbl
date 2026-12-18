// Study material per topic, and quiz questions for a set of topics.
import { chat, parseJson } from "./llm.js";

export interface MaterialRequest {
  subject: string;
  unit: string;
  topic: string;
  subtopics: string[];
  /** Other topics in the same unit, so the notes don't repeat them. */
  siblings: string[];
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
- End with "## Key points" (4–6 bullets) that a student could revise from before an exam.
Be accurate and exam-oriented. Reply with the markdown only.`;

  const text = await chat([{ role: "user", content: prompt }], { maxTokens: 2500 });
  return text.replace(/^```(?:markdown|md)?\s*\n([\s\S]*)\n```\s*$/, "$1").trim();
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
        (t.notes ? `\n  Notes excerpt: ${t.notes.slice(0, 1200).replace(/\s+/g, " ")}` : ""),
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

  const raw = parseJson(await chat([{ role: "user", content: prompt }], { json: true, maxTokens: 400 + total * 250 })) as { questions?: unknown };
  const ids = new Set(topics.map((t) => t.id));
  const out: QuizQuestion[] = [];
  for (const q of Array.isArray(raw.questions) ? raw.questions : []) {
    const options = Array.isArray(q?.options) ? q.options.map((o: unknown) => String(o).trim()).filter(Boolean) : [];
    const answer = Number(q?.answer);
    if (!ids.has(q?.topicId) || typeof q?.prompt !== "string" || options.length !== 4 || !(answer >= 0 && answer < 4)) continue;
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
