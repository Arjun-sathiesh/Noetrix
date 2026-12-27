"use client";

import { motion } from "framer-motion";
import { CheckCircle2, ShieldAlert, Sparkles, TrendingUp } from "lucide-react";

const BAR_DATA = [
  { label: "Age", h: 72, color: "#0F5132" },
  { label: "Income", h: 90, color: "#0F766E" },
  { label: "Tenure", h: 58, color: "#1D4ED8" },
  { label: "Score", h: 84, color: "#D95D39" },
  { label: "Spend", h: 66, color: "#C27803" },
  { label: "Churn", h: 48, color: "#7C3AED" },
];

const SCHEMA_ROWS = [
  { col: "customer_id", type: "id_key", badge: "#1D4ED8", soft: "#EAF1FF", quality: "100%" },
  { col: "monthly_rev", type: "currency", badge: "#0F5132", soft: "#E6F5EE", quality: "97%" },
  { col: "signup_date", type: "datetime", badge: "#0F766E", soft: "#E6F6F4", quality: "94%" },
  { col: "region_code", type: "category", badge: "#D95D39", soft: "#FDEFEA", quality: "89%" },
];

export function AnimatedHeroVisual() {
  return (
    <div className="relative mx-auto w-full overflow-hidden rounded-3xl border border-[#E4E2DA] bg-white p-4 shadow-[0_28px_80px_rgba(24,24,27,0.09)] sm:p-6">
      {/* Subtle top-bar studio gradient accent strip */}
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0F5132] via-[#0F766E] via-[#1D4ED8] to-[#D95D39]" />

      {/* Decorative ambient color dots */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#10B981]/12 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -left-10 h-44 w-44 rounded-full bg-[#D95D39]/10 blur-2xl"
      />

      {/* Window Chrome */}
      <div className="relative z-10 mb-5 flex items-center justify-between border-b border-[#EFECE4] pb-3.5">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#D95D39]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
          <span className="ml-3 rounded-md bg-[#F4F3EF] px-2.5 py-0.5 font-mono text-[10px] text-[#52525B]">
            workspace / retail_churn_2026.csv
          </span>
        </div>

        <div className="flex items-center gap-1.5 rounded-full border border-[#B7DFCA] bg-[#E6F5EE] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#0F5132]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse-soft" />
          <span>8 agents synced</span>
        </div>
      </div>

      {/* Main Studio Grid */}
      <div className="relative z-10 grid gap-4 md:grid-cols-12">
        {/* Left: Live Schema Ledger with Scan Beam */}
        <div className="relative overflow-hidden rounded-2xl border border-[#EAE7DE] bg-[#FAF9F7] p-4 md:col-span-5">
          {/* Animated sweeping scan beam */}
          <div
            aria-hidden="true"
            className="animate-scan-beam pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-transparent via-[#10B981]/14 to-transparent"
          />

          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
              Schema Ledger
            </span>
            <span className="font-mono text-[10px] text-[#0F5132]">12,480 rows</span>
          </div>

          <div className="space-y-2.5">
            {SCHEMA_ROWS.map((row, idx) => (
              <motion.div
                key={row.col}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.35 + idx * 0.08, duration: 0.4 }}
                className="flex items-center justify-between rounded-xl border border-[#ECEAE2] bg-white px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono text-[11px] font-medium text-[#18181B]">
                    {row.col}
                  </p>
                  <span
                    style={{ color: row.badge, backgroundColor: row.soft }}
                    className="mt-1 inline-block rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold"
                  >
                    {row.type}
                  </span>
                </div>
                <span className="font-mono text-[11px] font-semibold text-[#18181B]">
                  {row.quality}
                </span>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Center/Right: Animated Signal Chart + Distribution Bars */}
        <div className="flex flex-col gap-4 md:col-span-7">
          {/* Trend Line Panel */}
          <div className="rounded-2xl border border-[#EAE7DE] bg-[#FAF9F7] p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-3.5 w-3.5 text-[#0F5132]" />
                <span className="text-xs font-semibold text-[#18181B]">
                  Verified Revenue Signal
                </span>
              </div>
              <span className="rounded-full bg-[#E6F5EE] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0F5132]">
                +24.8% lift
              </span>
            </div>

            <svg viewBox="0 0 360 96" className="h-24 w-full" aria-hidden="true">
              <defs>
                <linearGradient id="heroAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="heroStrokeGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#1D4ED8" />
                  <stop offset="50%" stopColor="#0F766E" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>

              <motion.path
                d="M8 76 C 56 68, 84 52, 128 56 C 174 60, 198 30, 246 34 C 288 37, 314 14, 352 10 L352 92 L8 92 Z"
                fill="url(#heroAreaGrad)"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.7, duration: 0.6 }}
              />
              <motion.path
                d="M8 76 C 56 68, 84 52, 128 56 C 174 60, 198 30, 246 34 C 288 37, 314 14, 352 10"
                fill="none"
                stroke="url(#heroStrokeGrad)"
                strokeWidth="3"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ delay: 0.35, duration: 1.25, ease: [0.22, 1, 0.36, 1] }}
              />
              {[
                { cx: 128, cy: 56, fill: "#0F766E" },
                { cx: 246, cy: 34, fill: "#1D4ED8" },
                { cx: 352, cy: 10, fill: "#10B981" },
              ].map((pt, idx) => (
                <motion.circle
                  key={idx}
                  cx={pt.cx}
                  cy={pt.cy}
                  r="4.5"
                  fill={pt.fill}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.9 + idx * 0.16, type: "spring" }}
                />
              ))}
            </svg>
          </div>

          {/* Bottom Split: Colorful Bars + Floating HITL Badge */}
          <div className="grid gap-4 sm:grid-cols-12">
            <div className="rounded-2xl border border-[#EAE7DE] bg-[#FAF9F7] p-4 sm:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#18181B]">
                  Feature Strength
                </span>
                <span className="font-mono text-[9px] text-[#71717A]">SHAP est.</span>
              </div>
              <div className="flex h-20 items-end justify-between gap-2">
                {BAR_DATA.map((bar, idx) => (
                  <div key={bar.label} className="flex flex-1 flex-col items-center gap-1">
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: `${bar.h}%` }}
                      transition={{
                        delay: 0.45 + idx * 0.08,
                        duration: 0.65,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      style={{ backgroundColor: bar.color }}
                      className="w-full rounded-t-md opacity-85"
                    />
                    <span className="font-mono text-[8px] text-[#71717A]">
                      {bar.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <motion.div
              animate={{ y: [0, -5, 0] }}
              transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
              className="flex flex-col justify-between rounded-2xl border border-[#F6D99A] bg-[#FEF4DD] p-4 sm:col-span-5"
            >
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#92400E]">
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>HITL Gate 1</span>
              </div>
              <p className="mt-2 text-xs font-medium leading-snug text-[#18181B]">
                4 cleaning fixes ready for review
              </p>
              <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-[#0F5132] px-2.5 py-1.5 text-[10px] font-medium text-white">
                <CheckCircle2 className="h-3 w-3" />
                <span>Approve &amp; execute</span>
              </div>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Subtle Floating Pill */}
      <motion.div
        animate={{ y: [0, -4, 0] }}
        transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.6 }}
        className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D8C6FC] bg-[#F3EEFF]/80 px-4 py-2 text-[11px] text-[#5B21B6]"
      >
        <div className="flex items-center gap-2 font-medium">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Anti-leakage separation active: raw Parquet stays immutable for AutoML CV folds</span>
        </div>
        <span className="font-mono text-[10px] font-semibold">0.941 AUC</span>
      </motion.div>
    </div>
  );
}
