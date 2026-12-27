"use client";

import { motion } from "framer-motion";
import {
  BarChart3,
  Bot,
  Check,
  FileText,
  FlaskConical,
  Layers,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const STAGES = [
  {
    step: "01–02",
    title: "Ingestion & Profiling",
    agent: "Agent 1",
    desc: "Multi-encoding CSV/Excel/JSON loader, header deduplication, disguised null detection, skewness, and target discovery.",
    status: "live",
    icon: ScanSearch,
    accent: "#0F5132",
    soft: "#E6F5EE",
    border: "#B7DFCA",
  },
  {
    step: "03",
    title: "Human-Approved Cleaning",
    agent: "Agent 2 · HITL Gate 1",
    desc: "Gemini proposes a structured cleaning plan. You approve or toggle every operation before deterministic execution.",
    status: "live",
    icon: ShieldCheck,
    accent: "#C27803",
    soft: "#FEF4DD",
    border: "#F6D99A",
  },
  {
    step: "04–05",
    title: "EDA & Statistical Tests",
    agent: "Agent 3",
    desc: "Automated distributions, correlation matrices, Chi-square, t-tests, ANOVA, and normality diagnostics.",
    status: "next",
    icon: FlaskConical,
    accent: "#1D4ED8",
    soft: "#EAF1FF",
    border: "#BFD4FF",
  },
  {
    step: "06",
    title: "Interactive Visualization",
    agent: "Agent 4",
    desc: "Readable Plotly specs and static report exports tailored to variable types and cardinality.",
    status: "next",
    icon: BarChart3,
    accent: "#D95D39",
    soft: "#FDEFEA",
    border: "#F4C6B7",
  },
  {
    step: "07–08",
    title: "Insights & Reporting",
    agent: "Agent 5",
    desc: "Grounded narratives strictly verified against computed artifacts, packaged into HTML/Markdown reports.",
    status: "next",
    icon: FileText,
    accent: "#0F766E",
    soft: "#E6F6F4",
    border: "#B0E1DC",
  },
  {
    step: "ML",
    title: "Intent-Driven AutoML & Tuning",
    agent: "Agents 6–8",
    desc: "Plain-English goal framing, leakage-safe CV training across sklearn/XGBoost/LightGBM/CatBoost, Optuna & SHAP.",
    status: "planned",
    icon: Bot,
    accent: "#7C3AED",
    soft: "#F3EEFF",
    border: "#D8C6FC",
  },
];

export function PipelineShowcase() {
  return (
    <section
      id="pipeline"
      className="mx-auto max-w-6xl border-t border-[#E4E2DA] px-6 py-24"
    >
      <div className="mb-14 flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#1D4ED8]">
            Architecture
          </p>
          <h2 className="mt-3 font-serif text-4xl leading-[1.08] tracking-tight text-[#18181B] sm:text-5xl">
            Eight disciplined steps,{" "}
            <span className="italic text-[#0F766E]">one calm workspace.</span>
          </h2>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-[#52525B]">
          LLMs plan and interpret; deterministic Python tools execute every
          calculation so no statistic or model metric is ever hallucinated.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {STAGES.map((item, idx) => {
          const Icon = item.icon;
          const isLive = item.status === "live";
          return (
            <motion.article
              key={item.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              whileHover={{ y: -4 }}
              transition={{
                duration: 0.42,
                delay: idx * 0.055,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{
                borderColor: isLive ? item.border : "#E4E2DA",
              }}
              className={`group relative overflow-hidden rounded-2xl border p-6 transition-shadow duration-200 ${
                isLive
                  ? "bg-white shadow-[0_6px_22px_rgba(24,24,27,0.05)] hover:shadow-[0_14px_34px_rgba(24,24,27,0.1)]"
                  : "bg-white/80 hover:bg-white hover:shadow-[0_10px_28px_rgba(24,24,27,0.07)]"
              }`}
            >
              {/* Top hairline color bar */}
              <div
                style={{ backgroundColor: item.accent }}
                className="absolute inset-x-0 top-0 h-[3px] opacity-80 transition-opacity group-hover:opacity-100"
              />

              <div className="mb-5 flex items-center justify-between">
                <span className="font-mono text-xs font-medium text-[#71717A]">
                  {item.step}
                </span>
                {isLive ? (
                  <span
                    style={{ color: item.accent, backgroundColor: item.soft }}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium"
                  >
                    <Check className="h-3 w-3" />
                    Active
                  </span>
                ) : item.status === "next" ? (
                  <span
                    style={{ color: item.accent, backgroundColor: item.soft }}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium"
                  >
                    <Layers className="h-2.5 w-2.5" />
                    Slice 3
                  </span>
                ) : (
                  <span
                    style={{ color: item.accent, backgroundColor: item.soft }}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium"
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    Phase 2–3
                  </span>
                )}
              </div>

              <div
                style={{
                  borderColor: item.border,
                  backgroundColor: item.soft,
                  color: item.accent,
                }}
                className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3"
              >
                <Icon className="h-4.5 w-4.5" />
              </div>

              <h3 className="text-[16px] font-semibold tracking-tight text-[#18181B]">
                {item.title}
              </h3>
              <p
                style={{ color: item.accent }}
                className="mt-1 font-mono text-[11px] font-medium"
              >
                {item.agent}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-[#52525B]">
                {item.desc}
              </p>
            </motion.article>
          );
        })}
      </div>
    </section>
  );
}
