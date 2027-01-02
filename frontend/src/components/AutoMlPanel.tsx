"use client";

import { useRef, useState } from "react";
import { motion } from "motion/react";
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
  approveAutoMlSettings,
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
    if (!goal.trim() || framing || training) return;
    setFraming(true);
    setSpec(null);
    setError(null);
    setOutput(null);
    setLiveRows([]);
    setQueuedModels([]);
    setActiveModelKey(null);
    setSkippedMap({});
    try {
      const res = await frameAutoMlGoal(runId, goal.trim());
      setSpec({ ...res.ml_spec, confirmed: false, speed_preset: res.ml_spec.speed_preset || "balanced" });
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not frame ML problem.");
    } finally {
      setFraming(false);
    }
  };

  const handleTrain = async () => {
    if (!spec || framing || training) return;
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
      const approved = await approveAutoMlSettings(runId, spec);
      const res = await trainAutoMlModelsStream(runId, approved.ml_spec, (ev) => {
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
      <div className="rounded-2xl border border-desk-line bg-desk-tint/55 p-6">
        <div className="flex items-center gap-2 text-xs font-semibold text-desk-accent">
          <Bot className="h-4 w-4" />
          <span>AutoML · Prepare training settings</span>
        </div>
        <h3 className="mt-2 font-semibold tracking-tight text-2xl text-desk-ink">
          What do you want to predict or discover?
        </h3>
        <p className="mt-1 text-xs text-desk-body">
          Describe your goal in plain English. AutoML proposes the ML task,
          picks the target &amp; metric, flags leakage columns, and pauses at{" "}
          <strong>your approval</strong> before training any model.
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
            className="flex-1 rounded-xl border border-desk-line bg-desk-panel px-4 py-2.5 text-sm text-desk-ink shadow-sm focus:border-desk-action focus:outline-none"
          />
          <button
            type="button"
            disabled={!goal.trim() || framing || training}
            onClick={() => void handleFrame()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-desk-action px-5 py-2.5 text-sm font-medium text-desk-on-action shadow-sm transition hover:bg-desk-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {framing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Framing…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Prepare ML Settings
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
              className="rounded-full border border-desk-line bg-desk-panel px-3 py-1 text-[11px] text-desk-accent transition hover:bg-desk-tint"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-desk-line bg-desk-warning px-4 py-3 text-sm text-desk-amber">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Step 2: HITL Gate 2 Confirmation Card */}
      {spec && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-desk-line bg-desk-panel p-6 shadow-[0_6px_28px_rgba(180,83,9,0.05)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-desk-line pb-4">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-desk-warning text-desk-amber">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-desk-ink">
                  Review and approve training settings
                </h3>
                <p className="mt-0.5 text-xs text-desk-body">{spec.reasoning}</p>
              </div>
            </div>
            <span className="rounded-full bg-desk-warning px-2.5 py-0.5 font-mono text-[10px] font-semibold text-desk-amber">
              Anti-leakage CV
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs">
              <span className="mb-1 block font-mono text-[10px] uppercase text-desk-muted">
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
                className="w-full rounded-lg border border-desk-line bg-desk-inset px-3 py-2 text-xs text-desk-ink"
              >
                <option value="binary_cls">Binary Classification</option>
                <option value="multiclass_cls">Multiclass Classification</option>
                <option value="regression">Regression</option>
                <option value="clustering">Clustering</option>
              </select>
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-mono text-[10px] uppercase text-desk-muted">
                Target Column
              </span>
              <select
                disabled={spec.task_type === "clustering"}
                value={spec.target_column || ""}
                onChange={(e) =>
                  setSpec({ ...spec, target_column: e.target.value || null })
                }
                className="w-full rounded-lg border border-desk-line bg-desk-inset px-3 py-2 text-xs text-desk-ink disabled:opacity-50"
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
              <span className="mb-1 block font-mono text-[10px] uppercase text-desk-muted">
                Primary Metric
              </span>
              <select
                value={spec.metric}
                onChange={(e) => setSpec({ ...spec, metric: e.target.value })}
                className="w-full rounded-lg border border-desk-line bg-desk-inset px-3 py-2 text-xs text-desk-ink"
              >
                {METRIC_OPTIONS[spec.task_type].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-mono text-[10px] uppercase text-desk-muted">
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
                className="w-full rounded-lg border border-desk-line bg-desk-inset px-3 py-2 text-xs text-desk-ink"
              />
            </label>
          </div>

          <div className="mt-5">
            <p className="mb-2 font-mono text-[10px] uppercase text-desk-muted">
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
                        ? "border-desk-action bg-desk-tint/75"
                        : "border-desk-line bg-desk-inset hover:border-desk-line"
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold ${
                        selected ? "text-desk-accent" : "text-desk-ink"
                      }`}
                    >
                      {preset.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-desk-body">
                      {preset.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5">
            <p className="mb-2 font-mono text-[10px] uppercase text-desk-muted">
              Excluded Columns (click to toggle leakage / ID exclusions)
            </p>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-desk-line bg-desk-inset p-3">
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
                          ? "border-desk-line bg-desk-tint text-desk-amber line-through"
                          : "border-desk-line bg-desk-panel text-desk-body hover:border-desk-action"
                      }`}
                    >
                      {col}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-desk-line pt-4">
            <p className="text-xs text-desk-body">
              Fits imputers, scalers &amp; encoders strictly inside CV folds using{" "}
              <code className="font-mono text-[11px]">raw.parquet</code>.
            </p>
            <button
              type="button"
              disabled={training || framing}
              onClick={() => void handleTrain()}
              className="inline-flex items-center gap-2 rounded-lg bg-desk-action px-5 py-2.5 text-sm font-medium text-desk-on-action shadow-sm transition hover:bg-desk-hover disabled:opacity-60"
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
          className="space-y-4 rounded-2xl border border-desk-line bg-desk-tint/55 p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-desk-accent">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              {progressMsg}
            </span>
            <span className="rounded-full bg-desk-panel px-2.5 py-0.5 font-mono text-[11px] font-bold text-desk-accent">
              {progressPct}%
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-desk-panel shadow-inner">
            <motion.div
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className="h-full rounded-full bg-desk-action"
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-desk-line bg-desk-panel">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-desk-line bg-desk-inset font-mono text-[10px] uppercase tracking-wider text-desk-muted">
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
                <tbody className="divide-y divide-desk-line">
                  {queuedModels.map((m) => {
                    const done = liveRows.find((r) => r.key === m.key);
                    const isTraining = activeModelKey === m.key;
                    const skipReason = skippedMap[m.name];
                    return (
                      <tr
                        key={m.key}
                        className={
                          isTraining
                            ? "bg-desk-tint/45"
                            : done
                            ? "bg-desk-panel"
                            : "bg-desk-inset/60 text-desk-muted"
                        }
                      >
                        <td className="px-4 py-2.5 font-medium text-desk-ink">
                          {m.name}
                        </td>
                        <td className="px-3 py-2.5 text-desk-body">{m.family}</td>
                        <td className="px-3 py-2.5">
                          {done ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-desk-tint px-2 py-0.5 font-mono text-[10px] font-medium text-desk-accent">
                              <CheckCircle2 className="h-3 w-3" />
                              Done
                            </span>
                          ) : isTraining ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-desk-tint px-2 py-0.5 font-mono text-[10px] font-medium text-desk-accent">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              Training…
                            </span>
                          ) : skipReason ? (
                            <span
                              title={skipReason}
                              className="rounded-full bg-desk-inset px-2 py-0.5 font-mono text-[10px] text-desk-muted"
                            >
                              Skipped
                            </span>
                          ) : (
                            <span className="rounded-full bg-desk-inset px-2 py-0.5 font-mono text-[10px] text-desk-muted">
                              Queued
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-desk-accent">
                          {done ? done.cv_score : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-desk-body">
                          {done ? done.train_score : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-desk-muted">
                          {done ? `${done.fit_time_ms} ms` : "—"}
                        </td>
                        <td className="px-4 py-2.5">
                          {done ? (
                            <a
                              href={getModelDownloadUrl(runId, done.key)}
                              className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-desk-accent hover:underline"
                            >
                              <Download className="h-3 w-3" />
                              .joblib
                            </a>
                          ) : (
                            <span className="font-mono text-[10px] text-desk-muted">—</span>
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
      {output?.results.quality_warning && <p role="status" className="rounded-xl bg-desk-warning p-4 text-sm text-desk-amber">{output.results.quality_warning}</p>}
      {output && output.results.best_model && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          <div className="rounded-2xl border border-desk-line bg-desk-tint/75 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-desk-action text-desk-on-action shadow-sm">
                  <Trophy className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-desk-accent">
                    Best Model · {output.results.task_type}
                  </p>
                  <h3 className="font-semibold tracking-tight text-3xl text-desk-ink">
                    {output.results.best_model.name}
                  </h3>
                  <p className="mt-1 text-xs text-desk-body">
                    {output.explanation.winner_rationale}
                  </p>
                </div>
              </div>

              <a
                href={getModelDownloadUrl(runId, output.results.best_model.key)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-desk-action px-4 py-2 text-xs font-medium text-desk-on-action shadow-sm transition hover:bg-desk-hover"
              >
                <Download className="h-3.5 w-3.5" />
                Download .joblib
              </a>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-desk-ink">
              {output.explanation.summary}
            </p>
            {output.results.winner_refit_rows && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-desk-line bg-desk-panel px-3 py-1 font-mono text-[10px] font-semibold text-desk-accent">
                <CheckCircle2 className="h-3 w-3" />
                Winner refit on {output.results.winner_refit_rows.toLocaleString()} rows
                {output.results.total_available_rows
                  ? ` / ${output.results.total_available_rows.toLocaleString()} total`
                  : ""}
              </p>
            )}
          </div>

          {output.results.elbow_curve && output.results.elbow_curve.length > 0 && (
            <div className="rounded-2xl border border-desk-line bg-desk-tint/55 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-desk-ink">
                    Elbow Method — Automatic Top-3 <code className="font-mono">k</code> Selection
                  </h4>
                  <p className="mt-0.5 text-xs text-desk-body">
                    Agent swept <code className="font-mono">k=2..10</code> using inertia curvature and automatically evaluated Silhouette Scores for the 3 best candidates.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(output.results.elbow_k_values || []).map((kVal, idx) => (
                    <span
                      key={kVal}
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                        idx === 0
                          ? "bg-desk-action text-desk-on-action"
                          : "border border-desk-line bg-desk-panel text-desk-accent"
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
                              ? "bg-desk-action"
                              : "bg-desk-blue"
                          }`}
                        />
                        <span
                          className={`font-mono text-[10px] ${
                            pt.selected
                              ? "font-bold text-desk-accent"
                              : "text-desk-body"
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

          <div className="overflow-hidden rounded-2xl border border-desk-line bg-desk-panel">
            <div className="border-b border-desk-line px-6 py-4">
              <h4 className="text-sm font-semibold text-desk-ink">
                Cross-Validation Model Leaderboard ({output.results.rows_used.toLocaleString()} rows)
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-desk-line bg-desk-inset font-mono text-[10px] uppercase tracking-wider text-desk-muted">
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
                <tbody className="divide-y divide-desk-line">
                  {output.results.leaderboard.map((m, idx) => (
                    <tr key={m.key} className="hover:bg-desk-inset">
                      <td className="px-5 py-3 font-mono font-semibold text-desk-ink">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3 font-medium text-desk-ink">
                        {m.name}
                        {idx === 0 && (
                          <CheckCircle2 className="ml-1.5 inline h-3.5 w-3.5 text-desk-accent" />
                        )}
                      </td>
                      <td className="px-4 py-3 text-desk-body">{m.family}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-desk-accent">
                        {m.cv_score}
                      </td>
                      <td className="px-4 py-3 font-mono text-desk-body">
                        {m.train_score}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                            m.overfitting_warning
                              ? "bg-desk-warning text-desk-amber"
                              : "bg-desk-inset text-desk-body"
                          }`}
                        >
                          {m.overfit_gap}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-desk-muted">
                        {m.fit_time_ms} ms
                      </td>
                      <td className="px-5 py-3">
                        <a
                          href={getModelDownloadUrl(runId, m.key)}
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-desk-accent hover:underline"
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
            <div className="rounded-2xl border border-desk-line bg-desk-warning/55 p-5 text-xs text-desk-amber">
              <p className="font-semibold">Overfitting &amp; Stability Notes</p>
              <ul className="mt-2 list-disc space-y-1 pl-4">
                {output.explanation.overfitting_notes.map((n, idx) => (
                  <li key={idx}>{n}</li>
                ))}
              </ul>
            </div>
          )}

          {output.results.skipped_models.length > 0 && (
            <div className="rounded-2xl border border-desk-line bg-desk-inset p-4 text-xs text-desk-body">
              <p className="font-semibold text-desk-ink">
                Skipped Models ({output.results.skipped_models.length})
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                {output.results.skipped_models.map((s, idx) => (
                  <li key={idx}>
                    <span className="font-medium text-desk-ink">{s.model}:</span>{" "}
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
