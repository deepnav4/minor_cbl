import { tmpdir } from "node:os";
import { createWorker } from "tesseract.js";
import { chat, parseJson } from "./llm.js";

// Syllabus image(s) → syllabus tree, using a vision model (see llm.ts).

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
- "subject" is the course name as printed (empty string if not visible), without the course code.
  Use title case if it is printed in capitals, e.g. "OPERATING SYSTEMS (CS-301)" → "Operating Systems".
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

function readTree(text: string): SyllabusTree {
  const tree = normalize(parseJson(text));
  if (!tree.units.length) throw new Error("no topics found in the image(s); try a clearer photo");
  return tree;
}

/** Reads printed text on this computer: free and unlimited, but weaker than a vision model on blurry or handwritten pages. */
async function textFromImages(images: string[]): Promise<string> {
  // The English language file (a few MB) is downloaded once, then kept in the temp folder.
  const worker = await createWorker("eng", undefined, { cachePath: tmpdir() });
  try {
    const pages: string[] = [];
    for (const url of images) {
      const { data } = await worker.recognize(Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
      pages.push(data.text.trim());
    }
    return pages.join("\n\n--- next page ---\n\n");
  } finally {
    await worker.terminate();
  }
}

/** images: data URLs (data:image/...;base64,...) */
export async function syllabusFromImages(images: string[]): Promise<SyllabusTree> {
  try {
    return await chat(
      [{ role: "user", content: [{ type: "text", text: PROMPT }, ...images.map((url) => ({ type: "image_url" as const, image_url: { url } }))] }],
      { json: true, wait: false },
      readTree,
    );
  } catch (err) {
    console.warn(`[syllabus] no vision model available, reading the text locally instead (${err instanceof Error ? err.message : err})`);
  }
  const text = await textFromImages(images);
  if (text.replace(/\W/g, "").length < 40) throw new Error("couldn't read text in the photo; try a sharper, straight-on photo");
  return chat(
    [{ role: "user", content: `${PROMPT}\n\nThe photos were already converted to text, which may contain small scanning errors:\n\n${text}` }],
    { json: true },
    readTree,
  );
}
