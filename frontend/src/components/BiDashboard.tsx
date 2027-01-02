"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import CountUp from "@/components/CountUp";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  Download,
  Filter,
  Loader2,
  Maximize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import {
  buildCustomDashboardChart,
  getCleanCsvExportUrl,
  getDashboardMeta,
  queryDashboard,
} from "@/lib/api";
import type { ChartItem, DashboardMeta, DashboardSnapshot } from "@/lib/types";
import { Navbar } from "./Navbar";
import { PlotlyChartCard } from "./PlotlyChartCard";
import { ScrollProgressBar } from "./ScrollProgressBar";
import { WorkspaceSidebar } from "./WorkspaceSidebar";

const CATEGORY_TABS = [
  { id: "all", label: "All Visuals" },
  { id: "distribution", label: "Distributions" },
  { id: "correlation", label: "Correlations" },
  { id: "relationship", label: "Relationships" },
  { id: "categorical", label: "Categories" },
  { id: "group_comparison", label: "Groups" },
  { id: "association", label: "Associations" },
  { id: "custom", label: "Custom" },
];

export function BiDashboard({ runId }: { runId: string }) {
  const [meta, setMeta] = useState<DashboardMeta | null>(null);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [customCharts, setCustomCharts] = useState<ChartItem[]>([]);
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [querying, setQuerying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedChart, setExpandedChart] = useState<ChartItem | null>(null);

  // On-the-fly custom visual builder state
  const [showBuilder, setShowBuilder] = useState(false);
  const [chartType, setChartType] = useState("bar");
  const [xCol, setXCol] = useState("");
  const [yCol, setYCol] = useState("");
  const [groupCol, setGroupCol] = useState("");
  const [buildingCustom, setBuildingCustom] = useState(false);

  const runQuery = useCallback(
    async (nextFilters: Record<string, string[]>) => {
      setQuerying(true);
      setError(null);
      try {
        const res = await queryDashboard(runId, nextFilters, 20);
        setSnapshot(res);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to query dashboard.",
        );
      } finally {
        setQuerying(false);
      }
    },
    [runId],
  );

  useEffect(() => {
    let active = true;
    Promise.all([getDashboardMeta(runId), queryDashboard(runId, {}, 20)])
      .then(([metaRes, snapRes]) => {
        if (!active) return;
        setMeta(metaRes);
        setSnapshot(snapRes);
        if (metaRes.all_columns.length > 0) setXCol(metaRes.all_columns[0]);
        if (metaRes.numeric_columns.length > 0)
          setYCol(metaRes.numeric_columns[0]);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Could not load dashboard.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [runId]);

  const activeFilterCount = useMemo(
    () => Object.values(filters).reduce((acc, arr) => acc + arr.length, 0),
    [filters],
  );

  const toggleFilterValue = (column: string, value: string) => {
    const current = filters[column] || [];
    const exists = current.includes(value);
    const updatedCol = exists
      ? current.filter((v) => v !== value)
      : [...current, value];
    const nextFilters = { ...filters };
    if (updatedCol.length === 0) delete nextFilters[column];
    else nextFilters[column] = updatedCol;
    setFilters(nextFilters);
    void runQuery(nextFilters);
  };

  const resetFilters = () => {
    setFilters({});
    void runQuery({});
  };

  const handleAddCustomChart = async () => {
    if (!xCol) return;
    setBuildingCustom(true);
    setError(null);
    try {
      const created = await buildCustomDashboardChart(runId, {
        chart_type: chartType,
        x_col: xCol,
        y_col: yCol || undefined,
        group_col: groupCol || undefined,
        filters,
      });
      setCustomCharts((prev) => [created, ...prev]);
      setActiveCategory("all");
      setShowBuilder(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not build custom chart.",
      );
    } finally {
      setBuildingCustom(false);
    }
  };

  const allCharts = useMemo(
    () => [...customCharts, ...(snapshot?.charts || [])],
    [customCharts, snapshot],
  );

  const visibleCharts = useMemo(() => {
    if (activeCategory === "all") return allCharts;
    return allCharts.filter((c) => (c.category || "other") === activeCategory);
  }, [allCharts, activeCategory]);

  return (
    <div className="studio-shell studio-data flex min-h-screen">
      <ScrollProgressBar />
      <WorkspaceSidebar activeRunId={runId} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="lg:hidden">
          <Navbar />
        </div>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-7 sm:px-8">
          {/* Top BI Header Bar */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-desk-line bg-desk-panel px-5 py-4 shadow-[0_4px_20px_rgba(24,24,27,0.04)]">
            <div>
              <Link
                href={`/runs/${encodeURIComponent(runId)}`}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-desk-body transition hover:text-desk-accent"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to run workspace
              </Link>
              <div className="mt-1 flex flex-wrap items-center gap-2.5">
                <h1 className="font-semibold tracking-tight text-3xl tracking-tight text-desk-ink">
                  {meta?.dataset_name || "Visual Explorer"}
                </h1>
                <span className="rounded-full bg-desk-tint px-2.5 py-0.5 font-mono text-[10px] font-semibold text-desk-accent">
                  Visual Explorer
                </span>
                {snapshot?.sampled_for_speed && (
                  <span className="rounded-full bg-desk-warning px-2.5 py-0.5 font-mono text-[10px] font-medium text-desk-amber">
                    25k sample for speed
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowBuilder((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-desk-action px-3.5 py-2 text-xs font-medium text-desk-on-action shadow-sm transition hover:bg-desk-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Chart
              </button>
              <a
                href={getCleanCsvExportUrl(runId)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-desk-line bg-desk-success px-3.5 py-2 text-xs font-medium text-desk-green transition hover:bg-desk-success"
              >
                <Download className="h-3.5 w-3.5" />
                Export Clean CSV
              </a>
              <button
                type="button"
                onClick={() => void runQuery(filters)}
                disabled={querying}
                className="inline-flex items-center gap-1.5 rounded-lg border border-desk-line bg-desk-panel px-3 py-2 text-xs font-medium text-desk-ink transition hover:bg-desk-inset"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${querying ? "animate-spin text-desk-accent" : ""}`}
                />
                Refresh
              </button>
            </div>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-desk-line bg-desk-warning px-4 py-3 text-sm text-desk-amber">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Custom Chart Builder Drawer */}
          <AnimatePresence>
            {showBuilder && meta && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mb-6 overflow-hidden"
              >
                <div className="rounded-2xl border border-desk-line bg-desk-tint/60 p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-desk-accent">
                      <Sparkles className="h-4 w-4" />
                      <span>
                        Visualizations Builder — plot any columns on the fly
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBuilder(false)}
                      className="rounded-md p-1 text-desk-body hover:bg-desk-panel"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <label className="text-xs">
                      <span className="mb-1 block font-mono text-[10px] uppercase text-desk-body">
                        Chart Type
                      </span>
                      <select
                        value={chartType}
                        onChange={(e) => setChartType(e.target.value)}
                        className="w-full rounded-lg border border-desk-line bg-desk-panel px-3 py-2 text-xs text-desk-ink"
                      >
                        <option value="bar">Bar Chart</option>
                        <option value="histogram">Histogram</option>
                        <option value="scatter">Scatter Plot</option>
                        <option value="box">Box Plot</option>
                        <option value="pie">Donut / Pie</option>
                      </select>
                    </label>

                    <label className="text-xs">
                      <span className="mb-1 block font-mono text-[10px] uppercase text-desk-body">
                        X Axis / Category
                      </span>
                      <select
                        value={xCol}
                        onChange={(e) => setXCol(e.target.value)}
                        className="w-full rounded-lg border border-desk-line bg-desk-panel px-3 py-2 text-xs text-desk-ink"
                      >
                        {meta.all_columns.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs">
                      <span className="mb-1 block font-mono text-[10px] uppercase text-desk-body">
                        Y Axis (Optional)
                      </span>
                      <select
                        value={yCol}
                        onChange={(e) => setYCol(e.target.value)}
                        className="w-full rounded-lg border border-desk-line bg-desk-panel px-3 py-2 text-xs text-desk-ink"
                      >
                        <option value="">None (Count)</option>
                        {meta.numeric_columns.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs">
                      <span className="mb-1 block font-mono text-[10px] uppercase text-desk-body">
                        Color / Group
                      </span>
                      <select
                        value={groupCol}
                        onChange={(e) => setGroupCol(e.target.value)}
                        className="w-full rounded-lg border border-desk-line bg-desk-panel px-3 py-2 text-xs text-desk-ink"
                      >
                        <option value="">None</option>
                        {meta.slicers.map((s) => (
                          <option key={s.column} value={s.column}>
                            {s.column}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={buildingCustom}
                        onClick={() => void handleAddCustomChart()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-desk-action px-4 py-2 text-xs font-medium text-desk-on-action shadow-sm transition hover:bg-desk-hover disabled:opacity-60"
                      >
                        {buildingCustom ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        Add Visual
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {loading && !snapshot ? (
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="skeleton-shimmer h-96 rounded-2xl lg:col-span-3" />
              <div className="grid gap-4 lg:col-span-9 sm:grid-cols-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="skeleton-shimmer h-72 rounded-2xl" />
                ))}
              </div>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left Slicer Rail */}
              <aside className="lg:col-span-3">
                <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl border border-desk-line bg-desk-panel p-4 shadow-[0_4px_18px_rgba(24,24,27,0.03)]">
                  <div className="mb-4 flex items-center justify-between border-b border-desk-line pb-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-desk-ink">
                      <Filter className="h-3.5 w-3.5 text-desk-accent" />
                      <span>Filters</span>
                      {activeFilterCount > 0 && (
                        <span className="rounded-full bg-desk-action px-2 py-0.5 font-mono text-[10px] text-desk-on-action">
                          {activeFilterCount}
                        </span>
                      )}
                    </div>
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-desk-accent hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    )}
                  </div>

                  {!meta?.slicers.length ? (
                    <p className="text-xs text-desk-muted">
                      No low-cardinality categorical slicers available.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {meta.slicers.map((slicer) => {
                        const selected = filters[slicer.column] || [];
                        return (
                          <div key={slicer.column}>
                            <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-desk-body">
                              {slicer.column}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {slicer.options.slice(0, 10).map((opt) => {
                                const isSelected = selected.includes(opt.value);
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() =>
                                      toggleFilterValue(
                                        slicer.column,
                                        opt.value,
                                      )
                                    }
                                    className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                                      isSelected
                                        ? "border-desk-action bg-desk-action text-desk-on-action"
                                        : "border-desk-line bg-desk-inset text-desk-body hover:border-desk-line hover:text-desk-ink"
                                    }`}
                                  >
                                    <span>{opt.value}</span>
                                    <span
                                      className={`ml-1 font-mono text-[9px] ${isSelected ? "opacity-80" : "text-desk-muted"}`}
                                    >
                                      {opt.count}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </aside>

              {/* Main Canvas */}
              <div className="lg:col-span-9">
                {/* Live KPI Ribbon */}
                {snapshot && (
                  <div className="metric-row mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-desk-line bg-desk-tint/55 px-4 py-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-desk-accent">
                        Filtered Rows
                      </p>
                      <p className="mt-1 font-semibold tracking-tight text-3xl text-desk-ink">
                        <CountUp
                          to={snapshot.filtered_rows}
                          duration={0.55}
                          separator=","
                        />
                      </p>
                      <p className="font-mono text-[10px] text-desk-accent">
                        {snapshot.pct_of_total}% of{" "}
                        {snapshot.total_rows.toLocaleString()}
                      </p>
                    </div>

                    <div className="rounded-xl border border-desk-line bg-desk-tint/55 px-4 py-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-desk-accent">
                        Visuals
                      </p>
                      <p className="mt-1 font-semibold tracking-tight text-3xl text-desk-ink">
                        <CountUp
                          to={allCharts.length}
                          duration={0.55}
                          separator=","
                        />
                      </p>
                      <p className="font-mono text-[10px] text-desk-accent">
                        {customCharts.length} custom built
                      </p>
                    </div>

                    <div className="rounded-xl border border-desk-line bg-desk-tint/55 px-4 py-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-desk-accent">
                        Sig. Tests
                      </p>
                      <p className="mt-1 font-semibold tracking-tight text-3xl text-desk-ink">
                        <CountUp
                          to={snapshot.significant_tests}
                          duration={0.55}
                          separator=","
                        />
                      </p>
                      <p className="font-mono text-[10px] text-desk-amber">
                        p &lt; 0.05
                      </p>
                    </div>

                    <div className="rounded-xl border border-desk-line bg-desk-tint/55 px-4 py-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-desk-blue">
                        Correlations
                      </p>
                      <p className="mt-1 font-semibold tracking-tight text-3xl text-desk-ink">
                        <CountUp
                          to={snapshot.strong_correlations}
                          duration={0.55}
                          separator=","
                        />
                      </p>
                      <p className="font-mono text-[10px] text-desk-accent">
                        |r| ≥ 0.35
                      </p>
                    </div>
                  </div>
                )}

                {/* Category Filter Strip */}
                <div className="mb-5 flex flex-wrap items-center gap-1.5 rounded-xl border border-desk-line bg-desk-panel p-1.5">
                  {CATEGORY_TABS.map((tab) => {
                    const isActive = activeCategory === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveCategory(tab.id)}
                        aria-pressed={isActive}
                        className="studio-choice"
                      >
                        {isActive && (
                          <motion.span
                            layoutId="chart-category"
                            className="choice-fill"
                            transition={{
                              type: "spring",
                              stiffness: 380,
                              damping: 32,
                            }}
                          />
                        )}
                        <span className="relative">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Charts Bento Grid */}
                {visibleCharts.length === 0 ? (
                  <div className="rounded-2xl border border-desk-line bg-desk-panel px-6 py-16 text-center text-sm text-desk-body">
                    No charts in this category for the current filters. Try
                    resetting filters or clicking{" "}
                    <strong className="text-desk-accent">Create Chart</strong>.
                  </div>
                ) : (
                  <div
                    className={`grid gap-5 transition-opacity xl:grid-cols-2 ${
                      querying ? "opacity-60" : "opacity-100"
                    }`}
                  >
                    {visibleCharts.map((chart) => (
                      <motion.div
                        layout="position"
                        transition={{
                          type: "spring",
                          stiffness: 330,
                          damping: 34,
                        }}
                        key={chart.id}
                        className="group relative min-w-0"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedChart(chart)}
                          title="Expand chart"
                          className="absolute right-16 top-2.5 z-10 rounded-md border border-desk-line bg-desk-panel p-1.5 text-desk-body opacity-80 shadow-sm transition hover:text-desk-accent group-hover:opacity-100"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                        <PlotlyChartCard chart={chart} />
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Fullscreen Chart Modal */}
      <AnimatePresence>
        {expandedChart && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setExpandedChart(null)}
            className="fixed inset-0 z-50 grid place-items-center bg-desk-canvas/50 p-6 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-5xl rounded-2xl bg-desk-panel p-4 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setExpandedChart(null)}
                className="absolute right-4 top-4 z-10 rounded-full border border-desk-line bg-desk-panel p-2 text-desk-body hover:text-desk-ink"
              >
                <X className="h-4 w-4" />
              </button>
              <PlotlyChartCard chart={expandedChart} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
