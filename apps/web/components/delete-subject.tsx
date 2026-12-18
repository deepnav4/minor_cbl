"use client";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { deleteSubject } from "@/lib/store";
import type { Subject } from "@/lib/types";

/** "Delete subject" button with a confirm dialog listing everything that will be removed. */
export function DeleteSubject({ subject, reportCount, onDeleting }: { subject: Subject; reportCount: number; onDeleting: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  const confirm = () => {
    dialog.current?.close();
    onDeleting(); // stop rendering the subject before it disappears from the store
    deleteSubject(subject.id);
    router.replace("/");
  };

  return (
    <>
      <button className="btn btn-danger-ghost" onClick={() => dialog.current?.showModal()}>
        Delete
      </button>
      <dialog ref={dialog} className="confirm-dialog" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <h2>Delete {subject.name}?</h2>
        <p className="muted small">This removes the subject and everything generated from it:</p>
        <ul className="small">
          <li>{subject.syllabus ? `the syllabus tree (${plural(subject.topics.length, "topic")})` : plural(subject.topics.length, "topic")}</li>
          <li>{plural(subject.pages.length, "study page")} and your study progress</li>
          <li>{plural(subject.questions.length, "question")}</li>
          <li>{plural(reportCount, "quiz report")}, with their rankings and charts</li>
        </ul>
        <p className="small">
          <strong>This can&apos;t be undone.</strong>
        </p>
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}>
          <button className="btn" onClick={() => dialog.current?.close()} autoFocus>
            Cancel
          </button>
          <button className="btn btn-danger" onClick={confirm}>
            Delete subject
          </button>
        </div>
      </dialog>
    </>
  );
}
