"use client";
import { isValidElement, memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { parseChart } from "@/lib/chart-spec";
import { BrokenFigure, MermaidDiagram } from "./mermaid-diagram";
import { StudyChart } from "./study-chart";

const components: Components = {
  // ```mermaid and ```chart blocks become figures; other code blocks stay as they are.
  pre({ node: _node, children, ...props }) {
    if (isValidElement<{ className?: string; children?: unknown }>(children)) {
      const language = /language-(\w+)/.exec(children.props.className ?? "")?.[1];
      const code = String(children.props.children ?? "").trim();
      if (language === "mermaid") return <MermaidDiagram code={code} />;
      if (language === "chart") {
        const spec = parseChart(code);
        return spec ? <StudyChart spec={spec} /> : <BrokenFigure what="chart" code={code} />;
      }
    }
    return <pre {...props}>{children}</pre>;
  },
};

/** Study notes: GitHub markdown plus diagrams and charts. */
export const Markdown = memo(function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {children}
    </ReactMarkdown>
  );
});
