"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  ShieldAlert,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  frameAutoMlGoal,
  getModelDownloadUrl,
  trainAutoMlModelsStream,
} from "@/lib/api";
import type {
  AutoMlResponse,
  LeaderboardEntry,
  MlSpec,
  MlSpeedPreset,
  MlTaskType,
} from "@/lib/types";
import { TuningExplainPanel } from "./TuningExplainPanel";

interface AutoMlPanelProps {
  runId: string;
  columns: string[];
  onUpdated?: () => void;
}

const METRIC_OPTIONS: Record<MlTaskType, string[]> = {
  binary_cls: ["f1", "roc_auc", "accuracy", "precision", "recall"],
  multiclass_cls: ["f1_macro", "accuracy"],
  regression: ["rmse", "mae", "r2"],
  clustering: ["silhouette"],
};

const GOAL_EXAMPLES = [
  "Predict customer churn",
  "Estimate numeric revenue or price",
  "Segment records into natural clusters",
];

export function AutoMlPanel({ runId, columns, onUpdated }: AutoMlPanelProps) {
  const [goal, setGoal] = useState("");
  const [framing, setFraming] = useState(false);
  const [training, setTraining] = useState(false);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const [spec, setSpec] = useState<MlSpec | null>(null);
  const [output, setOutput] = useState<AutoMlResponse | null>(null);
  const [liveRows, setLiveRows] = useState<LeaderboardEntry[]>([]);
  const [queuedModels, setQueuedModels] = useState<
    { key: string; name: string; family: string }[]
  >([]);
  const [activeModelKey, setActiveModelKey] = useState<string | null>(null);
  const [skippedMap, setSkippedMap] = useState<Record<string, string>>({});
  const [progressMsg, setProgressMsg] = useState<string>("");
  const [progressPct, setProgressPct] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const handleFrame = async () => {
    if (!goal.trim()) return;
    setFraming(true);
    setError(null);
    setOutput(null);
    setLiveRows([]);
    setQueuedModels([]);
    setActiveModelKey(null);
    setSkippedMap({});
    try {
      const res = await frameAutoMlGoal(runId, goal.trim());
      setSpec({ ...res.ml_spec, speed_preset: res.ml_spec.speed_preset || "balanced" });
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not frame ML problem.");
    } finally {
      setFraming(false);
    }
  };

  const handleTrain = async () => {
    if (!spec) return;
    setTraining(true);
    setError(null);
    setOutput(null);
    setLiveRows([]);
    setQueuedModels([]);
    setActiveModelKey(null);
    setSkippedMap({});
    setProgressPct(5);
    setProgressMsg("Starting leak-free AutoML pipeline…");
    setTimeout(() => {
      progressRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
    try {
      const res = await trainAutoMlModelsStream(runId, spec, (ev) => {
        if (ev.type === "start") {
          if (ev.models) setQueuedModels(ev.models);
          setProgressMsg(
            `Preparing ${ev.total_models} models on ${(ev.cv_rows || 0).toLocaleString()} rows (${ev.preset} preset)…`
          );
          setProgressPct(8);
        } else if (ev.type === "fold_prep") {
          setProgressMsg(ev.message || "Preparing CV folds once…");
          setProgressPct(15);
        } else if (ev.type === "model_started") {
          setActiveModelKey(ev.key || null);
          const startPct =
            ev.total && ev.index
              ? 15 + Math.round(((ev.index - 1) / ev.total) * 72)
              : 25;
          setProgressPct(startPct);
          setProgressMsg(
            `Training ${ev.index}/${ev.total}: ${ev.name}…`
          );
        } else if (ev.type === "model_done" && ev.entry) {
          setLiveRows((prev) => [...prev, ev.entry!]);
          setActiveModelKey(null);
          const pct =
            ev.total && ev.index ? 15 + Math.round((ev.index / ev.total) * 72) : 55;
          setProgressPct(pct);
          setProgressMsg(
            `Completed ${ev.index}/${ev.total}: ${ev.entry.name} (${ev.entry.cv_score} ${ev.entry.primary_metric})`
          );
        } else if (ev.type === "model_skipped") {
          setActiveModelKey(null);
          if (ev.model) {
            setSkippedMap((prev) => ({
              ...prev,
              [ev.model!]: ev.reason || "Skipped",
            }));
          }
          const pct =
            ev.total && ev.index ? 15 + Math.round((ev.index / ev.total) * 72) : 55;
          setProgressPct(pct);
          setProgressMsg(`Skipped ${ev.model} (${ev.index}/${ev.total})`);
        } else if (ev.type === "refitting_winner") {
          setActiveModelKey(null);
          setProgressPct(92);
          setProgressMsg(
            `Refitting winning model (${ev.model}) on ${(ev.rows || 0).toLocaleString()} rows (100% of dataset)…`
          );
        } else if (ev.type === "complete") {
          setActiveModelKey(null);
          setProgressPct(100);
          setProgressMsg("All models complete!");
        }
      });
      if (res) setOutput(res);
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "AutoML training failed.");
    } finally {
      setActiveModelKey(null);
      setTraining(false);
    }
  };

  const toggleExcluded = (col: string) => {
    if (!spec) return;
    const exists = spec.excluded_columns.includes(col);
    const next = exists
      ? spec.excluded_columns.filter((c) => c !== col)
      : [...spec.excluded_columns, col];
    setSpec({ ...spec, excluded_columns: next });
  };

  return (
    <div className="space-y-6">
      {/* Step 1: Plain-English Intent Card */}
      <div className="rounded-2xl border border-[#D8C6FC] bg-[#F3EEFF]/55 p-6">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#6D28D9]">
          <Bot className="h-4 w-4" />
          <span>Agent 6 · Conversational AutoML Framing</span>
        </div>
        <h3 className="mt-2 font-serif text-2xl text-[#18181B]">
          What do you want to predict or discover?
        </h3>
        <p className="mt-1 text-xs text-[#52525B]">
          Describe your goal in plain English. Agent 6 classifies the ML task,
          picks the target &amp; metric, flags leakage columns, and pauses at{" "}
          <strong>HITL Gate 2</strong> before training any model.
        </p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleFrame();
            }}
            placeholder="e.g., Predict whether a patient will be readmitted..."
            className="flex-1 rounded-xl border border-[#D4D2C9] bg-white px-4 py-2.5 text-sm text-[#18181B] shadow-sm focus:border-[#7C3AED] focus:outline-none"
          />
          <button
            type="button"
            disabled={!goal.trim() || framing}
            onClick={() => void handleFrame()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {framing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Framing…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Frame ML Task
              </>
            )}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {GOAL_EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setGoal(ex)}
              className="rounded-full border border-[#D8C6FC] bg-white px-3 py-1 text-[11px] text-[#5B21B6] transition hover:bg-[#F3EEFF]"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#F5D0A9] bg-[#FFF8EB] px-4 py-3 text-sm text-[#92400E]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Step 2: HITL Gate 2 Confirmation Card */}
      {spec && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-[#E8D5B0] bg-white p-6 shadow-[0_6px_28px_rgba(180,83,9,0.05)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFECE4] pb-4">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-[#FEF4DD] text-[#B45309]">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#18181B]">
                  HITL Gate 2 — Confirm ML Specification
                </h3>
                <p className="mt-0.5 text-xs text-[#52525B]">{spec.reasoning}</p>
              </div>
            </div>
            <span className="rounded-full bg-[#FEF4DD] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#92400E]">
              Anti-leakage CV
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#71717A]">
                Task Type
              </span>
              <select
                value={spec.task_type}
                onChange={(e) => {
                  const nextTask = e.target.value as MlTaskType;
                  setSpec({
                    ...spec,
                    task_type: nextTask,
                    metric: METRIC_OPTIONS[nextTask][0],
                    target_column: nextTask === "clustering" ? null : spec.target_column || columns[0],
                  });
                }}
                className="w-full rounded-lg border border-[#D4D2C9] bg-[#FAF9F7] px-3 py-2 text-xs text-[#18181B]"
              >
                <option value="binary_cls">Binary Classification</option>
                <option value="multiclass_cls">Multiclass Classification</option>
                <option value="regression">Regression</option>
                <option value="clustering">Clustering</option>
              </select>
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#71717A]">
                Target Column
              </span>
              <select
                disabled={spec.task_type === "clustering"}
                value={spec.target_column || ""}
                onChange={(e) =>
                  setSpec({ ...spec, target_column: e.target.value || null })
                }
                className="w-full rounded-lg border border-[#D4D2C9] bg-[#FAF9F7] px-3 py-2 text-xs text-[#18181B] disabled:opacity-50"
              >
                {spec.task_type === "clustering" ? (
                  <option value="">None (unsupervised)</option>
                ) : (
                  columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))
                )}
              </select>
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#71717A]">
                Primary Metric
              </span>
              <select
                value={spec.metric}
                onChange={(e) => setSpec({ ...spec, metric: e.target.value })}
                className="w-full rounded-lg border border-[#D4D2C9] bg-[#FAF9F7] px-3 py-2 text-xs text-[#18181B]"
              >
                {METRIC_OPTIONS[spec.task_type].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-mono text-[10px] uppercase text-[#71717A]">
                CV Folds
              </span>
              <input
                type="number"
                min={2}
                max={10}
                value={spec.cv_folds}
                onChange={(e) =>
                  setSpec({ ...spec, cv_folds: Math.min(10, Math.max(2, Number(e.target.value) || 5)) })
                }
                className="w-full rounded-lg border border-[#D4D2C9] bg-[#FAF9F7] px-3 py-2 text-xs text-[#18181B]"
              />
            </label>
          </div>

          <div className="mt-5">
            <p className="mb-2 font-mono text-[10px] uppercase text-[#71717A]">
              Speed Preset
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  {
                    id: "fast",
                    label: "Fast",
                    desc: "Quick screen (4k rows, 3 folds)",
                  },
                  {
                    id: "balanced",
                    label: "Balanced",
                    desc: "8k CV screen + refit winner on 100% rows",
                  },
                  {
                    id: "thorough",
                    label: "Thorough",
                    desc: "20k CV (5 folds) + refit winner on 100% rows",
                  },
                ] as { id: MlSpeedPreset; label: string; desc: string }[]
              ).map((preset) => {
                const selected = (spec.speed_preset || "balanced") === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setSpec({ ...spec, speed_preset: preset.id })
                    }
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                      selected
                        ? "border-[#0F5132] bg-[#E6F5EE]/75"
                        : "border-[#E4E2DA] bg-[#FAF9F7] hover:border-[#0F766E]"
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold ${
                        selected ? "text-[#0F5132]" : "text-[#18181B]"
                      }`}
                    >
                      {preset.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#52525B]">
                      {preset.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5">
            <p className="mb-2 font-mono text-[10px] uppercase text-[#71717A]">
              Excluded Columns (click to toggle leakage / ID exclusions)
            </p>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-[#EFECE4] bg-[#FAF9F7] p-3">
              {columns
                .filter((c) => c !== spec.target_column)
                .map((col) => {
                  const excluded = spec.excluded_columns.includes(col);
                  return (
                    <button
                      key={col}
                      type="button"
                      onClick={() => toggleExcluded(col)}
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition ${
                        excluded
                          ? "border-[#F4C6B7] bg-[#FDEFEA] text-[#9A3412] line-through"
                          : "border-[#E4E2DA] bg-white text-[#52525B] hover:border-[#0F5132]"
                      }`}
                    >
                      {col}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE4] pt-4">
            <p className="text-xs text-[#52525B]">
              Fits imputers, scalers &amp; encoders strictly inside CV folds using{" "}
              <code className="font-mono text-[11px]">raw.parquet</code>.
            </p>
            <button
              type="button"
              disabled={training}
              onClick={() => void handleTrain()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F5132] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#0B3D27] disabled:opacity-60"
            >
              {training ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Training model zoo…
                </>
              ) : (
                <>
                  <Cpu className="h-4 w-4" />
                  Confirm &amp; Train Models
                </>
              )}
            </button>
          </div>
        </motion.div>
      )}

      {/* Live Streaming Progress & Real-Time Leaderboard Table */}
      {training && (
        <motion.div
          ref={progressRef}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-4 rounded-2xl border border-[#BFD4FF] bg-[#EAF1FF]/55 p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#1D4ED8]">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              {progressMsg}
            </span>
            <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1D4ED8]">
              {progressPct}%
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-white shadow-inner">
            <motion.div
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className="h-full rounded-full bg-gradient-to-r from-[#0F5132] via-[#0F766E] to-[#1D4ED8]"
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-[#D8E5FC] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EFECE4] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                  <tr>
                    <th className="px-4 py-2.5">Model</th>
                    <th className="px-3 py-2.5">Family</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">CV ({spec?.metric || "score"})</th>
                    <th className="px-3 py-2.5">Train</th>
                    <th className="px-3 py-2.5">Time</th>
                    <th className="px-4 py-2.5">Artifact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EA]">
                  {queuedModels.map((m) => {
                    const done = liveRows.find((r) => r.key === m.key);
                    const isTraining = activeModelKey === m.key;
                    const skipReason = skippedMap[m.name];
                    return (
                      <tr
                        key={m.key}
                        className={
                          isTraining
                            ? "bg-[#EAF1FF]/45"
                            : done
                            ? "bg-white"
                            : "bg-[#FAF9F7]/60 text-[#71717A]"
                        }
                      >
                        <td className="px-4 py-2.5 font-medium text-[#18181B]">
                          {m.name}
                        </td>
                        <td className="px-3 py-2.5 text-[#52525B]">{m.family}</td>
                        <td className="px-3 py-2.5">
                          {done ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F5EE] px-2 py-0.5 font-mono text-[10px] font-medium text-[#0F5132]">
                              <CheckCircle2 className="h-3 w-3" />
                              Done
                            </span>
                          ) : isTraining ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF1FF] px-2 py-0.5 font-mono text-[10px] font-medium text-[#1D4ED8]">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              Training…
                            </span>
                          ) : skipReason ? (
                            <span
                              title={skipReason}
                              className="rounded-full bg-[#F4F3EF] px-2 py-0.5 font-mono text-[10px] text-[#71717A]"
                            >
                              Skipped
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#F4F3EF] px-2 py-0.5 font-mono text-[10px] text-[#71717A]">
                              Queued
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-[#0F5132]">
                          {done ? done.cv_score : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[#52525B]">
                          {done ? done.train_score : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[#71717A]">
                          {done ? `${done.fit_time_ms} ms` : "—"}
                        </td>
                        <td className="px-4 py-2.5">
                          {done ? (
                            <a
                              href={getModelDownloadUrl(runId, done.key)}
                              className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#1D4ED8] hover:underline"
                            >
                              <Download className="h-3 w-3" />
                              .joblib
                            </a>
                          ) : (
                            <span className="font-mono text-[10px] text-[#A1A1AA]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      )}

      {/* Step 3: Winner Banner & Leaderboard */}
      {output && output.results.best_model && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          <div className="rounded-2xl border border-[#B7DFCA] bg-[#E6F5EE]/75 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F5132] text-white shadow-sm">
                  <Trophy className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F5132]">
                    Best Model · {output.results.task_type}
                  </p>
                  <h3 className="font-serif text-3xl text-[#18181B]">
                    {output.results.best_model.name}
                  </h3>
                  <p className="mt-1 text-xs text-[#52525B]">
                    {output.explanation.winner_rationale}
                  </p>
                </div>
              </div>

              <a
                href={getModelDownloadUrl(runId, output.results.best_model.key)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F5132] px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#0B3D27]"
              >
                <Download className="h-3.5 w-3.5" />
                Download .joblib
              </a>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-[#18181B]">
              {output.explanation.summary}
            </p>
            {output.results.winner_refit_rows && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#B7DFCA] bg-white px-3 py-1 font-mono text-[10px] font-semibold text-[#0F5132]">
                <CheckCircle2 className="h-3 w-3" />
                Winner refit on {output.results.winner_refit_rows.toLocaleString()} rows
                {output.results.total_available_rows
                  ? ` / ${output.results.total_available_rows.toLocaleString()} total`
                  : ""}
              </p>
            )}
          </div>

          {output.results.elbow_curve && output.results.elbow_curve.length > 0 && (
            <div className="rounded-2xl border border-[#BFD4FF] bg-[#EAF1FF]/55 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[#18181B]">
                    Elbow Method — Automatic Top-3 <code className="font-mono">k</code> Selection
                  </h4>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    Agent swept <code className="font-mono">k=2..10</code> using inertia curvature and automatically evaluated Silhouette Scores for the 3 best candidates.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(output.results.elbow_k_values || []).map((kVal, idx) => (
                    <span
                      key={kVal}
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                        idx === 0
                          ? "bg-[#0F5132] text-white"
                          : "border border-[#BFD4FF] bg-white text-[#1D4ED8]"
                      }`}
                    >
                      k={kVal} {idx === 0 ? "(#1 elbow)" : ""}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex h-28 items-end gap-2">
                {(() => {
                  const curve = output.results.elbow_curve || [];
                  const maxInertia = Math.max(
                    ...curve.map((p) => p.inertia || 0),
                    1
                  );
                  return curve.map((pt) => {
                    const hPct = Math.max(
                      12,
                      Math.round(((pt.inertia || 0) / maxInertia) * 100)
                    );
                    return (
                      <div
                        key={pt.k}
                        className="flex flex-1 flex-col items-center gap-1"
                        title={`k=${pt.k} · inertia=${pt.inertia} · elbow_dist=${pt.elbow_distance}`}
                      >
                        <div
                          style={{ height: `${hPct}%` }}
                          className={`w-full rounded-t-md transition-all ${
                            pt.selected
                              ? "bg-[#0F5132]"
                              : "bg-[#93C5FD]"
                          }`}
                        />
                        <span
                          className={`font-mono text-[10px] ${
                            pt.selected
                              ? "font-bold text-[#0F5132]"
                              : "text-[#52525B]"
                          }`}
                        >
                          {pt.k}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-[#E4E2DA] bg-white">
            <div className="border-b border-[#EFECE4] px-6 py-4">
              <h4 className="text-sm font-semibold text-[#18181B]">
                Cross-Validation Model Leaderboard ({output.results.rows_used.toLocaleString()} rows)
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EFECE4] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                  <tr>
                    <th className="px-5 py-3">Rank</th>
                    <th className="px-4 py-3">Model</th>
                    <th className="px-4 py-3">Family</th>
                    <th className="px-4 py-3">CV ({output.results.primary_metric})</th>
                    <th className="px-4 py-3">Train</th>
                    <th className="px-4 py-3">Overfit Gap</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-5 py-3">Artifact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EA]">
                  {output.results.leaderboard.map((m, idx) => (
                    <tr key={m.key} className="hover:bg-[#FAF9F7]">
                      <td className="px-5 py-3 font-mono font-semibold text-[#18181B]">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#18181B]">
                        {m.name}
                        {idx === 0 && (
                          <CheckCircle2 className="ml-1.5 inline h-3.5 w-3.5 text-[#0F5132]" />
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#52525B]">{m.family}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-[#0F5132]">
                        {m.cv_score}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#52525B]">
                        {m.train_score}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                            m.overfitting_warning
                              ? "bg-[#FEF4DD] text-[#92400E]"
                              : "bg-[#F4F3EF] text-[#52525B]"
                          }`}
                        >
                          {m.overfit_gap}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[#71717A]">
                        {m.fit_time_ms} ms
                      </td>
                      <td className="px-5 py-3">
                        <a
                          href={getModelDownloadUrl(runId, m.key)}
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#1D4ED8] hover:underline"
                        >
                          <Download className="h-3 w-3" />
                          .joblib
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {output.explanation.overfitting_notes.length > 0 && (
            <div className="rounded-2xl border border-[#F6D99A] bg-[#FEF4DD]/55 p-5 text-xs text-[#92400E]">
              <p className="font-semibold">Overfitting &amp; Stability Notes</p>
              <ul className="mt-2 list-disc space-y-1 pl-4">
                {output.explanation.overfitting_notes.map((n, idx) => (
                  <li key={idx}>{n}</li>
                ))}
              </ul>
            </div>
          )}

          {output.results.skipped_models.length > 0 && (
            <div className="rounded-2xl border border-[#E4E2DA] bg-[#FAF9F7] p-4 text-xs text-[#52525B]">
              <p className="font-semibold text-[#18181B]">
                Skipped Models ({output.results.skipped_models.length})
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                {output.results.skipped_models.map((s, idx) => (
                  <li key={idx}>
                    <span className="font-medium text-[#18181B]">{s.model}:</span>{" "}
                    {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Slice 5: HITL Gate 3 — Optuna Tuning & Explainability */}
          <TuningExplainPanel
            runId={runId}
            mlSpec={output.ml_spec}
            leaderboard={output.results.leaderboard}
            onUpdated={onUpdated}
          />
        </motion.div>
      )}
    </div>
  );
}
