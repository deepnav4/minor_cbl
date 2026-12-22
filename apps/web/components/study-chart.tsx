"use client";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { type ChartSpec, MAX_SERIES, slices } from "@/lib/chart-spec";

// Checked for colour-blind separation and contrast on white, in this order. A sixth pie slice is grey.
const COLORS = ["#008c7d", "#c28413", "#5a6cc0", "#b5483f", "#8f55a3"];
const OTHER = "#9a9ea5";
const INK = "#64686e";
const tick = { fontSize: 12, fill: INK };
const grid = "#efeeeb";
const axisLine = { stroke: "#e7e6e3" };
const tooltip = { fontSize: 13, border: "1px solid #e7e6e3", borderRadius: 7, boxShadow: "none", color: "#1c1f23" };
const legendText = (name: string) => <span style={{ color: INK }}>{name}</span>;
const axisLabel = (value: string | undefined, side: "x" | "y") =>
  !value
    ? undefined
    : side === "x"
      ? { value, position: "insideBottom" as const, offset: -4, fontSize: 12, fill: INK }
      : { value, angle: -90, position: "insideLeft" as const, offset: 14, fontSize: 12, fill: INK, style: { textAnchor: "middle" as const } };

export function StudyChart({ spec }: { spec: ChartSpec }) {
  const { type, xLabel, yLabel } = spec;
  const round = type === "pie" || type === "donut";
  const unit = spec.unit ? (spec.unit === "%" ? "%" : ` ${spec.unit}`) : "";
  const format = (v: unknown) => `${v}${unit}`;
  const names = type === "scatter" ? spec.points.map((s) => s.name) : spec.series.map((s) => s.name);
  const data: Record<string, string | number>[] = spec.labels.map((label, i) => ({
    label,
    ...Object.fromEntries(spec.series.map((s, k) => [`s${k}`, s.values[i]])),
  }));

  const legend = names.length > 1 ? <Legend verticalAlign="top" align="left" height={30} wrapperStyle={{ fontSize: 12 }} formatter={legendText} /> : null;
  const tip = <Tooltip contentStyle={tooltip} itemStyle={{ color: "#1c1f23" }} formatter={format} cursor={{ fill: "#f4f4f2", stroke: "#d3d2ce" }} />;
  const margin = { top: 16, right: 16, bottom: xLabel ? 18 : 4, left: yLabel ? 4 : -12 };

  // Lines over numbers (1, 2, 4, 8…) use a true number scale, so uneven steps aren't drawn evenly.
  const numbers = spec.labels.map(Number);
  const numeric = spec.labels.every((l) => l.trim() !== "") && numbers.every((n, i) => Number.isFinite(n) && (i === 0 || n > numbers[i - 1]));
  const overNumbers = numeric && (type === "line" || type === "area");
  const plotted: Record<string, string | number>[] = overNumbers ? data.map((d, i) => ({ ...d, label: numbers[i] })) : data;
  const xAxis = overNumbers ? (
    <XAxis
      dataKey="label"
      type="number"
      domain={["dataMin", "dataMax"]}
      ticks={numbers.length <= 12 ? numbers : undefined}
      padding={{ left: 12, right: 12 }}
      tick={tick}
      tickLine={false}
      axisLine={axisLine}
      label={axisLabel(xLabel, "x")}
    />
  ) : (
    <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={axisLine} label={axisLabel(xLabel, "x")} />
  );
  const yAxis = <YAxis tick={tick} tickLine={false} axisLine={false} unit={unit === "%" ? "%" : undefined} label={axisLabel(yLabel, "y")} />;
  const oneSeries = spec.series.length === 1;

  let height = 280;
  let chart: React.ReactElement;
  if (type === "hbar") {
    height = Math.max(160, 50 + spec.labels.length * (18 + spec.series.length * 18));
    const width = Math.min(180, 24 + Math.max(...spec.labels.map((l) => l.length)) * 7);
    chart = (
      <BarChart data={data} layout="vertical" margin={{ ...margin, right: 44, left: 0, bottom: yLabel ? 18 : 4 }} barGap={2}>
        <CartesianGrid stroke={grid} horizontal={false} />
        <XAxis type="number" tick={tick} tickLine={false} axisLine={false} label={axisLabel(yLabel, "x")} />
        <YAxis type="category" dataKey="label" width={width} tick={tick} tickLine={false} axisLine={axisLine} />
        {tip}
        {legend}
        {spec.series.map((s, i) => (
          <Bar key={i} dataKey={`s${i}`} name={s.name} fill={COLORS[i]} maxBarSize={24} radius={[0, 4, 4, 0]} isAnimationActive={false}>
            {oneSeries ? <LabelList dataKey={`s${i}`} position="right" fontSize={12} fill={INK} formatter={format} /> : null}
          </Bar>
        ))}
      </BarChart>
    );
  } else if (type === "bar" || type === "stacked") {
    const stacked = type === "stacked";
    chart = (
      <BarChart data={data} margin={margin} barGap={2}>
        <CartesianGrid stroke={grid} vertical={false} />
        {xAxis}
        {yAxis}
        {tip}
        {legend}
        {spec.series.map((s, i) => (
          <Bar
            key={i}
            dataKey={`s${i}`}
            name={s.name}
            fill={COLORS[i]}
            stackId={stacked ? "all" : undefined}
            stroke={stacked ? "#fff" : undefined}
            strokeWidth={stacked ? 1 : 0}
            maxBarSize={stacked ? 32 : 24}
            radius={stacked && i < spec.series.length - 1 ? 0 : [4, 4, 0, 0]}
            isAnimationActive={false}
          >
            {oneSeries && spec.labels.length <= 10 ? <LabelList dataKey={`s${i}`} position="top" fontSize={12} fill={INK} /> : null}
          </Bar>
        ))}
      </BarChart>
    );
  } else if (type === "line") {
    chart = (
      <LineChart data={plotted} margin={margin}>
        <CartesianGrid stroke={grid} vertical={false} />
        {xAxis}
        {yAxis}
        {tip}
        {legend}
        {spec.series.map((s, i) => (
          <Line
            key={i}
            dataKey={`s${i}`}
            name={s.name}
            stroke={COLORS[i]}
            strokeWidth={2}
            dot={spec.labels.length <= 15 ? { r: 4, fill: COLORS[i], stroke: "#fff", strokeWidth: 2 } : false}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    );
  } else if (type === "area") {
    chart = (
      <AreaChart data={plotted} margin={margin}>
        <CartesianGrid stroke={grid} vertical={false} />
        {xAxis}
        {yAxis}
        {tip}
        {legend}
        {spec.series.map((s, i) => (
          <Area key={i} dataKey={`s${i}`} name={s.name} stroke={COLORS[i]} strokeWidth={2} fill={COLORS[i]} fillOpacity={0.1} isAnimationActive={false} />
        ))}
      </AreaChart>
    );
  } else if (type === "scatter") {
    chart = (
      <ScatterChart margin={margin}>
        <CartesianGrid stroke={grid} />
        <XAxis type="number" dataKey="x" name={xLabel ?? "x"} domain={["auto", "auto"]} tick={tick} tickLine={false} axisLine={axisLine} label={axisLabel(xLabel, "x")} />
        <YAxis type="number" dataKey="y" name={yLabel ?? "y"} domain={["auto", "auto"]} tick={tick} tickLine={false} axisLine={false} label={axisLabel(yLabel, "y")} />
        <Tooltip contentStyle={tooltip} itemStyle={{ color: "#1c1f23" }} cursor={{ stroke: "#d3d2ce" }} />
        {legend}
        {spec.points.map((s, i) => (
          <Scatter key={i} name={s.name} data={s.points.map(([x, y]) => ({ x, y }))} fill={COLORS[i]} isAnimationActive={false} />
        ))}
      </ScatterChart>
    );
  } else if (type === "radar") {
    height = 320;
    chart = (
      <RadarChart data={data} outerRadius="82%">
        <PolarGrid stroke="#e7e6e3" />
        <PolarAngleAxis dataKey="label" tick={tick} />
        <PolarRadiusAxis tick={false} axisLine={false} />
        <Tooltip contentStyle={tooltip} itemStyle={{ color: "#1c1f23" }} formatter={format} />
        {legend}
        {spec.series.map((s, i) => (
          <Radar key={i} dataKey={`s${i}`} name={s.name} stroke={COLORS[i]} strokeWidth={2} fill={COLORS[i]} fillOpacity={0.1} isAnimationActive={false} />
        ))}
      </RadarChart>
    );
  } else {
    height = 260;
    const parts = slices(spec);
    const share = new Map(parts.map((p) => [p.name, p.share]));
    chart = (
      <PieChart>
        <Pie data={parts} dataKey="value" nameKey="name" innerRadius={type === "donut" ? "58%" : 0} outerRadius="92%" startAngle={90} endAngle={-270} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
          {parts.map((p, i) => (
            <Cell key={p.name} fill={i < MAX_SERIES && p.name !== "Other" ? COLORS[i] : OTHER} />
          ))}
        </Pie>
        <Tooltip contentStyle={tooltip} itemStyle={{ color: "#1c1f23" }} formatter={format} />
        <Legend
          layout="vertical"
          align="right"
          verticalAlign="middle"
          wrapperStyle={{ fontSize: 13, maxWidth: "45%", lineHeight: "24px" }}
          itemSorter={null}
          formatter={(name: string) => <span style={{ color: "#1c1f23" }}>{name} <span style={{ color: INK }}>{share.get(name)}%</span></span>}
        />
      </PieChart>
    );
  }

  return (
    <figure className="figure">
      {spec.title ? <figcaption>{spec.title}</figcaption> : null}
      <div role="img" aria-label={`${spec.title || "Chart"}. The values are in the table below.`}>
        <ResponsiveContainer width="100%" height={height}>
          {chart}
        </ResponsiveContainer>
      </div>
      {spec.note ? <p className="figure-note">{spec.note}</p> : null}
      <details>
        <summary>Show data</summary>
        <DataTable spec={spec} format={format} round={round} />
      </details>
    </figure>
  );
}

function DataTable({ spec, format, round }: { spec: ChartSpec; format: (v: unknown) => string; round: boolean }) {
  if (spec.type === "scatter") {
    return (
      <table>
        <thead><tr><th>Group</th><th>{spec.xLabel ?? "x"}</th><th>{spec.yLabel ?? "y"}</th></tr></thead>
        <tbody>
          {spec.points.flatMap((s) => s.points.map(([x, y], i) => <tr key={`${s.name}-${i}`}><td>{s.name}</td><td>{x}</td><td>{y}</td></tr>))}
        </tbody>
      </table>
    );
  }
  return (
    <table>
      <thead>
        <tr>
          <th>{round ? "Part" : spec.xLabel ?? "Item"}</th>
          {spec.series.map((s, i) => <th key={i}>{s.name}</th>)}
        </tr>
      </thead>
      <tbody>
        {spec.labels.map((l, i) => (
          <tr key={i}>
            <td>{l}</td>
            {spec.series.map((s, k) => <td key={k}>{format(s.values[i])}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
