"use client";

import { useCallback, useEffect, useState } from "react";
import CountUp from "@/components/CountUp";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Download,
  FileText,
  FlaskConical,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Table2,
} from "lucide-react";
import {
  approveCleaning,
  getEdaArtifact,
  getInsightsArtifact,
  getProfileArtifact,
  getReportDownloadUrl,
  getRun,
  getStatsTestsArtifact,
} from "@/lib/api";
import type {
  CleaningOperation,
  EdaArtifact,
  FinalInsights,
  GroundingCheck,
  ProfileArtifact,
  RunState,
  StatsTestsArtifact,
} from "@/lib/types";
import { AutoMlPanel } from "./AutoMlPanel";
import { CleaningGateCard } from "./CleaningGateCard";
import { Navbar } from "./Navbar";
import { ScrollProgressBar } from "./ScrollProgressBar";
import { WorkspaceSidebar } from "./WorkspaceSidebar";
import { AuditTrace } from "./AuditTrace";

const sections = [
  "overview",
  "preview",
  "cleaning",
  "eda",
  "insights",
  "automl",
  "audit",
] as const;
type TabId = (typeof sections)[number];

export function RunWorkspace({ runId }: { runId: string }) {
  const [run, setRun] = useState<RunState | null>(null);
  const [profile, setProfile] = useState<ProfileArtifact | null>(null);
  const [eda, setEda] = useState<EdaArtifact | null>(null);
  const [statsTests, setStatsTests] = useState<StatsTestsArtifact | null>(null);
  const [insights, setInsights] = useState<FinalInsights | null>(null);
  const [grounding, setGrounding] = useState<GroundingCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [defaultTab, setDefaultTab] = useState<TabId>("overview");
  const requestedTab = useSearchParams().get("tab");
  const activeTab =
    sections.find((section) => section === requestedTab) ?? defaultTab;
  // AutoML records reviews independently of the analytics workspace.
  useEffect(() => {
    if (activeTab !== "audit" || loading) return;
    let active = true;
    getRun(runId)
      .then((latest) => {
        if (active) setRun(latest);
      })
      .catch(() => {
        if (active) setError("Could not refresh the agent review history.");
      });
    return () => {
      active = false;
    };
  }, [activeTab, loading, runId]);

  const selectTab = (tab: TabId) => {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState(null, "", url);
  };

  const hydrateAnalyticsArtifacts = useCallback(async (runData: RunState) => {
    const paths = runData.artifact_paths || {};
    const tasks: Promise<void>[] = [];
    if (paths.eda) {
      tasks.push(
        getEdaArtifact(runData.run_id)
          .then((d) => setEda(d))
          .catch(() => {}),
      );
    }
    if (paths.stats_tests) {
      tasks.push(
        getStatsTestsArtifact(runData.run_id)
          .then((d) => setStatsTests(d))
          .catch(() => {}),
      );
    }
    if (paths.insights) {
      tasks.push(
        getInsightsArtifact(runData.run_id)
          .then((d) => {
            setInsights(d.insights);
            setGrounding(d.grounding_check);
          })
          .catch(() => {}),
      );
    }
    await Promise.all(tasks);
  }, []);

  const loadData = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [runData, profileData] = await Promise.all([
          getRun(runId),
          getProfileArtifact(runId),
        ]);
        setRun(runData);
        setProfile(profileData);
        await hydrateAnalyticsArtifacts(runData);
        if (
          !isManualRefresh &&
          runData.stage === "awaiting_cleaning_approval"
        ) {
          setDefaultTab("cleaning");
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load run details.",
        );
      } finally {
        setLoading(false);
        setTimeout(() => setRefreshing(false), 450);
      }
    },
    [runId, hydrateAnalyticsArtifacts],
  );

  useEffect(() => {
    let active = true;
    Promise.all([getRun(runId), getProfileArtifact(runId)])
      .then(async ([runData, profileData]) => {
        if (!active) return;
        setRun(runData);
        setProfile(profileData);
        await hydrateAnalyticsArtifacts(runData);
        if (!active) return;
        if (runData.stage === "awaiting_cleaning_approval") {
          setDefaultTab("cleaning");
        } else if (runData.stage === "report_ready") {
          setDefaultTab("insights");
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load run details.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [runId, hydrateAnalyticsArtifacts]);

  const handleApprove = async (ops: CleaningOperation[]) => {
    setError(null);
    try {
      const updated = await approveCleaning(runId, ops);
      setRun(updated);
      await hydrateAnalyticsArtifacts(updated);
      selectTab(
        updated.stage === "report_ready"
          ? "insights"
          : updated.stage === "awaiting_cleaning_approval"
            ? "cleaning"
            : "audit",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to apply cleaning plan.",
      );
    }
  };

  return (
    <div className="studio-shell studio-data flex min-h-screen">
      <ScrollProgressBar />
      <WorkspaceSidebar
        activeRunId={runId}
        activeSection={activeTab}
        cleaningPending={run?.stage === "awaiting_cleaning_approval"}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="lg:hidden">
          <Navbar />
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-10">
          {/* Top breadcrumb + Refresh */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <Link
              href="/workspace"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-desk-body transition hover:text-desk-accent"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to workspace
            </Link>

            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={loading || refreshing}
              className="inline-flex items-center gap-2 rounded-lg border border-desk-line bg-desk-panel px-3.5 py-1.5 text-xs font-medium text-desk-ink shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:border-desk-line active:scale-[0.98] disabled:opacity-60"
            >
              <motion.span
                animate={{ rotate: refreshing ? 360 : 0 }}
                transition={{ duration: 0.6, ease: "easeInOut" }}
                className="inline-flex text-desk-accent"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </motion.span>
              {refreshing ? "Refreshing…" : "Refresh state"}
            </button>
          </div>

          {/* Loading Shimmer */}
          {loading && !run && (
            <div className="space-y-6">
              <div className="skeleton-shimmer h-28 rounded-2xl border border-desk-line" />
              <div className="grid gap-4 sm:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="skeleton-shimmer h-24 rounded-xl border border-desk-line"
                  />
                ))}
              </div>
              <div className="skeleton-shimmer h-72 rounded-2xl border border-desk-line" />
            </div>
          )}

          {/* Error state */}
          {error && (
            <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-desk-line bg-desk-warning px-4 py-3 text-sm text-desk-amber">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Loaded Workspace */}
          {run && profile && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
            >
              {/* Run Header */}
              <div className="rounded-2xl border border-desk-line bg-desk-panel p-6 shadow-[0_2px_12px_rgba(24,24,27,0.03)]">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Database className="h-4 w-4 text-desk-accent" />
                      <h1 className="font-semibold tracking-tight text-3xl tracking-tight text-desk-ink">
                        {run.dataset_name}
                      </h1>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                          run.stage === "report_ready"
                            ? "bg-desk-tint text-desk-accent"
                            : run.stage === "cleaned"
                              ? "bg-desk-success text-desk-green"
                              : "bg-desk-warning text-desk-amber"
                        }`}
                      >
                        {run.stage === "report_ready"
                          ? "Report ready"
                          : run.stage === "cleaned"
                            ? "Cleaned · ready for EDA"
                            : run.stage === "review_required"
                              ? "Review required"
                              : "Awaiting cleaning approval"}
                      </span>
                    </div>
                    <p className="mt-1.5 font-mono text-[11px] text-desk-muted">
                      run_id: {run.run_id}
                      {run.ingestion_meta?.format
                        ? ` · ${run.ingestion_meta.format.toUpperCase()}`
                        : ""}
                      {run.ingestion_meta?.delimiter
                        ? ` · delim '${run.ingestion_meta.delimiter === "\t" ? "\\t" : run.ingestion_meta.delimiter}'`
                        : ""}
                      {run.ingestion_meta?.encoding
                        ? ` · ${run.ingestion_meta.encoding}`
                        : ""}
                    </p>
                  </div>
                </div>
              </div>

              {run.stage === "review_required" && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl bg-desk-warning p-4 text-desk-amber"
                >
                  Analysis stopped for review. {run.hitl_pending?.message}{" "}
                  <Link className="underline" href="/workspace#upload">
                    Start a new analysis
                  </Link>
                </p>
              )}
              {run.execution_plan && (
                <details className="mt-4 rounded-xl border border-desk-line bg-desk-panel p-4 text-sm text-desk-body">
                  <summary className="cursor-pointer text-desk-accent">
                    Execution plan &middot; {run.execution_plan.objective}{" "}
                    &middot; {run.completed?.length ?? 0}/
                    {run.execution_plan.tasks.length} tasks validated
                  </summary>
                  <p className="my-3">
                    {run.execution_plan.basis} Up to{" "}
                    {run.execution_plan.retry_limit} retry per task and{" "}
                    {run.execution_plan.revision_budget} revisions overall.
                  </p>
                  {run.execution_plan.tasks.map((task) => (
                    <div
                      className="flex flex-wrap justify-between gap-2 border-t border-desk-line py-2"
                      key={task.agent}
                    >
                      <span>
                        {task.agent.replaceAll("_", " ")} &middot;{" "}
                        {run.completed?.includes(task.agent)
                          ? "Validated"
                          : run.attempts?.[task.agent]
                            ? "Review"
                            : "Pending"}
                      </span>
                      <code className="text-xs">{task.tool}</code>
                    </div>
                  ))}
                </details>
              )}
              {/* KPI Strip */}
              <div className="metric-row mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  { label: "Rows", value: profile.row_count },
                  { label: "Columns", value: profile.column_count },
                  {
                    label: "Duplicates",
                    value: profile.duplicate_rows,
                    warn: profile.duplicate_rows > 0,
                  },
                  {
                    label: "Quality Flags",
                    value: profile.quality_flags.length,
                    warn: profile.quality_flags.length > 0,
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-desk-line bg-desk-panel px-5 py-4"
                  >
                    <p className="font-mono text-[10px] uppercase tracking-wider text-desk-muted">
                      {stat.label}
                    </p>
                    <p
                      className={`mt-1.5 font-semibold tracking-tight text-3xl ${
                        stat.warn ? "text-desk-amber" : "text-desk-ink"
                      }`}
                    >
                      <CountUp to={stat.value} duration={0.7} separator="," />
                    </p>
                  </div>
                ))}
              </div>

              {/* Tab Panels */}
              <div className="mt-6">
                <AnimatePresence mode="wait">
                  {activeTab === "overview" && (
                    <motion.div
                      key="overview"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-6"
                    >
                      {/* Agent 1 Insight Callout */}
                      {run.profile_insight && (
                        <div className="rounded-2xl border border-desk-line bg-desk-raised p-6">
                          <div className="flex items-center gap-2 text-xs font-semibold text-desk-accent">
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Agent 1 · Profiler Insight</span>
                          </div>
                          <p className="mt-2 text-sm leading-relaxed text-desk-ink">
                            {run.profile_insight.overview}
                          </p>
                          {run.profile_insight.candidate_target_columns
                            ?.length > 0 && (
                            <div className="mt-4 flex flex-wrap items-center gap-2">
                              <span className="text-xs text-desk-body">
                                Candidate targets:
                              </span>
                              {run.profile_insight.candidate_target_columns.map(
                                (col) => (
                                  <code
                                    key={col}
                                    className="rounded-full border border-desk-line bg-desk-panel px-2.5 py-0.5 font-mono text-[11px] text-desk-accent"
                                  >
                                    {col}
                                  </code>
                                ),
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Column Schema Table */}
                      <div className="overflow-hidden rounded-2xl border border-desk-line bg-desk-panel">
                        <div className="border-b border-desk-line px-6 py-4">
                          <h3 className="text-sm font-semibold text-desk-ink">
                            Column Profile Ledger
                          </h3>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-desk-line bg-desk-inset font-mono text-[10px] uppercase tracking-wider text-desk-muted">
                              <tr>
                                <th className="px-5 py-3">Column</th>
                                <th className="px-4 py-3">Role</th>
                                <th className="px-4 py-3">Missing</th>
                                <th className="px-4 py-3">Disguised Nulls</th>
                                <th className="px-4 py-3">Unique</th>
                                <th className="px-4 py-3">Outliers</th>
                                <th className="px-5 py-3">Notes</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-desk-line">
                              {profile.columns.map((col) => (
                                <tr
                                  key={col.name}
                                  className="transition-colors hover:bg-desk-inset"
                                >
                                  <td className="px-5 py-3 font-mono font-medium text-desk-ink">
                                    {col.name}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className="rounded bg-desk-inset px-2 py-0.5 font-mono text-[10px] text-desk-body">
                                      {col.role}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 font-mono text-desk-body">
                                    {col.missing_pct}%
                                  </td>
                                  <td className="px-4 py-3 font-mono text-desk-body">
                                    {col.disguised_nulls}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-desk-body">
                                    {col.n_unique}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-desk-body">
                                    {col.iqr_outliers ?? 0}
                                  </td>
                                  <td className="px-5 py-3 text-[11px] text-desk-body">
                                    {[
                                      col.is_all_null && "all null",
                                      col.is_constant && "constant",
                                      col.has_whitespace_issues && "whitespace",
                                      col.has_mixed_case_duplicates &&
                                        "mixed case",
                                      (col.inf_count ?? 0) > 0 && "infinities",
                                    ]
                                      .filter(Boolean)
                                      .join(" · ") || "—"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeTab === "preview" && (
                    <motion.div
                      key="preview"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                      className="overflow-hidden rounded-2xl border border-desk-line bg-desk-panel"
                    >
                      <div className="flex items-center gap-2 border-b border-desk-line px-6 py-4">
                        <Table2 className="h-4 w-4 text-desk-accent" />
                        <h3 className="text-sm font-semibold text-desk-ink">
                          Raw Sample Preview (first {profile.sample_rows.length}{" "}
                          rows)
                        </h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left font-mono text-xs">
                          <thead className="border-b border-desk-line bg-desk-inset text-[10px] uppercase tracking-wider text-desk-muted">
                            <tr>
                              {profile.columns.map((c) => (
                                <th
                                  key={c.name}
                                  className="whitespace-nowrap px-4 py-3"
                                >
                                  {c.name}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-desk-line">
                            {profile.sample_rows.map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className="transition-colors hover:bg-desk-inset"
                              >
                                {profile.columns.map((c) => {
                                  const val = row[c.name];
                                  return (
                                    <td
                                      key={c.name}
                                      className="whitespace-nowrap px-4 py-2.5 text-desk-ink"
                                    >
                                      {val === null || val === undefined ? (
                                        <span className="text-desk-muted">
                                          null
                                        </span>
                                      ) : (
                                        String(val)
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </motion.div>
                  )}

                  {activeTab === "cleaning" && (
                    <motion.div
                      key="cleaning"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                    >
                      {run.stage === "review_required" ? (
                        <p role="alert">
                          {run.hitl_pending?.message} Start a new analysis to
                          revise these choices.
                        </p>
                      ) : run.stage === "cleaned" ||
                        run.stage === "report_ready" ? (
                        <div className="rounded-2xl border border-desk-line bg-desk-raised p-6">
                          <div className="flex items-center gap-2 text-desk-accent">
                            <CheckCircle2 className="h-5 w-5" />
                            <h3 className="text-base font-semibold">
                              Cleaning plan applied &amp; analytics complete
                            </h3>
                          </div>
                          <p className="mt-2 text-sm text-desk-body">
                            All approved transformations ran deterministically,
                            followed by EDA, statistical hypothesis tests,
                            Plotly visualizations, and the grounded final
                            report.
                          </p>
                        </div>
                      ) : (
                        <CleaningGateCard
                          key={run.attempts?.apply_cleaning ?? 0}
                          operations={run.cleaning_plan}
                          summary={run.cleaning_plan_summary}
                          onApprove={handleApprove}
                        />
                      )}
                    </motion.div>
                  )}

                  {activeTab === "eda" && (
                    <motion.div
                      key="eda"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-6"
                    >
                      {!eda || !statsTests ? (
                        <div className="rounded-2xl border border-desk-line bg-desk-panel px-6 py-12 text-center text-sm text-desk-body">
                          <FlaskConical className="mx-auto mb-2 h-5 w-5 text-desk-accent" />
                          Approve HITL Gate 1 to run automated EDA and
                          statistical tests.
                        </div>
                      ) : (
                        <>
                          {run.stats_insight && (
                            <div className="rounded-2xl border border-desk-line bg-desk-tint/70 p-6">
                              <div className="flex items-center gap-2 text-xs font-semibold text-desk-accent">
                                <FlaskConical className="h-3.5 w-3.5" />
                                <span>Agent 3 · Statistical Summary</span>
                              </div>
                              <p className="mt-2 text-sm leading-relaxed text-desk-ink">
                                {run.stats_insight.overview}
                              </p>
                            </div>
                          )}

                          {eda.correlations.strong_pairs.length > 0 && (
                            <div className="rounded-2xl border border-desk-line bg-desk-panel p-6">
                              <h3 className="mb-4 text-sm font-semibold text-desk-ink">
                                Strong Numeric Correlations
                              </h3>
                              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {eda.correlations.strong_pairs.map((p) => (
                                  <div
                                    key={`${p.col_a}-${p.col_b}`}
                                    className="rounded-xl border border-desk-line bg-desk-inset p-4"
                                  >
                                    <p className="font-mono text-xs font-semibold text-desk-ink">
                                      {p.col_a} ↔ {p.col_b}
                                    </p>
                                    <div className="mt-2 flex items-center justify-between text-xs">
                                      <span className="font-mono font-semibold text-desk-accent">
                                        r = {p.pearson_r}
                                      </span>
                                      <span className="rounded-full bg-desk-tint px-2 py-0.5 text-[10px] font-medium text-desk-accent">
                                        {p.strength} {p.direction}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="overflow-hidden rounded-2xl border border-desk-line bg-desk-panel">
                            <div className="border-b border-desk-line px-6 py-4">
                              <h3 className="text-sm font-semibold text-desk-ink">
                                Hypothesis Tests (t-test, ANOVA, Chi-square)
                              </h3>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="border-b border-desk-line bg-desk-inset font-mono text-[10px] uppercase tracking-wider text-desk-muted">
                                  <tr>
                                    <th className="px-5 py-3">Test</th>
                                    <th className="px-4 py-3">Finding</th>
                                    <th className="px-4 py-3">p-value</th>
                                    <th className="px-4 py-3">Effect</th>
                                    <th className="px-5 py-3">Result</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-desk-line">
                                  {[
                                    ...statsTests.ttest_results,
                                    ...statsTests.anova_results,
                                    ...statsTests.chi2_results,
                                  ].length === 0 ? (
                                    <tr>
                                      <td
                                        colSpan={5}
                                        className="px-5 py-8 text-center text-desk-muted"
                                      >
                                        No group comparison or independence
                                        tests applicable for this schema.
                                      </td>
                                    </tr>
                                  ) : (
                                    [
                                      ...statsTests.ttest_results,
                                      ...statsTests.anova_results,
                                      ...statsTests.chi2_results,
                                    ].map((t, idx) => (
                                      <tr
                                        key={idx}
                                        className="hover:bg-desk-inset"
                                      >
                                        <td className="px-5 py-3 font-mono font-medium text-desk-ink">
                                          {t.test}
                                        </td>
                                        <td className="px-4 py-3 text-desk-body">
                                          {t.note}
                                        </td>
                                        <td className="px-4 py-3 font-mono text-desk-ink">
                                          {t.p_value}
                                        </td>
                                        <td className="px-4 py-3 font-mono text-desk-body">
                                          {t.effect_size} ({t.effect_metric})
                                        </td>
                                        <td className="px-5 py-3">
                                          <span
                                            className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                                              t.significant
                                                ? "bg-desk-tint text-desk-accent"
                                                : "bg-desk-inset text-desk-body"
                                            }`}
                                          >
                                            {t.significant
                                              ? "Significant"
                                              : "Not sig."}
                                          </span>
                                        </td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </>
                      )}
                    </motion.div>
                  )}

                  {activeTab === "insights" && (
                    <motion.div
                      key="insights"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-6"
                    >
                      {!insights ? (
                        <div className="rounded-2xl border border-desk-line bg-desk-panel px-6 py-12 text-center text-sm text-desk-body">
                          <FileText className="mx-auto mb-2 h-5 w-5 text-desk-green" />
                          Approve HITL Gate 1 to generate grounded insights and
                          downloadable reports.
                        </div>
                      ) : (
                        <>
                          <div className="rounded-2xl border border-desk-line bg-desk-success/65 p-6">
                            <div className="flex flex-wrap items-center justify-between gap-4">
                              <div className="flex items-center gap-2 text-xs font-semibold text-desk-green">
                                <ShieldCheck className="h-4 w-4" />
                                <span>
                                  Agent 5 · Grounded Executive Summary
                                </span>
                                {grounding && (
                                  <span className="rounded-full bg-desk-panel px-2.5 py-0.5 font-mono text-[10px] font-semibold text-desk-accent">
                                    {grounding.grounding_score_pct}% verified
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <a
                                  href={getReportDownloadUrl(
                                    runId,
                                    "report_html",
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-desk-action px-3.5 py-1.5 text-xs font-medium text-desk-on-action shadow-sm transition hover:bg-desk-hover"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  HTML Report
                                </a>
                                <a
                                  href={getReportDownloadUrl(
                                    runId,
                                    "report_md",
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-desk-line bg-desk-panel px-3.5 py-1.5 text-xs font-medium text-desk-accent transition hover:bg-desk-tint"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  Markdown
                                </a>
                              </div>
                            </div>
                            <p className="mt-3 text-sm leading-relaxed text-desk-ink">
                              {insights.executive_summary}
                            </p>
                          </div>

                          <div className="grid gap-5 md:grid-cols-2">
                            <div className="rounded-2xl border border-desk-line bg-desk-panel p-6">
                              <h3 className="text-sm font-semibold text-desk-accent">
                                Key Insights
                              </h3>
                              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-desk-ink">
                                {insights.key_insights.map((item, idx) => (
                                  <li key={idx} className="flex gap-2">
                                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-desk-green" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <div className="rounded-2xl border border-desk-line bg-desk-tint/45 p-6">
                              <h3 className="text-sm font-semibold text-desk-amber">
                                Anomalies &amp; Risks
                              </h3>
                              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-desk-ink">
                                {insights.anomalies_and_risks.map(
                                  (item, idx) => (
                                    <li key={idx} className="flex gap-2">
                                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-desk-action" />
                                      <span>{item}</span>
                                    </li>
                                  ),
                                )}
                              </ul>
                            </div>

                            <div className="rounded-2xl border border-desk-line bg-desk-tint/45 p-6">
                              <h3 className="text-sm font-semibold text-desk-accent">
                                Prioritized Recommendations
                              </h3>
                              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-desk-ink">
                                {insights.recommendations.map((item, idx) => (
                                  <li key={idx} className="flex gap-2">
                                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-desk-action" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <div className="rounded-2xl border border-desk-line bg-desk-inset p-6">
                              <h3 className="text-sm font-semibold text-desk-body">
                                Methodological Limitations
                              </h3>
                              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-desk-body">
                                {insights.limitations.map((item, idx) => (
                                  <li key={idx} className="flex gap-2">
                                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-desk-muted" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </>
                      )}
                    </motion.div>
                  )}

                  {activeTab === "automl" && (
                    <motion.div
                      key="automl"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                    >
                      <AutoMlPanel
                        runId={runId}
                        columns={profile.columns.map((c) => c.name)}
                        onUpdated={() => void loadData(true)}
                      />
                    </motion.div>
                  )}

                  {activeTab === "audit" && (
                    <motion.div
                      key="audit"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-6"
                    >
                      <AuditTrace run={run} onUpdated={() => void loadData(true)} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </main>
      </div>
    </div>
  );
}
