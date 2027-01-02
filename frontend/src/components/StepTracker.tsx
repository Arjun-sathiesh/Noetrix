"use client";

import { motion } from "motion/react";
import { Check, Clock, Pause } from "lucide-react";

const STEPS = [
  { id: 1, label: "Collect" },
  { id: 2, label: "Profile" },
  { id: 3, label: "Clean" },
  { id: 4, label: "EDA" },
  { id: 5, label: "Stats" },
  { id: 6, label: "Visualize" },
  { id: 7, label: "Insights" },
  { id: 8, label: "Report" },
];

function getStepState(
  stepId: number,
  stage: string
): "done" | "paused" | "upcoming" {
  if (stage === "report_ready") {
    return "done";
  }
  if (stage === "visualized") {
    return stepId <= 6 ? "done" : "upcoming";
  }
  if (stage === "eda_completed") {
    return stepId <= 5 ? "done" : "upcoming";
  }
  if (stage === "cleaned") {
    return stepId <= 3 ? "done" : "upcoming";
  }
  if (stage === "awaiting_cleaning_approval") {
    if (stepId <= 2) return "done";
    if (stepId === 3) return "paused";
    return "upcoming";
  }
  if (stage === "profiled") {
    return stepId <= 2 ? "done" : "upcoming";
  }
  return "upcoming";
}

export function StepTracker({ stage }: { stage: string }) {
  return (
    <div className="overflow-x-auto pb-1">
      <div className="flex min-w-[680px] items-center justify-between gap-2">
        {STEPS.map((step, index) => {
          const status = getStepState(step.id, stage);
          return (
            <div key={step.id} className="flex flex-1 items-center gap-2">
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
                className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  status === "done"
                    ? "border-desk-line bg-desk-success text-desk-accent"
                    : status === "paused"
                    ? "border-desk-line bg-desk-warning text-desk-amber"
                    : "border-desk-line bg-desk-inset/80 text-desk-muted"
                }`}
              >
                {status === "done" ? (
                  <Check className="h-3.5 w-3.5" />
                ) : status === "paused" ? (
                  <Pause className="h-3 w-3" />
                ) : (
                  <Clock className="h-3 w-3 opacity-60" />
                )}
                <span className="font-mono text-[10px] opacity-70">
                  {step.id}
                </span>
                <span>{step.label}</span>
              </motion.div>

              {index < STEPS.length - 1 && (
                <div
                  className={`h-[1px] flex-1 ${
                    status === "done" ? "bg-desk-action/35" : "bg-desk-strong"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
