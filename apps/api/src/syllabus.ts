import { chat, parseJson } from "./llm.js";

// Syllabus image(s) → syllabus tree, using a vision model through OpenRouter.

export interface SyllabusTopic {
  title: string;
  subtopics: string[];
}

export interface SyllabusUnit {
  title: string;
  topics: SyllabusTopic[];
}

export interface SyllabusTree {
  subject: string;
  units: SyllabusUnit[];
}

const PROMPT = `You are reading photos of a university course syllabus (possibly several pages, in order).
Extract the course content as a tree and reply with JSON only, in exactly this shape:
{"subject": string, "units": [{"title": string, "topics": [{"title": string, "subtopics": string[]}]}]}

Rules:
- "subject" is the course name as printed (empty string if not visible).
- Keep units in the printed order and keep their labels, e.g. "Unit 1: Introduction".
- Split comma/semicolon-separated lists into separate topics. Put finer items under "subtopics" only when the syllabus clearly nests them.
- Copy wording from the image; fix only obvious OCR-style typos. Do not invent topics.
- Each topic title must make sense on its own: when a list item depends on its lead-in, add that context
  (e.g. "deadlock conditions, prevention, avoidance" → "Deadlock conditions", "Deadlock prevention", "Deadlock avoidance").
- Ignore course codes, credits, marks, outcomes, textbooks and references.
- If the syllabus has no units, use one unit titled "Topics".`;

const clean = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
/** "process states" → "Process states" (keeps acronyms like "OS structure" as they are). */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Drops empty nodes and duplicates so the web app always gets a usable tree. */
export function normalize(raw: unknown): SyllabusTree {
  const r = (raw ?? {}) as { subject?: unknown; units?: unknown };
  const units = (Array.isArray(r.units) ? r.units : [])
    .map((u: { title?: unknown; topics?: unknown }) => {
      const seen = new Set<string>();
      const topics = (Array.isArray(u?.topics) ? u.topics : [])
        .map((t: { title?: unknown; subtopics?: unknown }) => ({
          title: cap(clean(t?.title)),
          subtopics: [...new Set((Array.isArray(t?.subtopics) ? t.subtopics : []).map(clean).filter(Boolean).map(cap))],
        }))
        .filter((t) => t.title && !seen.has(t.title.toLowerCase()) && seen.add(t.title.toLowerCase()));
      return { title: clean(u?.title), topics };
    })
    .filter((u) => u.topics.length > 0)
    .map((u, i) => ({ ...u, title: u.title || `Unit ${i + 1}` }));
  return { subject: clean(r.subject), units };
}

/** images: data URLs (data:image/...;base64,...) */
export async function syllabusFromImages(images: string[]): Promise<SyllabusTree> {
  const text = await chat(
    [{ role: "user", content: [{ type: "text", text: PROMPT }, ...images.map((url) => ({ type: "image_url" as const, image_url: { url } }))] }],
    { json: true },
  );
  const tree = normalize(parseJson(text));
  if (!tree.units.length) throw new Error("no topics found in the image(s); try a clearer photo");
  return tree;
}
