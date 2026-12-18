"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { syllabusFromImages } from "@/lib/api";
import { ensureMaterial } from "@/lib/generate";
import { addSubject, newId } from "@/lib/store";
import type { SourceType, SyllabusTree } from "@/lib/types";

const STEPS: Record<SourceType, string[]> = {
  pdf: [
    "PDF is sent to the structured-pdf-data service (Docling): markdown, or token-aware chunks for large files",
    "Chunks are embedded and indexed for retrieval (RAG)",
    "Study content is generated per topic as paginated markdown",
    "A question bank is generated for confidence-based quizzes",
  ],
  "syllabus-image": [
    "The syllabus photos are read by a vision model to extract units, topics and subtopics",
    "Study material is written for each topic, a few at a time; you can start studying as soon as the first topic is ready",
    "Quizzes are generated when you take them: you choose how many questions",
  ],
};

export default function NewSubject() {
  const router = useRouter();
  const [type, setType] = useState<SourceType>("pdf");
  const [name, setName] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !files.length) return;
    setError(null);

    let syllabus: SyllabusTree | undefined;
    if (type === "syllabus-image") {
      setBusy(true);
      try {
        syllabus = await syllabusFromImages(files);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setBusy(false);
        return;
      }
    }

    const id = newId("s");
    let n = 0;
    const topics = (syllabus?.units ?? []).flatMap((u) => u.topics.map((t) => ({ id: `${id}-t${++n}`, name: t.title })));
    addSubject({
      id,
      name: name.trim(),
      source: { type, filename: files.map((f) => f.name).join(", ") },
      createdAt: new Date().toISOString(),
      status: "pending",
      topics,
      syllabus,
      pages: [],
      questions: [],
    });
    if (syllabus) ensureMaterial(id);
    router.push(`/subjects/${id}`);
  };

  return (
    <div style={{ maxWidth: 720, margin: "0 auto" }}>
      <div className="page-head">
        <div>
          <div className="small muted">
            <Link href="/">Dashboard</Link> / Add subject
          </div>
          <h1 style={{ marginTop: 4 }}>Add a subject</h1>
          <p>Upload your notes as a PDF, or just a photo of the syllabus.</p>
        </div>
      </div>

      <form className="card stack" onSubmit={submit} style={{ gap: 20 }}>
        <div className="field">
          <label htmlFor="name">Subject name</label>
          <input id="name" className="input" placeholder="e.g. Computer Networks" value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="field">
          <label>Source</label>
          <div className="segmented">
            <button type="button" className={type === "pdf" ? "active" : ""} onClick={() => { setType("pdf"); setFiles([]); setError(null); }}>
              PDF notes / book
            </button>
            <button
              type="button"
              className={type === "syllabus-image" ? "active" : ""}
              onClick={() => { setType("syllabus-image"); setFiles([]); setError(null); }}
            >
              Syllabus image
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="file">{type === "pdf" ? "PDF file" : "Syllabus image"}</label>
          <div className="dropzone">
            <input
              id="file"
              type="file"
              accept={type === "pdf" ? "application/pdf" : "image/*"}
              multiple={type === "syllabus-image"}
              onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 6))}
            />
            <div className="small" style={{ marginTop: 8 }}>
              {files.length
                ? `Selected: ${files.map((f) => f.name).join(", ")}`
                : type === "pdf"
                  ? "Choose a .pdf file"
                  : "Choose 1–6 photos of the syllabus, in page order"}
            </div>
          </div>
        </div>

        <div>
          <div className="stat-label" style={{ marginBottom: 6 }}>What happens next</div>
          <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {STEPS[type].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>

        {error ? (
          <div className="banner banner-error small" style={{ margin: 0 }}>
            <strong>Couldn&apos;t read the syllabus.</strong> {error}
          </div>
        ) : type === "pdf" ? (
          <div className="banner banner-info small" style={{ margin: 0 }}>
            PDF processing isn&apos;t connected yet: the subject is created without topics for now.
          </div>
        ) : null}

        <div className="row">
          <span className="spacer" />
          <Link href="/" className="btn">Cancel</Link>
          <button className="btn btn-primary" type="submit" disabled={busy || !name.trim() || !files.length}>
            {busy ? "Reading syllabus…" : "Create subject"}
          </button>
        </div>
      </form>
    </div>
  );
}
