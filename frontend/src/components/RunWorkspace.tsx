"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileText,
  FlaskConical,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Table2,
  Terminal,
} from "lucide-react";
import {
  approveCleaning,
  getChartsArtifact,
  getEdaArtifact,
  getInsightsArtifact,
  getProfileArtifact,
  getReportDownloadUrl,
  getRun,
  getStatsTestsArtifact,
} from "@/lib/api";
import type {
  ChartItem,
  CleaningOperation,
  EdaArtifact,
  FinalInsights,
  GroundingCheck,
  ProfileArtifact,
  RunState,
  StatsTestsArtifact,
} from "@/lib/types";
import { CleaningGateCard } from "./CleaningGateCard";
import { Navbar } from "./Navbar";
import { PlotlyChartCard } from "./PlotlyChartCard";
import { ScrollProgressBar } from "./ScrollProgressBar";
import { StepTracker } from "./StepTracker";

type TabId = "overview" | "preview" | "cleaning" | "eda" | "charts" | "insights" | "audit";

const TABS: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview & Schema" },
  { id: "preview", label: "Data Preview" },
  { id: "cleaning", label: "Cleaning Plan" },
  { id: "eda", label: "EDA & Stats" },
  { id: "charts", label: "Charts" },
  { id: "insights", label: "Insights & Report" },
  { id: "audit", label: "Audit & Trace" },
];

export function RunWorkspace({ runId }: { runId: string }) {
  const [run, setRun] = useState<RunState | null>(null);
  const [profile, setProfile] = useState<ProfileArtifact | null>(null);
  const [eda, setEda] = useState<EdaArtifact | null>(null);
  const [statsTests, setStatsTests] = useState<StatsTestsArtifact | null>(null);
  const [charts, setCharts] = useState<ChartItem[]>([]);
  const [insights, setInsights] = useState<FinalInsights | null>(null);
  const [grounding, setGrounding] = useState<GroundingCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("overview");

  const hydrateAnalyticsArtifacts = useCallback(async (runData: RunState) => {
    const paths = runData.artifact_paths || {};
    const tasks: Promise<void>[] = [];
    if (paths.eda) {
      tasks.push(getEdaArtifact(runData.run_id).then((d) => setEda(d)).catch(() => {}));
    }
    if (paths.stats_tests) {
      tasks.push(
        getStatsTestsArtifact(runData.run_id).then((d) => setStatsTests(d)).catch(() => {})
      );
    }
    if (paths.charts) {
      tasks.push(
        getChartsArtifact(runData.run_id)
          .then((d) => setCharts(d.charts || []))
          .catch(() => {})
      );
    }
    if (paths.insights) {
      tasks.push(
        getInsightsArtifact(runData.run_id)
          .then((d) => {
            setInsights(d.insights);
            setGrounding(d.grounding_check);
          })
          .catch(() => {})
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
        if (!isManualRefresh && runData.stage === "awaiting_cleaning_approval") {
          setActiveTab("cleaning");
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load run details."
        );
      } finally {
        setLoading(false);
        setTimeout(() => setRefreshing(false), 450);
      }
    },
    [runId, hydrateAnalyticsArtifacts]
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
          setActiveTab("cleaning");
        } else if (runData.stage === "report_ready") {
          setActiveTab("insights");
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load run details."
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
      setActiveTab(updated.stage === "report_ready" ? "insights" : "audit");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to apply cleaning plan."
      );
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      <ScrollProgressBar />
      <Navbar />

      <main className="mx-auto max-w-6xl px-6 py-10">
        {/* Top breadcrumb + Refresh */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] transition hover:text-[#18181B]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to upload
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            {run && (run.stage === "cleaned" || run.stage === "report_ready") && (
              <Link
                href={`/runs/${encodeURIComponent(runId)}/dashboard`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-[#1E40AF]"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Open BI Dashboard
              </Link>
            )}

            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={loading || refreshing}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E4E2DA] bg-white px-3.5 py-1.5 text-xs font-medium text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:border-[#CBC8BE] active:scale-[0.98] disabled:opacity-60"
            >
              <motion.span
                animate={{ rotate: refreshing ? 360 : 0 }}
                transition={{ duration: 0.6, ease: "easeInOut" }}
                className="inline-flex text-[#0F5132]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </motion.span>
              {refreshing ? "Refreshing…" : "Refresh state"}
            </button>
          </div>
        </div>

        {/* Loading Shimmer */}
        {loading && !run && (
          <div className="space-y-6">
            <div className="skeleton-shimmer h-28 rounded-2xl border border-[#E4E2DA]" />
            <div className="grid gap-4 sm:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="skeleton-shimmer h-24 rounded-xl border border-[#E4E2DA]"
                />
              ))}
            </div>
            <div className="skeleton-shimmer h-72 rounded-2xl border border-[#E4E2DA]" />
          </div>
        )}

        {/* Error state */}
        {error && (
          <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-[#F5D0A9] bg-[#FFF8EB] px-4 py-3 text-sm text-[#92400E]">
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
            <div className="rounded-2xl border border-[#E4E2DA] bg-white p-6 shadow-[0_2px_12px_rgba(24,24,27,0.03)]">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Database className="h-4 w-4 text-[#0F5132]" />
                    <h1 className="font-serif text-3xl tracking-tight text-[#18181B]">
                      {run.dataset_name}
                    </h1>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                        run.stage === "report_ready"
                          ? "bg-[#E6F5EE] text-[#0F5132]"
                          : run.stage === "cleaned"
                          ? "bg-[#E6F6F4] text-[#0F766E]"
                          : "bg-[#FEF4DD] text-[#92400E]"
                      }`}
                    >
                      {run.stage === "report_ready"
                        ? "Steps 1–8 complete · Report ready"
                        : run.stage === "cleaned"
                        ? "Cleaned · ready for EDA"
                        : "Awaiting HITL Gate 1"}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-[#71717A]">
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

              <div className="mt-6 border-t border-[#F0EEE8] pt-5">
                <StepTracker stage={run.stage} />
              </div>
            </div>

            {/* KPI Strip */}
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: "Rows", value: profile.row_count.toLocaleString() },
                { label: "Columns", value: profile.column_count.toString() },
                {
                  label: "Duplicates",
                  value: profile.duplicate_rows.toString(),
                  warn: profile.duplicate_rows > 0,
                },
                {
                  label: "Quality Flags",
                  value: profile.quality_flags.length.toString(),
                  warn: profile.quality_flags.length > 0,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-[#E4E2DA] bg-white px-5 py-4"
                >
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                    {stat.label}
                  </p>
                  <p
                    className={`mt-1.5 font-serif text-3xl ${
                      stat.warn ? "text-[#B45309]" : "text-[#18181B]"
                    }`}
                  >
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Animated Tab Bar */}
            <div className="mt-8 border-b border-[#E4E2DA]">
              <div className="flex gap-1 overflow-x-auto">
                {TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative whitespace-nowrap px-4 py-3 text-sm font-medium transition-colors ${
                        isActive
                          ? "text-[#0F5132]"
                          : "text-[#71717A] hover:text-[#18181B]"
                      }`}
                    >
                      <span>{tab.label}</span>
                      {tab.id === "cleaning" &&
                        run.stage === "awaiting_cleaning_approval" && (
                          <span className="ml-2 inline-block h-2 w-2 rounded-full bg-[#B45309]" />
                        )}
                      {isActive && (
                        <motion.span
                          layoutId="workspaceTabUnderline"
                          transition={{
                            type: "spring",
                            stiffness: 420,
                            damping: 32,
                          }}
                          className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0F5132]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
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
                      <div className="rounded-2xl border border-[#D6E6DD] bg-[#F3F8F5] p-6">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F5132]">
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Agent 1 · Profiler Insight</span>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-[#18181B]">
                          {run.profile_insight.overview}
                        </p>
                        {run.profile_insight.candidate_target_columns?.length >
                          0 && (
                          <div className="mt-4 flex flex-wrap items-center gap-2">
                            <span className="text-xs text-[#52525B]">
                              Candidate targets:
                            </span>
                            {run.profile_insight.candidate_target_columns.map(
                              (col) => (
                                <code
                                  key={col}
                                  className="rounded-full border border-[#CBE0D5] bg-white px-2.5 py-0.5 font-mono text-[11px] text-[#0F5132]"
                                >
                                  {col}
                                </code>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Column Schema Table */}
                    <div className="overflow-hidden rounded-2xl border border-[#E4E2DA] bg-white">
                      <div className="border-b border-[#EFECE4] px-6 py-4">
                        <h3 className="text-sm font-semibold text-[#18181B]">
                          Column Profile Ledger
                        </h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[#EFECE4] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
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
                          <tbody className="divide-y divide-[#F2F0EA]">
                            {profile.columns.map((col) => (
                              <tr
                                key={col.name}
                                className="transition-colors hover:bg-[#FAF9F7]"
                              >
                                <td className="px-5 py-3 font-mono font-medium text-[#18181B]">
                                  {col.name}
                                </td>
                                <td className="px-4 py-3">
                                  <span className="rounded bg-[#F4F3EF] px-2 py-0.5 font-mono text-[10px] text-[#52525B]">
                                    {col.role}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-mono text-[#52525B]">
                                  {col.missing_pct}%
                                </td>
                                <td className="px-4 py-3 font-mono text-[#52525B]">
                                  {col.disguised_nulls}
                                </td>
                                <td className="px-4 py-3 font-mono text-[#52525B]">
                                  {col.n_unique}
                                </td>
                                <td className="px-4 py-3 font-mono text-[#52525B]">
                                  {col.iqr_outliers ?? 0}
                                </td>
                                <td className="px-5 py-3 text-[11px] text-[#52525B]">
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
                    className="overflow-hidden rounded-2xl border border-[#E4E2DA] bg-white"
                  >
                    <div className="flex items-center gap-2 border-b border-[#EFECE4] px-6 py-4">
                      <Table2 className="h-4 w-4 text-[#0F5132]" />
                      <h3 className="text-sm font-semibold text-[#18181B]">
                        Raw Sample Preview (first {profile.sample_rows.length}{" "}
                        rows)
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left font-mono text-xs">
                        <thead className="border-b border-[#EFECE4] bg-[#FAF9F7] text-[10px] uppercase tracking-wider text-[#71717A]">
                          <tr>
                            {profile.columns.map((c) => (
                              <th key={c.name} className="whitespace-nowrap px-4 py-3">
                                {c.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F2F0EA]">
                          {profile.sample_rows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className="transition-colors hover:bg-[#FAF9F7]"
                            >
                              {profile.columns.map((c) => {
                                const val = row[c.name];
                                return (
                                  <td
                                    key={c.name}
                                    className="whitespace-nowrap px-4 py-2.5 text-[#18181B]"
                                  >
                                    {val === null || val === undefined ? (
                                      <span className="text-[#A1A1AA]">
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
                    {run.stage === "cleaned" || run.stage === "report_ready" ? (
                      <div className="rounded-2xl border border-[#CBE0D5] bg-[#F1F7F4] p-6">
                        <div className="flex items-center gap-2 text-[#0F5132]">
                          <CheckCircle2 className="h-5 w-5" />
                          <h3 className="text-base font-semibold">
                            Cleaning plan applied &amp; analytics complete
                          </h3>
                        </div>
                        <p className="mt-2 text-sm text-[#52525B]">
                          All approved transformations ran deterministically, followed by
                          EDA, statistical hypothesis tests, Plotly visualizations, and
                          the grounded final report.
                        </p>
                      </div>
                    ) : (
                      <CleaningGateCard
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
                      <div className="rounded-2xl border border-[#E4E2DA] bg-white px-6 py-12 text-center text-sm text-[#52525B]">
                        <FlaskConical className="mx-auto mb-2 h-5 w-5 text-[#1D4ED8]" />
                        Approve HITL Gate 1 to run automated EDA and statistical tests.
                      </div>
                    ) : (
                      <>
                        {run.stats_insight && (
                          <div className="rounded-2xl border border-[#BFD4FF] bg-[#EAF1FF]/70 p-6">
                            <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8]">
                              <FlaskConical className="h-3.5 w-3.5" />
                              <span>Agent 3 · Statistical Summary</span>
                            </div>
                            <p className="mt-2 text-sm leading-relaxed text-[#18181B]">
                              {run.stats_insight.overview}
                            </p>
                          </div>
                        )}

                        {eda.correlations.strong_pairs.length > 0 && (
                          <div className="rounded-2xl border border-[#E4E2DA] bg-white p-6">
                            <h3 className="mb-4 text-sm font-semibold text-[#18181B]">
                              Strong Numeric Correlations
                            </h3>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              {eda.correlations.strong_pairs.map((p) => (
                                <div
                                  key={`${p.col_a}-${p.col_b}`}
                                  className="rounded-xl border border-[#EAE7DE] bg-[#FAF9F7] p-4"
                                >
                                  <p className="font-mono text-xs font-semibold text-[#18181B]">
                                    {p.col_a} ↔ {p.col_b}
                                  </p>
                                  <div className="mt-2 flex items-center justify-between text-xs">
                                    <span className="font-mono font-semibold text-[#0F5132]">
                                      r = {p.pearson_r}
                                    </span>
                                    <span className="rounded-full bg-[#E6F5EE] px-2 py-0.5 text-[10px] font-medium text-[#0F5132]">
                                      {p.strength} {p.direction}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="overflow-hidden rounded-2xl border border-[#E4E2DA] bg-white">
                          <div className="border-b border-[#EFECE4] px-6 py-4">
                            <h3 className="text-sm font-semibold text-[#18181B]">
                              Hypothesis Tests (t-test, ANOVA, Chi-square)
                            </h3>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="border-b border-[#EFECE4] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                                <tr>
                                  <th className="px-5 py-3">Test</th>
                                  <th className="px-4 py-3">Finding</th>
                                  <th className="px-4 py-3">p-value</th>
                                  <th className="px-4 py-3">Effect</th>
                                  <th className="px-5 py-3">Result</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#F2F0EA]">
                                {[
                                  ...statsTests.ttest_results,
                                  ...statsTests.anova_results,
                                  ...statsTests.chi2_results,
                                ].length === 0 ? (
                                  <tr>
                                    <td
                                      colSpan={5}
                                      className="px-5 py-8 text-center text-[#71717A]"
                                    >
                                      No group comparison or independence tests applicable for this schema.
                                    </td>
                                  </tr>
                                ) : (
                                  [
                                    ...statsTests.ttest_results,
                                    ...statsTests.anova_results,
                                    ...statsTests.chi2_results,
                                  ].map((t, idx) => (
                                    <tr key={idx} className="hover:bg-[#FAF9F7]">
                                      <td className="px-5 py-3 font-mono font-medium text-[#18181B]">
                                        {t.test}
                                      </td>
                                      <td className="px-4 py-3 text-[#52525B]">{t.note}</td>
                                      <td className="px-4 py-3 font-mono text-[#18181B]">
                                        {t.p_value}
                                      </td>
                                      <td className="px-4 py-3 font-mono text-[#52525B]">
                                        {t.effect_size} ({t.effect_metric})
                                      </td>
                                      <td className="px-5 py-3">
                                        <span
                                          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                                            t.significant
                                              ? "bg-[#E6F5EE] text-[#0F5132]"
                                              : "bg-[#F4F3EF] text-[#52525B]"
                                          }`}
                                        >
                                          {t.significant ? "Significant" : "Not sig."}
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

                {activeTab === "charts" && (
                  <motion.div
                    key="charts"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22 }}
                  >
                    {charts.length === 0 ? (
                      <div className="rounded-2xl border border-[#E4E2DA] bg-white px-6 py-12 text-center text-sm text-[#52525B]">
                        <BarChart3 className="mx-auto mb-2 h-5 w-5 text-[#D95D39]" />
                        Approve HITL Gate 1 to generate interactive Plotly visualizations.
                      </div>
                    ) : (
                      <div className="grid gap-5 lg:grid-cols-2">
                        {charts.map((chart) => (
                          <PlotlyChartCard key={chart.id} chart={chart} />
                        ))}
                      </div>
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
                      <div className="rounded-2xl border border-[#E4E2DA] bg-white px-6 py-12 text-center text-sm text-[#52525B]">
                        <FileText className="mx-auto mb-2 h-5 w-5 text-[#0F766E]" />
                        Approve HITL Gate 1 to generate grounded insights and downloadable reports.
                      </div>
                    ) : (
                      <>
                        <div className="rounded-2xl border border-[#B0E1DC] bg-[#E6F6F4]/65 p-6">
                          <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-2 text-xs font-semibold text-[#0F766E]">
                              <ShieldCheck className="h-4 w-4" />
                              <span>Agent 5 · Grounded Executive Summary</span>
                              {grounding && (
                                <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#0F5132]">
                                  {grounding.grounding_score_pct}% verified
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={getReportDownloadUrl(runId, "report_html")}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F5132] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-[#0B3D27]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                HTML Report
                              </a>
                              <a
                                href={getReportDownloadUrl(runId, "report_md")}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#B7DFCA] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F5132] transition hover:bg-[#E6F5EE]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Markdown
                              </a>
                            </div>
                          </div>
                          <p className="mt-3 text-sm leading-relaxed text-[#18181B]">
                            {insights.executive_summary}
                          </p>
                        </div>

                        <div className="grid gap-5 md:grid-cols-2">
                          <div className="rounded-2xl border border-[#E4E2DA] bg-white p-6">
                            <h3 className="text-sm font-semibold text-[#0F5132]">
                              Key Insights
                            </h3>
                            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#18181B]">
                              {insights.key_insights.map((item, idx) => (
                                <li key={idx} className="flex gap-2">
                                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="rounded-2xl border border-[#F4C6B7] bg-[#FDEFEA]/45 p-6">
                            <h3 className="text-sm font-semibold text-[#9A3412]">
                              Anomalies &amp; Risks
                            </h3>
                            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#18181B]">
                              {insights.anomalies_and_risks.map((item, idx) => (
                                <li key={idx} className="flex gap-2">
                                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D95D39]" />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="rounded-2xl border border-[#BFD4FF] bg-[#EAF1FF]/45 p-6">
                            <h3 className="text-sm font-semibold text-[#1D4ED8]">
                              Prioritized Recommendations
                            </h3>
                            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#18181B]">
                              {insights.recommendations.map((item, idx) => (
                                <li key={idx} className="flex gap-2">
                                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1D4ED8]" />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="rounded-2xl border border-[#E4E2DA] bg-[#FAF9F7] p-6">
                            <h3 className="text-sm font-semibold text-[#52525B]">
                              Methodological Limitations
                            </h3>
                            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#52525B]">
                              {insights.limitations.map((item, idx) => (
                                <li key={idx} className="flex gap-2">
                                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#71717A]" />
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

                {activeTab === "audit" && (
                  <motion.div
                    key="audit"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-6"
                  >
                    <div className="overflow-hidden rounded-2xl border border-[#E4E2DA] bg-white">
                      <div className="border-b border-[#EFECE4] px-6 py-4">
                        <h3 className="text-sm font-semibold text-[#18181B]">
                          Cleaning Audit Log
                        </h3>
                      </div>
                      {!run.cleaning_log || run.cleaning_log.length === 0 ? (
                        <p className="px-6 py-8 text-xs text-[#71717A]">
                          Approve HITL Gate 1 in the Cleaning Plan tab to run
                          transformations and generate an audit log.
                        </p>
                      ) : (
                        <ul className="divide-y divide-[#F2F0EA]">
                          {run.cleaning_log.map((entry) => (
                            <li
                              key={entry.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                                    entry.status === "applied"
                                      ? "bg-[#E6F2EC] text-[#0F5132]"
                                      : entry.status === "error"
                                      ? "bg-[#FEE2E2] text-[#991B1B]"
                                      : "bg-[#ECEAE3] text-[#52525B]"
                                  }`}
                                >
                                  {entry.status}
                                </span>
                                <span className="font-medium text-[#18181B]">
                                  {entry.action}
                                </span>
                                {entry.column && (
                                  <code className="font-mono text-[11px] text-[#0F5132]">
                                    {entry.column}
                                  </code>
                                )}
                              </div>
                              <span className="font-mono text-[11px] text-[#71717A]">
                                {entry.detail || "—"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-[#E4E2DA] bg-white">
                      <div className="flex items-center gap-2 border-b border-[#EFECE4] px-6 py-4">
                        <Terminal className="h-4 w-4 text-[#0F5132]" />
                        <h3 className="text-sm font-semibold text-[#18181B]">
                          Agent Execution Trace
                        </h3>
                      </div>
                      <ul className="divide-y divide-[#F2F0EA]">
                        {run.trace.map((t, idx) => (
                          <li
                            key={`${t.agent}-${idx}`}
                            className="px-6 py-3 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="font-mono text-[10px] text-[#A1A1AA]">
                                  {idx + 1}
                                </span>
                                <span className="font-mono font-medium text-[#18181B]">
                                  {t.agent}
                                </span>
                                <span
                                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-medium ${
                                    t.used_llm
                                      ? "bg-[#E6F5EE] text-[#0F5132]"
                                      : t.llm_fallback_reason
                                      ? "bg-[#FEF4DD] text-[#92400E]"
                                      : "bg-[#F4F3EF] text-[#52525B]"
                                  }`}
                                >
                                  {t.used_llm
                                    ? "Gemini LLM"
                                    : t.llm_fallback_reason
                                    ? "Deterministic (fallback)"
                                    : "Deterministic"}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] text-[#71717A]">
                                {t.duration_ms.toFixed(1)} ms
                              </span>
                            </div>
                            {t.llm_fallback_reason && (
                              <p className="mt-2 rounded-lg border border-[#F6D99A] bg-[#FEF4DD]/60 px-3 py-1.5 font-mono text-[11px] text-[#92400E] break-all">
                                Gemini fallback reason: {t.llm_fallback_reason}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </main>
    </div>
  );
}
