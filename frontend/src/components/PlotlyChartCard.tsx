"use client";

import { useEffect, useRef } from "react";
import type { ChartItem } from "@/lib/types";

interface PlotlyLike {
  newPlot: (
    root: HTMLElement,
    data: unknown[],
    layout?: Record<string, unknown>,
    config?: Record<string, unknown>
  ) => Promise<unknown>;
  purge: (root: HTMLElement) => void;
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
      const layout = {
        ...chart.figure.layout,
        autosize: true,
        height: 320,
      };
      void resolved.newPlot(el, chart.figure.data, layout, {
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
    <article className="overflow-hidden rounded-2xl border border-[#E4E2DA] bg-white shadow-[0_4px_20px_rgba(24,24,27,0.04)] transition hover:shadow-[0_10px_28px_rgba(24,24,27,0.08)]">
      <div className="flex items-center justify-between border-b border-[#F0EEE8] px-5 py-3">
        <h4 className="text-sm font-semibold text-[#18181B]">{chart.title}</h4>
        <span className="rounded-full bg-[#F4F3EF] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#52525B]">
          {chart.chart_type}
        </span>
      </div>
      <div className="p-2">
        <div ref={containerRef} className="min-h-[320px] w-full" />
      </div>
      <div className="border-t border-[#F0EEE8] bg-[#FAF9F7] px-5 py-3 text-xs text-[#52525B]">
        {chart.caption}
      </div>
    </article>
  );
}
