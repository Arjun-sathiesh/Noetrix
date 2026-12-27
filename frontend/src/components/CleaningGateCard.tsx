"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Loader2,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import type { CleaningOperation } from "@/lib/types";

interface CleaningGateCardProps {
  operations: CleaningOperation[];
  summary?: string | null;
  disabled?: boolean;
  onApprove: (ops: CleaningOperation[]) => Promise<void>;
}

const ACTION_LABELS: Record<string, string> = {
  drop_duplicates: "Drop duplicates",
  standardize_nulls: "Standardize nulls",
  replace_inf_with_nan: "Replace ∞ with NaN",
  normalize_strings: "Trim whitespace",
  normalize_case: "Normalize case",
  cast_numeric: "Parse as numeric",
  cast_datetime: "Parse as datetime",
  drop_column: "Drop column",
  impute_numeric_mean: "Impute (mean)",
  impute_numeric_median: "Impute (median)",
  impute_numeric_zero: "Impute (zero)",
  impute_categorical_mode: "Impute (mode)",
  impute_categorical_unknown: "Impute ('Unknown')",
  clip_outliers_iqr: "Clip outliers (IQR)",
};

export function CleaningGateCard({
  operations,
  summary,
  disabled = false,
  onApprove,
}: CleaningGateCardProps) {
  const [ops, setOps] = useState<CleaningOperation[]>(operations);
  const [submitting, setSubmitting] = useState(false);

  const approvedCount = ops.filter((o) => o.approved).length;

  const toggleOp = (id: string) => {
    setOps((prev) =>
      prev.map((op) => (op.id === id ? { ...op, approved: !op.approved } : op))
    );
  };

  const setAll = (approved: boolean) => {
    setOps((prev) => prev.map((op) => ({ ...op, approved })));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onApprove(ops);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#E8D5B0] bg-white shadow-[0_6px_28px_rgba(180,83,9,0.06)]">
      {/* Gate Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#EFECE4] px-6 py-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309]">
            <ShieldAlert className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-[#18181B]">
                HITL Gate 1 — Approve Cleaning Plan
              </h3>
              <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#92400E]">
                {approvedCount}/{ops.length} selected
              </span>
            </div>
            <p className="mt-1 text-xs text-[#52525B]">
              {summary ||
                "Review each proposed transformation. Disabled steps will be skipped and logged."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            disabled={disabled || submitting}
            onClick={() => setAll(true)}
            className="rounded-md border border-[#E4E2DA] bg-[#FAF9F7] px-2.5 py-1.5 font-medium text-[#18181B] transition hover:bg-[#EFECE4] disabled:opacity-50"
          >
            Approve all
          </button>
          <button
            type="button"
            disabled={disabled || submitting}
            onClick={() => setAll(false)}
            className="rounded-md border border-[#E4E2DA] bg-white px-2.5 py-1.5 font-medium text-[#52525B] transition hover:bg-[#F4F3EF] disabled:opacity-50"
          >
            Skip all
          </button>
        </div>
      </div>

      {/* Operations List */}
      {ops.length === 0 ? (
        <div className="px-6 py-10 text-center text-sm text-[#52525B]">
          <SlidersHorizontal className="mx-auto mb-2 h-5 w-5 text-[#A1A1AA]" />
          No cleaning operations were needed for this dataset.
        </div>
      ) : (
        <ul className="divide-y divide-[#F0EEE8]">
          {ops.map((op, index) => (
            <motion.li
              key={op.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.025 }}
              className={`flex items-start justify-between gap-4 px-6 py-4 transition-colors ${
                op.approved ? "bg-white" : "bg-[#FAF9F7]/80 opacity-65"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] text-[#A1A1AA]">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="rounded-md border border-[#E4E2DA] bg-[#F4F3EF] px-2 py-0.5 text-xs font-medium text-[#18181B]">
                    {ACTION_LABELS[op.action] || op.action}
                  </span>
                  {op.column ? (
                    <code className="rounded bg-[#E6F2EC] px-2 py-0.5 font-mono text-[11px] font-medium text-[#0F5132]">
                      {op.column}
                    </code>
                  ) : (
                    <code className="rounded bg-[#ECEAE3] px-2 py-0.5 font-mono text-[11px] text-[#52525B]">
                      entire table
                    </code>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#52525B]">
                  {op.reason}
                </p>
              </div>

              {/* Animated Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={op.approved}
                disabled={disabled || submitting}
                onClick={() => toggleOp(op.id)}
                className={`relative mt-1 flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors disabled:cursor-not-allowed ${
                  op.approved ? "bg-[#0F5132]" : "bg-[#D4D2C9]"
                }`}
              >
                <motion.span
                  layout
                  transition={{ type: "spring", stiffness: 500, damping: 32 }}
                  className={`h-5 w-5 rounded-full bg-white shadow-sm ${
                    op.approved ? "ml-auto" : "mr-auto"
                  }`}
                />
              </button>
            </motion.li>
          ))}
        </ul>
      )}

      {/* Footer Submit */}
      <div className="flex flex-col gap-3 border-t border-[#EFECE4] bg-[#FAF9F7] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[#52525B]">
          Original <code className="font-mono text-[11px]">raw.parquet</code>{" "}
          remains untouched. Cleaned output writes to{" "}
          <code className="font-mono text-[11px]">clean_analytics.parquet</code>.
        </p>

        <motion.button
          type="button"
          whileHover={!submitting && !disabled ? { y: -1 } : {}}
          whileTap={!submitting && !disabled ? { scale: 0.98 } : {}}
          disabled={disabled || submitting}
          onClick={() => void handleSubmit()}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F5132] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#0B3D27] disabled:cursor-not-allowed disabled:bg-[#C9C6BC]"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Applying operations…
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4" />
              Apply Approved Cleaning Plan
            </>
          )}
        </motion.button>
      </div>
    </div>
  );
}
