"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import CountUp from "@/components/CountUp";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  Clock,
  Cpu,
  Database,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Navbar } from "@/components/Navbar";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";
import { WorkspaceSidebar } from "@/components/WorkspaceSidebar";
import { deleteRunById, listRuns } from "@/lib/api";
import type { RunHistoryItem } from "@/lib/types";

const STAGE_BADGE: Record<string, { label: string; bg: string; fg: string }> = {
  report_ready: { label: "Report ready", bg: "var(--color-desk-tint)", fg: "var(--color-desk-accent)" },
  cleaned: { label: "Cleaned", bg: "var(--color-desk-success)", fg: "var(--color-desk-green)" },
  awaiting_cleaning_approval: {
    label: "Awaiting Gate 1",
    bg: "var(--color-desk-warning)",
    fg: "var(--color-desk-amber)",
  },
  profiled: { label: "Profiled", bg: "var(--color-desk-tint)", fg: "var(--color-desk-accent)" },
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function HistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const [runs, setRuns] = useState<RunHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadRuns = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await listRuns();
      setRuns(res.runs || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load run history.",
      );
    } finally {
      setLoading(false);
      setTimeout(() => setRefreshing(false), 400);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    listRuns()
      .then((res) => {
        if (active) setRuns(res.runs || []);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load run history.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const handleDelete = async (runId: string) => {
    try {
      await deleteRunById(runId);
      setRuns((prev) => prev.filter((r) => r.run_id !== runId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete run.");
    }
  };

  const [filter, setFilter] = useState("All");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = runs.filter(
      (r) =>
        filter === "All" ||
        (filter === "Charts"
          ? r.has_dashboard
          : filter === "AutoML"
            ? r.has_automl
            : r.has_tuning),
    );
    if (!q) return matches;
    return matches.filter(
      (r) =>
        r.dataset_name.toLowerCase().includes(q) ||
        r.run_id.toLowerCase().includes(q),
    );
  }, [runs, query, filter]);

  return (
    <div className="studio-shell studio-data flex min-h-screen">
      <ScrollProgressBar />
      <WorkspaceSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="lg:hidden">
          <Navbar />
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 sm:px-10">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 flex flex-wrap items-end justify-between gap-4"
          >
            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-desk-green">
                Analysis library
              </p>
              <h1 className="mt-2 font-semibold text-4xl tracking-tight text-desk-ink sm:text-5xl">
                {user ? (
                  <>
                    {user.name.split(" ")[0]}&apos;s{" "}
                    <span className="text-desk-accent">dataset history</span>
                  </>
                ) : (
                  <>
                    Recent <span className="text-desk-accent">dataset runs</span>
                  </>
                )}
              </h1>
              <p className="mt-2 text-sm text-desk-body">
                {user
                  ? "Search saved analyses, open charts or continue a run."
                  : "Sign in to keep a private personal history across sessions."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!user && (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-desk-line bg-desk-tint px-4 py-2 text-xs font-semibold text-desk-accent transition hover:bg-desk-tint-hover"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Sign in to save privately
                </Link>
              )}
              <Link
                href="/workspace#upload"
                className="inline-flex items-center gap-1.5 rounded-xl bg-desk-action px-4 py-2 text-xs font-semibold text-desk-on-action shadow-sm transition hover:bg-desk-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                New Analysis
              </Link>
              <button
                type="button"
                onClick={() => void loadRuns(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-desk-line bg-desk-panel px-3.5 py-2 text-xs font-medium text-desk-ink transition hover:bg-desk-inset"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-desk-accent" : ""}`}
                />
                Refresh
              </button>
            </div>
          </motion.div>

          <section className="library-controls">
            <div className="flex flex-wrap gap-2" aria-label="Filter datasets">
              {["All", "Charts", "AutoML", "Tuned"].map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={filter === name}
                  className="studio-choice"
                  onClick={() => setFilter(name)}
                >
                  {name === filter && (
                    <motion.span
                      className="choice-fill"
                      layoutId="library-choice"
                      transition={{
                        type: "spring",
                        stiffness: 380,
                        damping: 32,
                      }}
                    />
                  )}
                  <span className="relative">{name}</span>
                </button>
              ))}
            </div>
            <span className="text-sm text-desk-body">
              <CountUp to={filtered.length} duration={0.5} /> matching runs
            </span>
          </section>
          <div className="relative mb-6">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-desk-muted" />
            <input
              aria-label="Search datasets"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search datasets or run IDs…"
              className="w-full rounded-xl border border-desk-line bg-desk-panel py-2.5 pl-10 pr-4 text-sm text-desk-ink shadow-sm transition focus:border-desk-action focus:outline-none"
            />
          </div>

          {error && (
            <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-desk-line bg-desk-warning px-4 py-3 text-sm text-desk-amber">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="skeleton-shimmer h-48 rounded-2xl border border-desk-line"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-desk-line bg-desk-panel/80 px-6 py-20 text-center">
              <Database className="mx-auto mb-3 h-8 w-8 text-desk-muted" />
              <h3 className="font-semibold text-2xl text-desk-ink">
                {runs.length ? "No matching datasets" : "No datasets yet"}
              </h3>
              <p className="mt-1 text-sm text-desk-body">
                {runs.length
                  ? "Try another search or filter."
                  : "Upload a file to start your first analysis."}
              </p>
              <Link
                href="/workspace#upload"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-desk-action px-5 py-2.5 text-sm font-medium text-desk-on-action shadow-sm transition hover:bg-desk-hover"
              >
                <Plus className="h-4 w-4" />
                Upload dataset
              </Link>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <AnimatePresence mode="popLayout">
                {filtered.map((run, idx) => {
                  const badge = STAGE_BADGE[run.stage] || {
                    label: run.stage,
                    bg: "var(--color-desk-raised)",
                    fg: "var(--color-desk-body)",
                  };
                  return (
                    <motion.article
                      key={run.run_id}
                      layout
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{
                        delay: Math.min(idx, 8) * 0.04,
                        duration: 0.3,
                      }}
                      whileHover={{ y: -3 }}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-desk-line bg-desk-panel p-5 shadow-[0_6px_24px_rgba(24,24,27,0.04)] transition-shadow hover:shadow-[0_14px_34px_rgba(24,24,27,0.09)]"
                    >
                      <div className="absolute inset-x-0 top-0 h-[3px] bg-desk-action" />

                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span
                            style={{
                              backgroundColor: badge.bg,
                              color: badge.fg,
                            }}
                            className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold"
                          >
                            {badge.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDelete(run.run_id)}
                            title="Delete run"
                            className="rounded-lg p-1 text-desk-muted transition hover:bg-desk-tint hover:text-desk-accent"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <h3 className="mt-3 truncate text-base font-semibold text-desk-ink">
                          {run.dataset_name}
                        </h3>
                        <p className="mt-0.5 font-mono text-[11px] text-desk-muted">
                          {run.row_count.toLocaleString()} rows ·{" "}
                          {run.column_count} cols
                        </p>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {run.has_dashboard && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-desk-tint px-2 py-0.5 font-mono text-[10px] text-desk-accent">
                              <BarChart3 className="h-3 w-3" />
                              BI Ready
                            </span>
                          )}
                          {run.has_automl && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-desk-tint px-2 py-0.5 font-mono text-[10px] text-desk-accent">
                              <Cpu className="h-3 w-3" />
                              AutoML
                            </span>
                          )}
                          {run.has_tuning && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-desk-tint px-2 py-0.5 font-mono text-[10px] text-desk-accent">
                              <Sparkles className="h-3 w-3" />
                              Tuned
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-5 flex items-center justify-between border-t border-desk-line pt-3.5">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-desk-muted">
                          <Clock className="h-3 w-3" />
                          {formatDate(run.updated_at)}
                        </span>
                        <div className="flex items-center gap-2">
                          {run.has_dashboard && (
                            <Link
                              href={`/runs/${encodeURIComponent(run.run_id)}/dashboard`}
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-desk-accent hover:underline"
                            >
                              Charts
                              <ArrowUpRight className="h-3 w-3" />
                            </Link>
                          )}
                          <Link
                            href={`/runs/${encodeURIComponent(run.run_id)}`}
                            className="rounded-lg bg-desk-canvas px-3 py-1 text-[11px] font-medium text-white transition hover:bg-desk-hover"
                          >
                            Open
                          </Link>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
