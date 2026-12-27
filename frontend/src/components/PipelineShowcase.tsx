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
  },
  {
    step: "03",
    title: "Human-Approved Cleaning",
    agent: "Agent 2 · HITL Gate 1",
    desc: "Gemini proposes a structured cleaning plan. You approve or toggle every operation before deterministic execution.",
    status: "live",
    icon: ShieldCheck,
  },
  {
    step: "04–05",
    title: "EDA & Statistical Tests",
    agent: "Agent 3",
    desc: "Automated distributions, correlation matrices, Chi-square, t-tests, ANOVA, and normality diagnostics.",
    status: "next",
    icon: FlaskConical,
  },
  {
    step: "06",
    title: "Interactive Visualization",
    agent: "Agent 4",
    desc: "Readable Plotly specs and static report exports tailored to variable types and cardinality.",
    status: "next",
    icon: BarChart3,
  },
  {
    step: "07–08",
    title: "Insights & Reporting",
    agent: "Agent 5",
    desc: "Grounded narratives strictly verified against computed artifacts, packaged into HTML/Markdown reports.",
    status: "next",
    icon: FileText,
  },
  {
    step: "ML",
    title: "Intent-Driven AutoML & Tuning",
    agent: "Agents 6–8",
    desc: "Plain-English goal framing, leakage-safe CV training across sklearn/XGBoost/LightGBM/CatBoost, Optuna & SHAP.",
    status: "planned",
    icon: Bot,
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
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#0F5132]">
            Architecture
          </p>
          <h2 className="mt-3 font-serif text-4xl leading-[1.08] tracking-tight text-[#18181B] sm:text-5xl">
            Eight disciplined steps,{" "}
            <span className="italic text-[#52525B]">one calm workspace.</span>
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
              transition={{
                duration: 0.45,
                delay: idx * 0.06,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={`group relative rounded-2xl border p-6 transition-all duration-200 ${
                isLive
                  ? "border-[#CFDDD5] bg-white shadow-[0_4px_20px_rgba(15,81,50,0.04)] hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(15,81,50,0.08)]"
                  : "border-[#E4E2DA] bg-[#F7F6F2]/70 hover:bg-white"
              }`}
            >
              <div className="mb-5 flex items-center justify-between">
                <span className="font-mono text-xs font-medium text-[#71717A]">
                  {item.step}
                </span>
                {isLive ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F2EC] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#0F5132]">
                    <Check className="h-3 w-3" />
                    Active
                  </span>
                ) : item.status === "next" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#ECEAE3] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#52525B]">
                    <Layers className="h-2.5 w-2.5" />
                    Slice 3
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#ECEAE3] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#52525B]">
                    <Sparkles className="h-2.5 w-2.5" />
                    Phase 2–3
                  </span>
                )}
              </div>

              <div
                className={`mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl border ${
                  isLive
                    ? "border-[#D6E6DD] bg-[#F1F7F4] text-[#0F5132]"
                    : "border-[#E4E2DA] bg-white text-[#52525B]"
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
              </div>

              <h3 className="text-[16px] font-semibold tracking-tight text-[#18181B]">
                {item.title}
              </h3>
              <p className="mt-1 font-mono text-[11px] text-[#0F5132]/80">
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
