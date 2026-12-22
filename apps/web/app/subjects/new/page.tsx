"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { syllabusFromImages } from "@/lib/api";
import { ensureMaterial } from "@/lib/generate";
import { addSubject, newId } from "@/lib/store";
import type { SourceType, SyllabusTree } from "@/lib/types";

const NEXT_STEPS = [
  "The subject name, units and topics are read from your photos.",
  "Study notes are written for each topic. You can start as soon as the first is ready.",
  "Quizzes are made when you take them.",
];

export default function NewSubject() {
  const router = useRouter();
  const [type, setType] = useState<SourceType>("syllabus-image");
  const [name, setName] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  /** What was read from the photos; reading starts as soon as they are chosen. */
  const [syllabus, setSyllabus] = useState<SyllabusTree | null>(null);
  const [reading, setReading] = useState(false);
  const [autoNamed, setAutoNamed] = useState(false);
  /** Bumped when the photos change, so a slow earlier reply is ignored. */
  const readId = useRef(0);
  const nameInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    readId.current++;
    setFiles([]);
    setSyllabus(null);
    setReading(false);
    setError(null);
    if (autoNamed) setName("");
    setAutoNamed(false);
  };

  const readPhotos = async (photos: File[]) => {
    const mine = ++readId.current;
    setSyllabus(null);
    setError(null);
    setReading(true);
    // A name filled in from earlier photos is replaced; one the user typed is kept.
    if (autoNamed) setName("");
    setAutoNamed(false);
    try {
      const tree = await syllabusFromImages(photos);
      if (mine !== readId.current) return;
      setSyllabus(tree);
      const typed = nameInput.current?.value.trim();
      if (!typed && tree.subject) {
        setName(tree.subject);
        setAutoNamed(true);
      }
    } catch (err) {
      if (mine === readId.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mine === readId.current) setReading(false);
    }
  };

  const chooseFiles = (chosen: File[]) => {
    if (!chosen.length) return; // the file dialog was cancelled
    setFiles(chosen);
    if (type === "syllabus-image") readPhotos(chosen);
  };

  const photos = type === "syllabus-image";
  const ready = !!name.trim() && files.length > 0 && (!photos || !!syllabus);
  const topicCount = syllabus?.units.reduce((n, u) => n + u.topics.length, 0) ?? 0;
  const detecting = reading && !name;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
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
      syllabus: syllabus ?? undefined,
      pages: [],
      questions: [],
    });
    if (syllabus) ensureMaterial(id);
    router.push(`/subjects/${id}`);
  };

  return (
    <div className="narrow">
      <div className="page-head">
        <div>
          <div className="crumbs">
            <Link href="/">Dashboard</Link> / Add subject
          </div>
          <h1>Add a subject</h1>
          <p>Start with a photo of your syllabus. Notes and quizzes are made for you.</p>
        </div>
      </div>

      <form className="card stack" onSubmit={submit} style={{ gap: 24 }}>
        <div className="field">
          <span className="field-label" id="source-label">Create from</span>
          <div className="segmented" role="group" aria-labelledby="source-label">
            {(["syllabus-image", "pdf"] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={type === t ? "active" : ""}
                aria-pressed={type === t}
                onClick={() => { if (t !== type) { reset(); setType(t); } }}
              >
                {t === "pdf" ? "PDF notes" : "Syllabus photo"}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="file">{type === "pdf" ? "PDF file" : "Syllabus photos"}</label>
          <div className="dropzone">
            <input
              key={type}
              id="file"
              type="file"
              accept={type === "pdf" ? "application/pdf" : "image/*"}
              multiple={type === "syllabus-image"}
              onChange={(e) => chooseFiles(Array.from(e.target.files ?? []).slice(0, photos ? 6 : 1))}
            />
            <div style={{ fontWeight: 500 }}>
              {files.length ? files.map((f) => f.name).join(", ") : `Choose ${type === "pdf" ? "a file" : "photos"} or drop ${type === "pdf" ? "it" : "them"} here`}
            </div>
            <div className="small muted" style={{ marginTop: 4 }}>
              {files.length ? "Click to choose again" : type === "pdf" ? "One PDF" : "Up to 6 photos, in page order"}
            </div>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="name">Subject name</label>
          <div className={`name-box ${detecting ? "detecting" : ""}`}>
            <input
              ref={nameInput}
              id="name"
              className="input"
              placeholder={detecting ? "" : photos && !syllabus ? "Filled in from your photo, or type it" : "e.g. Computer Networks"}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setAutoNamed(false);
              }}
            />
          </div>
          <div className="small muted" role="status">
            {reading
              ? "Reading your syllabus…"
              : syllabus
                ? `${autoNamed ? "Name found in your photo. You can edit it." : syllabus.subject ? "Syllabus read." : "No subject name in the photo, please type it."} ${syllabus.units.length} ${syllabus.units.length === 1 ? "unit" : "units"}, ${topicCount} topics.`
                : null}
          </div>
        </div>

        {photos ? (
          <div className="small muted">
            <div style={{ marginBottom: 4 }}>What happens next</div>
            <ol style={{ margin: 0, paddingLeft: 18 }}>
              {NEXT_STEPS.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
        ) : null}

        {error ? (
          <div className="banner banner-error small" style={{ margin: 0 }}>
            <strong>Couldn&apos;t read the syllabus.</strong> {error}{" "}
            <button type="button" className="btn btn-sm" onClick={() => readPhotos(files)}>Try again</button>
          </div>
        ) : type === "pdf" ? (
          <div className="banner small" style={{ margin: 0 }}>
            PDF reading isn&apos;t available yet, so this subject will have no topics. Use a syllabus photo to get notes and quizzes.
          </div>
        ) : null}

        <div className="row">
          <span className="spacer" />
          <Link href="/" className="btn">Cancel</Link>
          <button className="btn btn-primary" type="submit" disabled={!ready}>
            {reading ? "Reading syllabus…" : "Create subject"}
          </button>
        </div>
      </form>
    </div>
  );
}
