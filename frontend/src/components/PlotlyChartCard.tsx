"use client";

import { useEffect, useRef } from "react";
import type { ChartItem } from "@/lib/types";

interface PlotlyLike {
  newPlot: (
    root: HTMLElement,
    data: unknown[],
    layout?: Record<string, unknown>,
    config?: Record<string, unknown>,
  ) => Promise<unknown>;
  purge: (root: HTMLElement) => void;
}

// Recolor only presentation fields. Preserve category names, values and scales.
const swatches: Record<string, string> = {
  "#0F5132": "#ff996f",
  "#0F766E": "#99e0c5",
  "#1D4ED8": "#aacaff",
  "#D95D39": "#ff8667",
  "#C27803": "#ffd18c",
  "#7C3AED": "#dca0ec",
  "#BE185D": "#f69bad",
  "#0369A1": "#c8dd87",
};
function darkTrace(trace: Record<string, unknown>) {
  const result = { ...trace };
  for (const key of ["marker", "line"]) {
    const field = trace[key] as Record<string, unknown> | undefined;
    if (!field) continue;
    const color = field.color;
    if (typeof color === "string" && swatches[color.toUpperCase()]) {
      result[key] = { ...field, color: swatches[color.toUpperCase()] };
    }
  }
  return result;
}

export function PlotlyChartCard({ chart }: { chart: ChartItem }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const el = containerRef.current;
    if (!el) return;

    let plotlyInstance: PlotlyLike | null = null;

    import("plotly.js-dist-min").then((mod) => {
      if (!active || !el) return;
      const resolved = ((mod as unknown as { default?: PlotlyLike }).default ??
        (mod as unknown as PlotlyLike)) as PlotlyLike;
      plotlyInstance = resolved;
      const source = chart.figure.layout;
      const axis = (key: string) => ({
        ...(source[key] as Record<string, unknown>),
        gridcolor: "#503841",
        zerolinecolor: "#825864",
        linecolor: "#425158",
        color: "#e4d1ca",
        automargin: true,
      });
      const layout = {
        ...source,
        title: undefined,
        margin: { ...(source.margin as Record<string, unknown>), t: 28 },
        font: {
          family: "Inter,system-ui,sans-serif",
          size: 11,
          color: "#e2ecef",
        },
        paper_bgcolor: "#291e26",
        plot_bgcolor: "#21171e",
        xaxis: axis("xaxis"),
        yaxis: axis("yaxis"),
        modebar: {
          bgcolor: "#291e26",
          color: "#ff996f",
          activecolor: "#ffd18c",
        },
        autosize: true,
        height: 320,
      };
      void resolved.newPlot(el, chart.figure.data.map(darkTrace), layout, {
        responsive: true,
        displaylogo: false,
        modeBarButtonsToRemove: ["lasso2d", "select2d"],
      });
    });

    return () => {
      active = false;
      if (plotlyInstance && el) {
        plotlyInstance.purge(el);
      }
    };
  }, [chart]);

  return (
    <article className="overflow-hidden rounded-2xl border border-desk-line bg-desk-panel shadow-[0_4px_20px_rgba(24,24,27,0.04)] transition hover:shadow-[0_10px_28px_rgba(24,24,27,0.08)]">
      <div className="flex items-center justify-between border-b border-desk-line px-5 py-3">
        <h4 className="text-sm font-semibold text-desk-ink">{chart.title}</h4>
        <span className="rounded-full bg-desk-inset px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-desk-body">
          {chart.chart_type}
        </span>
      </div>
      <div className="p-2">
        <div ref={containerRef} className="min-h-[320px] w-full" />
      </div>
      <div className="border-t border-desk-line bg-desk-inset px-5 py-3 text-xs text-desk-body">
        {chart.caption}
      </div>
    </article>
  );
}
