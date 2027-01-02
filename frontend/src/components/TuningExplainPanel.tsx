"use client";

import { useState } from "react";
import { motion } from "motion/react";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Code2,
  Download,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  getPredictScriptDownloadUrl,
  getTunedModelDownloadUrl,
  tuneAutoMlModel,
} from "@/lib/api";
import type { LeaderboardEntry, MlSpec, TuningResponse } from "@/lib/types";

interface TuningExplainPanelProps {
  runId: string;
  mlSpec: MlSpec;
  leaderboard: LeaderboardEntry[];
  onUpdated?: () => void;
}

export function TuningExplainPanel({
  runId,
  mlSpec,
  leaderboard,
  onUpdated,
}: TuningExplainPanelProps) {
  const [selectedKey, setSelectedKey] = useState(leaderboard[0]?.key || "");
  const [nTrials, setNTrials] = useState(12);
  const [allowClassWeight, setAllowClassWeight] = useState(true);
  const [tuning, setTuning] = useState(false);
  const [result, setResult] = useState<TuningResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (leaderboard.length === 0) {
    return null;
  }

  const isClustering = mlSpec.task_type === "clustering";
  const selectedEntry = leaderboard.find((m) => m.key === selectedKey);

  const handleTune = async () => {
    if (!selectedKey) return;
    setTuning(true);
    setError(null);
    try {
      const res = await tuneAutoMlModel(runId, {
        model_key: selectedKey,
        n_trials: nTrials,
        allow_class_weight: allowClassWeight,
        baseline_score: selectedEntry?.cv_score ?? null,
        ml_spec: mlSpec,
      });
      setResult(res);
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Optuna tuning failed.");
    } finally {
      setTuning(false);
    }
  };

  const maxImp = Math.max(
    ...(result?.results.feature_importance.map((f) => Math.max(0, f.importance)) || [0.001]),
    0.001
  );

  return (
    <div className="space-y-5">
      {/* HITL Gate 3 Controls */}
      <div className="rounded-2xl border border-desk-line bg-desk-tint/55 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-desk-action text-desk-on-action">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-desk-ink">
                HITL Gate 3 — Optuna Tuning &amp; Explainability (Agent 8)
              </h4>
              <p className="mt-0.5 text-xs text-desk-body">
                Tune regularization &amp; optional class balancing to reduce overfitting/imbalance,
                then inspect top predictive features and export a ready-to-run{" "}
                <code className="font-mono text-[11px]">predict.py</code> script.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-desk-panel px-2.5 py-0.5 font-mono text-[10px] font-semibold text-desk-accent">
            Slice 5
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs">
            <span className="mb-1 block font-mono text-[10px] uppercase text-desk-body">
              Model to Tune
            </span>
            <select
              value={selectedKey}
              onChange={(e) => setSelectedKey(e.target.value)}
              className="w-full rounded-lg border border-desk-line bg-desk-panel px-3 py-2 text-xs text-desk-ink"
            >
              {leaderboard.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.name} ({m.cv_score})
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs">
            <span className="mb-1 block font-mono text-[10px] uppercase text-desk-body">
              Optuna Trials ({nTrials})
            </span>
            <input
              type="range"
              min={6}
              max={30}
              step={2}
              value={nTrials}
              onChange={(e) => setNTrials(Number(e.target.value))}
              className="mt-2.5 w-full accent-desk-action"
            />
          </label>

          {isClustering ? (
            <div className="flex items-center rounded-lg border border-desk-line bg-desk-panel px-3.5 py-2 text-xs text-desk-accent">
              <span>
                <strong className="block text-[11px]">Optimizing Silhouette</strong>
                <span className="text-[10px] text-desk-body">
                  Tunes k / linkage / eps &amp; cluster separation
                </span>
              </span>
            </div>
          ) : (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-desk-line bg-desk-panel px-3.5 py-2 text-xs text-desk-ink">
              <input
                type="checkbox"
                checked={allowClassWeight}
                onChange={(e) => setAllowClassWeight(e.target.checked)}
                className="h-4 w-4 accent-desk-action"
              />
              <span>
                <strong className="block text-[11px]">Test class balancing</strong>
                <span className="text-[10px] text-desk-muted">
                  Mitigates imbalanced targets
                </span>
              </span>
            </label>
          )}

          <div className="flex items-end">
            <button
              type="button"
              disabled={tuning}
              onClick={() => void handleTune()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-desk-action px-4 py-2.5 text-xs font-medium text-desk-on-action shadow-sm transition hover:bg-desk-hover disabled:opacity-60"
            >
              {tuning ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Tuning {nTrials} trials…
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Tune &amp; Explain
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-desk-line bg-desk-warning px-4 py-3 text-sm text-desk-amber">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result?.results.quality_warning && <p role="status" className="rounded-xl bg-desk-warning p-4 text-sm text-desk-amber">{result.results.quality_warning}</p>}
      {/* Results: Before vs After + Best Params + Feature Importance + Downloads */}
      {result && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          {/* Before vs After Banner */}
          <div className="rounded-2xl border border-desk-line bg-desk-tint/70 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-desk-accent">
                  <TrendingUp className="h-4 w-4" />
                  <span>Before vs. After Tuning · {result.results.model_name}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <div>
                    <p className="font-mono text-[10px] uppercase text-desk-body">
                      Baseline CV
                    </p>
                    <p className="font-semibold tracking-tight text-3xl text-desk-body">
                      {result.results.baseline_score ?? "—"}
                    </p>
                  </div>
                  <span className="font-mono text-lg text-desk-muted">→</span>
                  <div>
                    <p className="font-mono text-[10px] uppercase text-desk-accent">
                      Tuned CV ({result.results.primary_metric})
                    </p>
                    <p className="font-semibold tracking-tight text-3xl text-desk-accent">
                      {result.results.tuned_cv_score}
                    </p>
                  </div>
                  {result.results.score_delta !== null && (
                    <span
                      className={`rounded-full px-3 py-1 font-mono text-xs font-semibold ${
                        result.results.improved
                          ? "bg-desk-action text-desk-on-action"
                          : "bg-desk-panel text-desk-body"
                      }`}
                    >
                      {result.results.score_delta >= 0 ? "+" : ""}
                      {result.results.score_delta}
                    </span>
                  )}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-desk-ink">
                  {result.insight.improvement_analysis}
                </p>
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-desk-line bg-desk-panel px-3 py-0.5 font-mono text-[10px] font-semibold text-desk-accent">
                  <CheckCircle2 className="h-3 w-3" />
                  Refit on all {result.results.refit_total_rows.toLocaleString()} rows
                  {result.results.class_weight_selected === "balanced"
                    ? " · class_weight='balanced'"
                    : ""}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={getTunedModelDownloadUrl(runId)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-desk-action px-4 py-2 text-xs font-medium text-desk-on-action shadow-sm transition hover:bg-desk-hover"
                >
                  <Download className="h-3.5 w-3.5" />
                  tuned_model.joblib
                </a>
                <a
                  href={getPredictScriptDownloadUrl(runId)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-desk-line bg-desk-panel px-4 py-2 text-xs font-medium text-desk-accent transition hover:bg-desk-tint"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  predict.py
                </a>
              </div>
            </div>

            {/* Best Params Chips */}
            <div className="mt-4 flex flex-wrap gap-1.5 border-t border-desk-line pt-3">
              {Object.entries(result.results.best_params).map(([k, v]) => (
                <code
                  key={k}
                  className="rounded-md border border-desk-line bg-desk-panel px-2.5 py-0.5 font-mono text-[10px] text-desk-accent"
                >
                  {k}={String(v)}
                </code>
              ))}
            </div>

            {result.results.cluster_sizes && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(result.results.cluster_sizes).map(([lbl, cnt]) => (
                  <span
                    key={lbl}
                    className="rounded-full border border-desk-line bg-desk-tint px-2.5 py-0.5 font-mono text-[10px] font-semibold text-desk-accent"
                  >
                    {lbl}: {cnt.toLocaleString()} rows
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Explainability Feature Importance Chart */}
          <div className="rounded-2xl border border-desk-line bg-desk-panel p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-desk-ink">
                <BarChart3 className="h-4 w-4 text-desk-accent" />
                <span>Top Predictive Drivers (Feature Importance)</span>
              </div>
              <span className="rounded-full bg-desk-inset px-2.5 py-0.5 font-mono text-[10px] text-desk-body">
                {result.results.explainability_method}
              </span>
            </div>

            <div className="space-y-2.5">
              {result.results.feature_importance.slice(0, 12).map((item, idx) => {
                const widthPct = Math.max(
                  2,
                  Math.round((Math.max(0, item.importance) / maxImp) * 100)
                );
                return (
                  <div key={item.feature} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <span className="col-span-4 truncate font-mono font-medium text-desk-ink sm:col-span-3">
                      {item.feature}
                    </span>
                    <div className="col-span-6 h-3 overflow-hidden rounded-full bg-desk-inset sm:col-span-7">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${widthPct}%` }}
                        transition={{ delay: idx * 0.04, duration: 0.45 }}
                        className="h-full rounded-full bg-desk-action"
                      />
                    </div>
                    <span className="col-span-2 text-right font-mono text-[11px] text-desk-body">
                      {item.importance.toFixed(4)}
                    </span>
                  </div>
                );
              })}
            </div>

            {result.insight.top_drivers_narrative.length > 0 && (
              <div className="mt-5 rounded-xl border border-desk-line bg-desk-inset p-4 text-xs text-desk-body">
                <p className="font-semibold text-desk-ink">Agent 8 Explanation</p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  {result.insight.top_drivers_narrative.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </div>
  );
}
