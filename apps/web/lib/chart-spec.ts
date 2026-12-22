// The ```chart blocks inside study notes: a small JSON format the AI writes and <StudyChart> draws.
// Anything that doesn't fit is rejected here, so a bad block never breaks the page.

export type ChartType = "bar" | "hbar" | "stacked" | "line" | "area" | "pie" | "donut" | "radar" | "scatter";
const TYPES: ChartType[] = ["bar", "hbar", "stacked", "line", "area", "pie", "donut", "radar", "scatter"];

export interface ChartSpec {
  type: ChartType;
  title: string;
  xLabel?: string;
  yLabel?: string;
  unit?: string;
  /** e.g. "Illustrative values" */
  note?: string;
  labels: string[];
  series: { name: string; values: number[] }[];
  /** Scatter only. */
  points: { name: string; points: [number, number][] }[];
}

/** More series than this can't be told apart by colour. */
export const MAX_SERIES = 5;

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function parseChart(source: string): ChartSpec | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(source);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || !TYPES.includes(raw.type as ChartType) || !Array.isArray(raw.series)) return null;
  const type = raw.type as ChartType;
  const series = raw.series.filter((s) => s && typeof s === "object") as Record<string, unknown>[];
  if (!series.length || series.length > MAX_SERIES) return null;
  const nameOf = (s: Record<string, unknown>, i: number) => text(s.name) ?? (series.length > 1 ? `Series ${i + 1}` : text(raw.yLabel) ?? "Value");
  const base = {
    type,
    title: text(raw.title) ?? "",
    xLabel: text(raw.xLabel),
    yLabel: text(raw.yLabel),
    unit: text(raw.unit),
    note: text(raw.note),
  };

  if (type === "scatter") {
    const points = series.map((s, i) => ({
      name: nameOf(s, i),
      points: (Array.isArray(s.points) ? s.points : []).filter((p): p is [number, number] => Array.isArray(p) && isNumber(p[0]) && isNumber(p[1])),
    }));
    return points.every((s) => s.points.length) ? { ...base, labels: [], series: [], points } : null;
  }

  const labels = Array.isArray(raw.labels) ? raw.labels.map(String) : [];
  const values = series.map((s, i) => ({ name: nameOf(s, i), values: Array.isArray(s.values) ? s.values : [] }));
  if (!labels.length || !values.every((s) => s.values.length === labels.length && s.values.every(isNumber))) return null;
  const round = type === "pie" || type === "donut";
  if (round && (values.length > 1 || values[0].values.some((v) => v < 0) || !values[0].values.some((v) => v > 0))) return null;
  return { ...base, labels, series: values, points: [] };
}

/** Pie slices, largest first; everything past the fifth is folded into "Other". */
export function slices(spec: ChartSpec) {
  const all = spec.labels.map((name, i) => ({ name, value: spec.series[0].values[i] })).filter((s) => s.value > 0);
  const total = all.reduce((n, s) => n + s.value, 0);
  all.sort((a, b) => b.value - a.value);
  const shown = all.length > MAX_SERIES + 1 ? all.slice(0, MAX_SERIES) : all;
  if (shown.length < all.length) shown.push({ name: "Other", value: all.slice(MAX_SERIES).reduce((n, s) => n + s.value, 0) });
  return shown.map((s) => ({ ...s, share: Math.round((s.value / total) * 100) }));
}
