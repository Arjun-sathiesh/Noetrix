"use client";

import { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform } from "framer-motion";
import {
  ArrowRight,
  Bot,
  Cpu,
  Layers,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { AnimatedHeroVisual } from "@/components/AnimatedHeroVisual";
import { useAuth } from "@/components/AuthContext";
import { Navbar } from "@/components/Navbar";
import { OrbitGallery } from "@/components/OrbitGallery";
import { PipelineShowcase } from "@/components/PipelineShowcase";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";

const HOW_IT_WORKS = [
  {
    num: "01",
    title: "Deterministic Python Math",
    desc: "Pandas, SciPy, Plotly, scikit-learn, XGBoost, LightGBM, and Optuna execute every calculation—so no statistic, p-value, or CV score is ever hallucinated.",
    icon: Terminal,
    accent: "#2563EB",
    soft: "#EEF2FF",
    border: "#C7D2FE",
  },
  {
    num: "02",
    title: "9 Gemini Specialist Agents",
    desc: "Dedicated agents profile messy schemas, prioritize Hybrid cleaning plans, select statistical tests, frame ML tasks in plain English, and narrate verified insights.",
    icon: Bot,
    accent: "#0D9488",
    soft: "#F0FDFA",
    border: "#99F6E4",
  },
  {
    num: "03",
    title: "3 Human-in-the-Loop Gates",
    desc: "LangGraph pauses cleanly for your approval on cleaning rules, ML target/leakage specs, and Optuna tuning budgets—keeping you in complete control.",
    icon: ShieldCheck,
    accent: "#E11D48",
    soft: "#FFF1F2",
    border: "#FECDD3",
  },
];

export default function HomePage() {
  const { user } = useAuth();
  const heroRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  const imageY = useTransform(scrollYProgress, [0, 1], [0, 56]);
  const imageScale = useTransform(scrollYProgress, [0, 1], [1, 0.955]);
  const textY = useTransform(scrollYProgress, [0, 1], [0, -26]);

  return (
    <div className="min-h-screen bg-[#FBFBF9]">
      <ScrollProgressBar />
      <Navbar />

      <main>
        {/* Modern Editorial Hero */}
        <section
          ref={heroRef}
          className="relative mx-auto max-w-6xl overflow-hidden px-6 pb-20 pt-14 sm:pt-20"
        >
          {/* Ambient Royal Cobalt / Mint / Coral studio halos */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 left-1/2 h-96 w-[740px] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#2563EB]/14 via-[#0D9488]/10 to-[#E11D48]/14 blur-3xl"
          />

          <motion.div
            style={{ y: textY }}
            className="relative z-10 mx-auto max-w-3xl text-center"
          >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-1 text-xs font-semibold text-[#4338CA]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#E11D48]" />
              <span>Autonomous 8-Step Analytics · Power BI Canvas · AutoML</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="font-serif text-5xl leading-[1.03] tracking-tight text-[#0F172A] sm:text-7xl"
            >
              Turn raw datasets into{" "}
              <span className="bg-gradient-to-r from-[#2563EB] via-[#4338CA] to-[#E11D48] bg-clip-text italic text-transparent">
                verified intelligence
              </span>
              , automatically.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#475569] sm:text-lg"
            >
              Noetrix orchestrates 9 specialist AI agents and deterministic Python
              engines to profile, clean, statistically test, visualize, and train
              production-ready ML models—complete with interactive dashboards and
              human approval at every critical step.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.22 }}
              className="mt-9 flex flex-wrap items-center justify-center gap-3.5"
            >
              <Link
                href={user ? "/workspace" : "/login"}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4338CA] px-6 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_rgba(37,99,235,0.28)] transition hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.98]"
              >
                {user ? "Open Your Workspace" : "Sign in to Start"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/workspace"
                className="inline-flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-5 py-3 text-sm font-semibold text-[#0F172A] shadow-sm transition hover:-translate-y-0.5 hover:border-[#2563EB] hover:text-[#2563EB]"
              >
                Try Guest Workspace
              </Link>
            </motion.div>

            {/* Quick Capability Badges */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.34 }}
              className="mt-8 flex flex-wrap items-center justify-center gap-2 text-[11px] font-medium text-[#64748B]"
            >
              {[
                { icon: Layers, text: "SQLite Run History" },
                { icon: Cpu, text: "XGBoost · LightGBM · Optuna" },
                { icon: ShieldCheck, text: "Anti-Leakage CV" },
              ].map((pill) => {
                const Icon = pill.icon;
                return (
                  <span
                    key={pill.text}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white/80 px-3 py-1"
                  >
                    <Icon className="h-3.5 w-3.5 text-[#2563EB]" />
                    {pill.text}
                  </span>
                );
              })}
            </motion.div>
          </motion.div>

          {/* Animated Parallax Studio Showcase */}
          <motion.div
            style={{ y: imageY, scale: imageScale }}
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 mx-auto mt-14 max-w-5xl"
          >
            <AnimatedHeroVisual />
          </motion.div>
        </section>

        {/* How Noetrix Makes It Happen */}
        <section
          id="how-it-works"
          className="mx-auto max-w-6xl border-t border-[#E2E8F0] px-6 py-24"
        >
          <div className="mx-auto mb-14 max-w-2xl text-center">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#2563EB]">
              How it makes it happen
            </p>
            <h2 className="mt-3 font-serif text-4xl leading-[1.08] tracking-tight text-[#0F172A] sm:text-5xl">
              AI reasoning meets{" "}
              <span className="italic text-[#0D9488]">zero-hallucination</span>{" "}
              engineering.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#475569]">
              Every workflow separates LLM planning from deterministic Python
              computation so your insights, charts, and models stay 100% auditable.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {HOW_IT_WORKS.map((pillar, idx) => {
              const Icon = pillar.icon;
              return (
                <motion.article
                  key={pillar.num}
                  initial={{ opacity: 0, y: 22 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  whileHover={{ y: -5 }}
                  transition={{
                    duration: 0.45,
                    delay: idx * 0.08,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{ borderColor: pillar.border }}
                  className="relative overflow-hidden rounded-2xl border bg-white p-7 shadow-[0_8px_28px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_18px_40px_rgba(15,23,42,0.09)]"
                >
                  <div
                    style={{ backgroundColor: pillar.accent }}
                    className="absolute inset-x-0 top-0 h-1"
                  />
                  <div className="mb-5 flex items-center justify-between">
                    <div
                      style={{
                        backgroundColor: pillar.soft,
                        color: pillar.accent,
                        borderColor: pillar.border,
                      }}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border"
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#94A3B8]">
                      {pillar.num}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold tracking-tight text-[#0F172A]">
                    {pillar.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
                    {pillar.desc}
                  </p>
                </motion.article>
              );
            })}
          </div>
        </section>

        {/* 3D Orbiting Artifact Folio */}
        <OrbitGallery />

        {/* 9-Agent Pipeline Showcase */}
        <PipelineShowcase />

        {/* Final Call to Action Banner */}
        <section className="mx-auto max-w-6xl px-6 pb-24">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#1D4ED8] px-8 py-14 text-center text-white shadow-[0_24px_60px_rgba(15,23,42,0.18)] sm:px-14"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-[#E11D48]/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-16 left-10 h-64 w-64 rounded-full bg-[#0D9488]/25 blur-3xl"
            />
            <div className="relative z-10 mx-auto max-w-2xl">
              <h2 className="font-serif text-4xl leading-tight sm:text-5xl">
                Ready to automate your next dataset?
              </h2>
              <p className="mt-3 text-sm text-white/80 sm:text-base">
                Sign in with Google or email to save your runs, reopen Power BI–style
                dashboards, and export tuned models anytime.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href={user ? "/workspace" : "/login"}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-[#0F172A] shadow-lg transition hover:-translate-y-0.5 hover:bg-[#EEF2FF]"
                >
                  {user ? "Go to Workspace" : "Create Free Account"}
                  <ArrowRight className="h-4 w-4 text-[#2563EB]" />
                </Link>
              </div>
            </div>
          </motion.div>
        </section>
      </main>

      <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 py-8 text-xs text-[#64748B] sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-gradient-to-br from-[#2563EB] to-[#E11D48] text-[10px] font-bold text-white">
              N
            </span>
            <span className="font-semibold text-[#0F172A]">Noetrix</span>
            <span>· Automated Data Analytics &amp; AutoML OS</span>
          </div>
          <p className="font-mono text-[11px]">
            FastAPI · LangGraph · Gemini · Next.js · SQLite
          </p>
        </div>
      </footer>
    </div>
  );
}
