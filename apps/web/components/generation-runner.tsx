"use client";
import { useEffect } from "react";
import { ensureMaterial, needsMaterial } from "@/lib/generate";
import { useStore } from "@/lib/store";

/** Resumes study-material generation for any subject that still has topics without material (e.g. after a reload). */
export function GenerationRunner() {
  const state = useStore();
  const pendingIds = state?.subjects.filter(needsMaterial).map((s) => s.id).join(",") ?? "";
  useEffect(() => {
    for (const id of pendingIds.split(",").filter(Boolean)) ensureMaterial(id);
  }, [pendingIds]);
  return null;
}
