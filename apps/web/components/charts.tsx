"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const SERIES_COLORS = ["#1f6f6a", "#8a8f97", "#c9973f", "#7a6a94", "#b5483f"];
const tooltip = { fontSize: 13, border: "1px solid #e7e6e3", borderRadius: 7, boxShadow: "none" };
const legendText = (name: string) => <span style={{ color: "#64686e" }}>{name}</span>;
const axis = { fontSize: 12, fill: "#64686e" };

/** Proficiency over quiz attempts. One line per series key. */
export function ProficiencyChart({
  data,
  series,
  height = 240,
}: {
  data: Record<string, string | number | null>[];
  series: { key: string; name: string }[];
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
        <CartesianGrid stroke="#efeeeb" vertical={false} />
        <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: "#e7e6e3" }} />
        <YAxis domain={[0, 100]} tick={axis} tickLine={false} axisLine={false} unit="%" />
        <Tooltip contentStyle={tooltip} formatter={(v) => `${v}%`} />
        {series.length > 1 ? <Legend wrapperStyle={{ fontSize: 12 }} formatter={legendText} /> : null}
        {series.map((s, i) => (
          <Line
            key={s.key}
            type="linear"
            dataKey={s.key}
            name={s.name}
            stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
            strokeWidth={2}
            dot={{ r: 3 }}
            connectNulls
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Stacked quadrant counts per attempt. */
export function QuadrantTrendChart({ data, height = 240 }: { data: Record<string, string | number>[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -24 }} barSize={28}>
        <CartesianGrid stroke="#efeeeb" vertical={false} />
        <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: "#e7e6e3" }} />
        <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={tooltip} />
        <Bar dataKey="mastery" name="Mastery" stackId="q" fill="#3a8560" isAnimationActive={false} />
        <Bar dataKey="doubt" name="Doubt" stackId="q" fill="#c9973f" isAnimationActive={false} />
        <Bar dataKey="uninformed" name="Uninformed" stackId="q" fill="#9a9ea5" isAnimationActive={false} />
        <Bar dataKey="misinformed" name="Misinformed" stackId="q" fill="#b5483f" isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Time taken vs time allowed (or, on older reports, ideal time) per question. */
export function QuestionTimeChart({ data, referenceName, height = 240 }: { data: { label: string; taken: number; reference: number }[]; referenceName: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -20 }} barGap={2}>
        <CartesianGrid stroke="#efeeeb" vertical={false} />
        <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: "#e7e6e3" }} />
        <YAxis tick={axis} tickLine={false} axisLine={false} unit="s" />
        <Tooltip contentStyle={tooltip} formatter={(v) => `${v}s`} />
        <Legend wrapperStyle={{ fontSize: 12 }} formatter={legendText} />
        <Bar dataKey="reference" name={referenceName} fill="#d3d2ce" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="taken" name="Your time" fill="#1f6f6a" radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
