"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  BarChart3,
  Bot,
  Clock,
  Cpu,
  Database,
  FileText,
  FlaskConical,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Navbar } from "@/components/Navbar";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";
import { UploadDropzone } from "@/components/UploadDropzone";
import { WorkspaceSidebar } from "@/components/WorkspaceSidebar";
import { listRuns } from "@/lib/api";
import type { RunHistoryItem } from "@/lib/types";

const STAGE_STYLE: Record<string, { label: string; bg: string; fg: string }> = {
  report_ready: { label: "Report ready", bg: "#F0FDFA", fg: "#0D9488" },
  cleaned: { label: "Cleaned", bg: "#EEF2FF", fg: "#2563EB" },
  awaiting_cleaning_approval: { label: "HITL Gate 1", bg: "#FFFBEB", fg: "#B45309" },
  profiled: { label: "Profiled", bg: "#F5F3FF", fg: "#7C3AED" },
};

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function WorkspaceHubPage() {
  const { user, loading: authLoading } = useAuth();
  const [runs, setRuns] = useState<RunHistoryItem[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    listRuns()
      .then((res) => {
        if (active) setRuns(res.runs || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingRuns(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const isReturningUser = runs.length > 0;
  const firstName = user?.name ? user.name.split(" ")[0] : "Explorer";

  return (
    <div className="flex min-h-screen bg-[#FBFBF9]">
      <ScrollProgressBar />
      <WorkspaceSidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="lg:hidden">
          <Navbar />
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 sm:px-10">
          {/* Personalized Header (Adapts for New vs Returning User!) */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="mb-10 flex flex-wrap items-end justify-between gap-4"
          >
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-1 text-[11px] font-semibold text-[#4338CA]">
                <Sparkles className="h-3.5 w-3.5 text-[#E11D48]" />
                <span>
                  {loadingRuns
                    ? "Checking workspace…"
                    : isReturningUser
                    ? `Welcome back · ${runs.length} saved ${runs.length === 1 ? "dataset" : "datasets"}`
                    : "New Workspace · Quick Start"}
                </span>
              </div>
              <h1 className="font-serif text-4xl tracking-tight text-[#0F172A] sm:text-5xl">
                {isReturningUser ? (
                  <>
                    Welcome back,{" "}
                    <span className="italic text-[#2563EB]">{firstName}.</span>
                  </>
                ) : (
                  <>
                    Welcome to Noetrix,{" "}
                    <span className="italic text-[#2563EB]">{firstName}.</span>
                  </>
                )}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-[#475569]">
                {isReturningUser
                  ? "Jump right back into one of your previous datasets below, or upload a new file to start a fresh 8-step analytics & AutoML pipeline."
                  : "Upload your first CSV, Excel, or JSON dataset below. Our 9 specialist agents will profile, clean, visualize, and model it with your approval at every gate."}
              </p>
            </div>

            {isReturningUser && (
              <Link
                href="/history"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] shadow-sm transition hover:border-[#2563EB] hover:text-[#2563EB]"
              >
                View all history
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </motion.div>

          {/* Returning User: Previous Datasets Grid */}
          {!loadingRuns && isReturningUser && (
            <section className="mb-12">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Continue where you left off
                </h2>
                <span className="font-mono text-[11px] text-[#64748B]">
                  Showing latest {Math.min(runs.length, 6)} runs
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {runs.slice(0, 6).map((run, idx) => {
                  const st = STAGE_STYLE[run.stage] || {
                    label: run.stage,
                    bg: "#F1F5F9",
                    fg: "#475569",
                  };
                  return (
                    <motion.article
                      key={run.run_id}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.05, duration: 0.35 }}
                      whileHover={{ y: -3 }}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_14px_34px_rgba(37,99,235,0.1)]"
                    >
                      <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#E11D48]" />
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            style={{ backgroundColor: st.bg, color: st.fg }}
                            className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold"
                          >
                            {st.label}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#94A3B8]">
                            <Clock className="h-3 w-3" />
                            {formatShortDate(run.updated_at)}
                          </span>
                        </div>
                        <h3 className="mt-3 truncate text-base font-semibold text-[#0F172A]">
                          {run.dataset_name}
                        </h3>
                        <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                          {run.row_count.toLocaleString()} rows · {run.column_count} cols
                        </p>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {run.has_dashboard && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#FFF1F2] px-2 py-0.5 font-mono text-[10px] font-medium text-[#E11D48]">
                              <BarChart3 className="h-3 w-3" />
                              Visual Explorer
                            </span>
                          )}
                          {run.has_automl && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#F5F3FF] px-2 py-0.5 font-mono text-[10px] font-medium text-[#7C3AED]">
                              <Cpu className="h-3 w-3" />
                              AutoML
                            </span>
                          )}
                          {run.has_tuning && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#F0FDFA] px-2 py-0.5 font-mono text-[10px] font-medium text-[#0D9488]">
                              <Sparkles className="h-3 w-3" />
                              Tuned
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-5 flex items-center justify-between border-t border-[#F1F5F9] pt-3.5">
                        {run.has_dashboard ? (
                          <Link
                            href={`/runs/${encodeURIComponent(run.run_id)}/dashboard`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                          >
                            Visual Explorer
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        ) : (
                          <span className="font-mono text-[10px] text-[#94A3B8]">
                            #{run.run_id}
                          </span>
                        )}
                        <Link
                          href={`/runs/${encodeURIComponent(run.run_id)}`}
                          className="rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#2563EB]"
                        >
                          Resume
                        </Link>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            </section>
          )}

          {/* New User: 3-Step Visual Onboarding Strip */}
          {!loadingRuns && !isReturningUser && (
            <section className="mb-10 grid gap-4 md:grid-cols-3">
              {[
                {
                  step: "01",
                  title: "Upload Any Messy File",
                  desc: "CSV, TSV, Excel, or JSON — BOMs, currency strings & disguised nulls handled automatically.",
                  icon: Upload,
                  color: "#2563EB",
                  soft: "#EEF2FF",
                },
                {
                  step: "02",
                  title: "Approve Gate 1 & Explore BI",
                  desc: "Review Gemini's Hybrid cleaning plan, then explore 20 dynamic Plotly charts & stats.",
                  icon: FlaskConical,
                  color: "#0D9488",
                  soft: "#F0FDFA",
                },
                {
                  step: "03",
                  title: "Train & Tune AutoML Models",
                  desc: "Describe your ML goal in plain English to run 12+ models, Optuna & download predict.py.",
                  icon: Bot,
                  color: "#7C3AED",
                  soft: "#F5F3FF",
                },
              ].map((card, i) => {
                const Icon = card.icon;
                return (
                  <motion.div
                    key={card.step}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.08 }}
                    className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span
                        style={{ backgroundColor: card.soft, color: card.color }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#94A3B8]">
                        {card.step}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#0F172A]">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                      {card.desc}
                    </p>
                  </motion.div>
                );
              })}
            </section>
          )}

          {/* Upload New Dataset Panel (Available to both New & Returning Users!) */}
          <section id="upload" className="scroll-mt-8">
            <div className="mb-4 flex items-center gap-2">
              <Database className="h-4 w-4 text-[#2563EB]" />
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {isReturningUser ? "Upload a new dataset" : "Start your first analysis"}
              </h2>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <UploadDropzone />
              </div>

              <div className="space-y-3 lg:col-span-4">
                {[
                  {
                    icon: ShieldCheck,
                    title: "3 Human Approval Gates",
                    desc: "Approve cleaning, ML framing & tuning before execution.",
                    bg: "bg-[#EEF2FF]/70 border-[#C7D2FE]",
                    iconColor: "text-[#2563EB]",
                  },
                  {
                    icon: BarChart3,
                    title: "Power BI–Style Canvas",
                    desc: "Cross-filter KPIs, 20 dynamic visuals & custom chart builder.",
                    bg: "bg-[#FFF1F2]/70 border-[#FECDD3]",
                    iconColor: "text-[#E11D48]",
                  },
                  {
                    icon: FileText,
                    title: "Verified Reports & .joblib",
                    desc: "Download grounded HTML/MD reports, trained models & predict.py.",
                    bg: "bg-[#F0FDFA]/70 border-[#99F6E4]",
                    iconColor: "text-[#0D9488]",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className={`flex items-start gap-3 rounded-2xl border p-4 ${item.bg}`}
                    >
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${item.iconColor}`} />
                      <div>
                        <p className="text-xs font-semibold text-[#0F172A]">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-[#475569]">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
