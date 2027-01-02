"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  ChartSpline,
  Database,
  SlidersHorizontal,
  Workflow,
} from "lucide-react";

import "./home.css";
import { useAuth } from "@/components/AuthContext";
import { Navbar } from "@/components/Navbar";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";

import { UploadDropzone } from "@/components/UploadDropzone";
import { WorkspaceSidebar } from "@/components/WorkspaceSidebar";
import { listRuns } from "@/lib/api";
import type { RunHistoryItem } from "@/lib/types";

const stages: Record<string, string> = {
  report_ready: "Report ready",
  cleaned: "Cleaned",
  awaiting_cleaning_approval: "Review cleaning",
  profiled: "Profiled",
};
const guide = [
  {
    icon: SlidersHorizontal,
    title: "Review the cleaning plan",
    body: "Check missing values and approve the suggested fixes.",
  },
  {
    icon: ChartSpline,
    title: "Explore your results",
    body: "Filter charts, inspect patterns and open your report.",
  },
  {
    icon: Workflow,
    title: "Compare models",
    body: "Choose a prediction goal and compare model scores.",
  },
];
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

  const [failed, setFailed] = useState(false);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (authLoading) return;
    let active = true;
    listRuns()
      .then((res) => {
        if (active) {
          setRuns(res.runs || []);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      })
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
    <div className="studio-shell studio-home flex min-h-screen">
      <ScrollProgressBar />
      <WorkspaceSidebar />
      <div className="min-w-0 flex-1">
        <div className="lg:hidden">
          <Navbar />
        </div>
        <main className="mx-auto max-w-[1400px] px-5 pb-16 sm:px-10 xl:px-14">
          <section className="studio-intro">
            <div className="min-w-0">
              <div className="studio-label">
                <span />
                Analysis workspace
              </div>
              <h1>
                {[
                  isReturningUser ? "Welcome back," : "Welcome,",
                  firstName + ".",
                ].map((line, i) => (
                  <span className="block overflow-hidden" key={i}>
                    <motion.span
                      className="block"
                      initial={{ y: reduced ? 0 : "105%" }}
                      animate={{ y: 0 }}
                      transition={{
                        delay: 0.45 + i * 0.1,
                        duration: 0.74,
                        ease: [0.2, 0.8, 0.2, 1],
                      }}
                    >
                      {line}
                    </motion.span>
                  </span>
                ))}
              </h1>
              <p>
                {isReturningUser
                  ? "Resume a dataset or start a new analysis."
                  : "Upload a dataset to start your first analysis."}
              </p>
            </div>
            <div className="run-summary">
              <h2>
                {loadingRuns
                  ? "Loading datasets"
                  : failed
                    ? "Dataset history unavailable"
                    : runs.length
                      ? "Saved analyses"
                      : "Your first analysis"}
              </h2>
              {!loadingRuns &&
                !failed &&
                (runs.length ? (
                  (
                    [
                      ["Datasets", runs.length],
                      [
                        "Dashboards",
                        runs.filter((r) => r.has_dashboard).length,
                      ],
                      ["AutoML runs", runs.filter((r) => r.has_automl).length],
                    ] as const
                  ).map(([name, value], i) => (
                    <div key={name}>
                      <p>
                        {name}
                        <b>{value}</b>
                      </p>
                      <div>
                        <motion.span
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: value / runs.length }}
                          transition={{
                            duration: 0.75,
                            delay: 0.35 + i * 0.11,
                          }}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <a className="studio-link" href="#upload">
                    Choose a dataset <ArrowUpRight size={18} />
                  </a>
                ))}
            </div>
          </section>
          <div className="grid items-start gap-7 xl:grid-cols-2">
            <section id="upload" className="min-w-0 scroll-mt-6">
              <h2>New analysis</h2>
              <UploadDropzone />
            </section>
            <section className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h2>
                  {isReturningUser || loadingRuns || failed
                    ? "Recent datasets"
                    : "What happens next"}
                </h2>
                {(isReturningUser || failed) && (
                  <Link className="studio-link" href="/history">
                    View all <ArrowUpRight size={15} />
                  </Link>
                )}
              </div>
              <div className="studio-list">
                {loadingRuns ? (
                  <p role="status" className="p-6 animate-pulse">
                    Loading datasets...
                  </p>
                ) : failed ? (
                  <p role="alert" className="p-6">
                    Unable to load recent datasets. Try opening your history.
                  </p>
                ) : isReturningUser ? (
                  runs.slice(0, 6).map((run, i) => {
                    const url = "/runs/" + encodeURIComponent(run.run_id);
                    return (
                      <motion.article
                        key={run.run_id}
                        initial={{ opacity: 0, x: 16 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: i * 0.07 }}
                      >
                        <Database size={19} />
                        <div className="min-w-0 flex-1">
                          <Link
                            href={url}
                            className="block truncate font-medium hover:underline"
                            title={run.dataset_name}
                          >
                            {run.dataset_name}
                          </Link>
                          <p>
                            {run.row_count.toLocaleString()} rows &middot;{" "}
                            {run.column_count} columns &middot;{" "}
                            {formatShortDate(run.updated_at)}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-desk-accent">
                            {stages[run.stage] ||
                              run.stage.replaceAll("_", " ")}
                            {run.has_automl && <span>AutoML</span>}
                            {run.has_tuning && <span>Tuned</span>}
                            {run.has_dashboard && (
                              <Link
                                className="studio-link"
                                href={url + "/dashboard"}
                              >
                                Visual Explorer
                              </Link>
                            )}
                          </div>
                        </div>
                        <Link
                          href={url}
                          aria-label={"Resume " + run.dataset_name}
                          className="studio-resume"
                        >
                          <ArrowUpRight size={18} />
                        </Link>
                      </motion.article>
                    );
                  })
                ) : (
                  guide.map(({ icon: Icon, title, body }, i) => (
                    <motion.article
                      key={title}
                      initial={{ opacity: 0, y: 18 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: 0.45 + i * 0.13 }}
                    >
                      <Icon size={22} />
                      <div>
                        <h3>{title}</h3>
                        <p>{body}</p>
                      </div>
                    </motion.article>
                  ))
                )}
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
