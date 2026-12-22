"use client";
import { useEffect, useId, useState } from "react";

type Mermaid = (typeof import("mermaid"))["default"];
let loading: Promise<Mermaid> | null = null;

/** Mermaid is large, so it is only downloaded when a page actually has a diagram. */
function load(): Promise<Mermaid> {
  loading ??= import("mermaid").then(({ default: mermaid }) => {
    const line = "#8a8f97";
    const fill = "#edf4f3";
    const text = "#1c1f23";
    mermaid.initialize({
      startOnLoad: false,
      suppressErrorRendering: true,
      securityLevel: "strict", // the source is AI-written: no scripts, no click handlers, sanitised labels
      theme: "base",
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      themeVariables: {
        fontSize: "14px",
        background: "#ffffff",
        primaryColor: fill,
        primaryBorderColor: "#1f6f6a",
        primaryTextColor: text,
        secondaryColor: "#f4f4f2",
        secondaryBorderColor: "#d3d2ce",
        secondaryTextColor: text,
        tertiaryColor: "#fafaf9",
        tertiaryBorderColor: "#d3d2ce",
        tertiaryTextColor: text,
        lineColor: line,
        textColor: text,
        edgeLabelBackground: "#ffffff",
        clusterBkg: "#fafaf9",
        clusterBorder: "#d3d2ce",
        noteBkgColor: "#fbf6ea",
        noteBorderColor: "#e0cfa5",
        noteTextColor: text,
        actorBkg: fill,
        actorBorder: "#1f6f6a",
        actorLineColor: "#d3d2ce",
        signalColor: "#64686e",
        signalTextColor: text,
        // Mindmap branches: pale tints of the chart colours.
        ...Object.fromEntries(
          ["#d9ebe9", "#f5e8cf", "#e0e4f4", "#f2dcd9", "#eadff0"].flatMap((c, i) =>
            [i, i + 5].flatMap((n) => [[`cScale${n}`, c], [`cScaleLabel${n}`, text], [`cScaleInv${n}`, "#8a8f97"]]),
          ),
        ),
      },
      gantt: { useWidth: 620, fontSize: 13, sectionFontSize: 13, barHeight: 24, barGap: 6, topPadding: 48, leftPadding: 70, gridLineStartPadding: 40 },
      flowchart: { curve: "basis", padding: 14, nodeSpacing: 36, rankSpacing: 44 },
    });
    return mermaid;
  }).catch((err) => {
    loading = null; // e.g. offline: let the next diagram try again
    throw err;
  });
  return loading;
}

/** The usual AI slip in flowcharts is an unquoted label with brackets or symbols in it, e.g. A[wait (P)]. */
export function quoteLabels(code: string): string {
  if (!/^\s*(flowchart|graph)\b/.test(code)) return code;
  return code
    .replace(/(\w)\[(?![\[("\/\\])([^\n]*?)\](?=\s*(?:$|;|:::|&|-|=|<|~))/gm, (_, id, label) => `${id}["${label.replace(/"/g, "'")}"]`)
    .replace(/(\w)\{(?!["{])([^\n{}]*?)\}/g, (_, id, label) => `${id}{"${label.replace(/"/g, "'")}"}`)
    .replace(/\|(?!")([^|\n]+)\|/g, (_, label) => `|"${label.trim().replace(/"/g, "'")}"|`);
}

/**
 * With "dateFormat X" Mermaid reads a task's start in milliseconds but its end in seconds, so every bar would begin at 0.
 * Writing both in milliseconds ("dateFormat x") draws "P2 :4, 7" from 4 to 7 as intended.
 */
export function fixGanttUnits(code: string): string {
  if (!/^\s*gantt\b/.test(code) || !/^\s*dateFormat\s+X\s*$/m.test(code)) return code;
  return code
    .replace(/^(\s*dateFormat\s+)X\s*$/m, "$1x")
    .replace(/(:(?:[^:\n]*,)?\s*)(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*$/gm, (_, before, start, end) => `${before}${Math.round(start * 1000)}, ${Math.round(end * 1000)}`);
}

/** Wide diagrams may shrink to 70% on small screens; past that they scroll sideways instead of becoming unreadable. */
const keepReadable = (svg: string) => svg.replace(/max-width:\s*([\d.]+)px/, (all, w) => `${all}; min-width: ${Math.round(w * 0.7)}px`);

async function draw(id: string, source: string): Promise<string> {
  const mermaid = await load();
  const code = fixGanttUnits(source);
  const render = async (text: string) => keepReadable((await mermaid.render(id, text)).svg);
  try {
    return await render(code);
  } catch (err) {
    const fixed = quoteLabels(code);
    if (fixed === code) throw err;
    return render(fixed);
  }
}

export function MermaidDiagram({ code }: { code: string }) {
  const id = `mermaid-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setSvg(null);
    setFailed(false);
    draw(id, code).then(
      (s) => current && setSvg(s),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [id, code]);

  if (failed) return <BrokenFigure what="diagram" code={code} />;
  return (
    <figure className="figure diagram">
      {svg ? <div className="diagram-scroll" tabIndex={0} dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="figure-loading">Drawing diagram…</div>}
    </figure>
  );
}

/** Shown instead of a figure whose source is invalid; the rest of the page is unaffected. */
export function BrokenFigure({ what, code }: { what: string; code: string }) {
  return (
    <figure className="figure">
      <details>
        <summary>This {what} couldn&apos;t be drawn. Show its source</summary>
        <pre><code>{code}</code></pre>
      </details>
    </figure>
  );
}
