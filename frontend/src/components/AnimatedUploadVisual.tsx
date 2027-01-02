"use client";

import { motion } from "motion/react";
import { Check, FileSpreadsheet, ScanSearch, Sparkles } from "lucide-react";

export function AnimatedUploadVisual() {
  return (
    <motion.div
      initial="rest"
      whileHover="hover"
      className="group relative flex h-56 w-full items-center justify-center overflow-hidden rounded-2xl border border-[#D4E2E6] bg-[#F6F4EF] p-6"
    >
      {/* Ambient studio dots */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-4 h-24 w-24 rounded-full bg-[#006D62]/10 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 right-6 h-24 w-24 rounded-full bg-[#006D62]/12 blur-2xl"
      />

      {/* Back Sheet: raw.parquet */}
      <motion.div
        variants={{
          rest: { x: -34, y: 10, rotate: -7 },
          hover: { x: -64, y: 2, rotate: -11 },
        }}
        transition={{ type: "spring", stiffness: 260, damping: 22 }}
        className="absolute flex h-36 w-44 flex-col justify-between rounded-xl border border-[#F4C6B7] bg-[#DBF5EF] p-3.5 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <FileSpreadsheet className="h-4 w-4 text-[#006D62]" />
          <span className="font-mono text-[9px] font-semibold text-[#006D62]">RAW</span>
        </div>
        <div className="space-y-1.5">
          <div className="h-1.5 w-3/4 rounded bg-[#006D62]/35" />
          <div className="h-1.5 w-full rounded bg-[#006D62]/20" />
          <div className="h-1.5 w-1/2 rounded bg-[#006D62]/35" />
        </div>
        <p className="font-mono text-[9px] text-[#9A3412]">raw.parquet</p>
      </motion.div>

      {/* Middle Sheet: profile.json */}
      <motion.div
        variants={{
          rest: { x: 34, y: -12, rotate: 6 },
          hover: { x: 64, y: -18, rotate: 10 },
        }}
        transition={{ type: "spring", stiffness: 260, damping: 22 }}
        className="absolute flex h-36 w-44 flex-col justify-between rounded-xl border border-[#A9DED4] bg-[#DBF5EF] p-3.5 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <ScanSearch className="h-4 w-4 text-[#006D62]" />
          <span className="font-mono text-[9px] font-semibold text-[#006D62]">PROFILED</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <div className="h-7 rounded bg-[#006D62]/20" />
          <div className="h-7 rounded bg-[#006D62]/40" />
          <div className="h-7 rounded bg-[#006D62]/25" />
        </div>
        <p className="font-mono text-[9px] text-[#1E40AF]">profile.json</p>
      </motion.div>

      {/* Front Sheet: clean_analytics.parquet */}
      <motion.div
        variants={{
          rest: { y: 2, scale: 1 },
          hover: { y: -8, scale: 1.04 },
        }}
        transition={{ type: "spring", stiffness: 280, damping: 20 }}
        className="relative z-10 flex h-36 w-48 flex-col justify-between overflow-hidden rounded-xl border border-[#A9DED4] bg-white p-3.5 shadow-[0_14px_30px_rgba(15,81,50,0.12)]"
      >
        {/* Live scan beam */}
        <div
          aria-hidden="true"
          className="animate-scan-beam pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-transparent via-[#10B981]/18 to-transparent"
        />

        <div className="relative z-10 flex items-center justify-between">
          <div className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#DBF5EF] text-[#006D62]">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#DBF5EF] px-2 py-0.5 font-mono text-[9px] font-semibold text-[#006D62]">
            <Check className="h-2.5 w-2.5" />
            CLEAN
          </span>
        </div>

        <div className="relative z-10 space-y-1.5">
          <div className="h-2 w-4/5 rounded bg-[#006D62]/75" />
          <div className="h-1.5 w-full rounded bg-[#0F766E]/25" />
          <div className="h-1.5 w-3/5 rounded bg-[#10B981]/35" />
        </div>

        <p className="relative z-10 font-mono text-[9px] font-medium text-[#006D62]">
          clean_analytics.parquet
        </p>
      </motion.div>
    </motion.div>
  );
}
