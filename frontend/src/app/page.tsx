"use client";

import { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform } from "motion/react";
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
import { ScrollWordReveal } from "@/components/ScrollWordReveal";
import { SpotlightCard } from "@/components/SpotlightCard";

const HOW_IT_WORKS = [
  {
    num: "01",
    title: "Deterministic Python Math",
    desc: "Pandas, SciPy, Plotly, scikit-learn, XGBoost, LightGBM, and Optuna execute every calculation—so no statistic, p-value, or CV score is ever hallucinated.",
    icon: Terminal,
    accent: "#E84A27",
    soft: "#FEF0EC",
    border: "#F7C5B8",
  },
  {
    num: "02",
    title: "9 Gemini Specialist Agents",
    desc: "Dedicated agents profile messy schemas, prioritize Hybrid cleaning plans, select statistical tests, frame ML tasks in plain English, and narrate verified insights.",
    icon: Bot,
    accent: "#1D4ED8",
    soft: "#EEF3FF",
    border: "#C3D4FC",
  },
  {
    num: "03",
    title: "3 Human-in-the-Loop Gates",
    desc: "LangGraph pauses cleanly for your approval on cleaning rules, ML target/leakage specs, and Optuna tuning budgets—keeping you in complete control.",
    icon: ShieldCheck,
    accent: "#15803D",
    soft: "#ECFDF3",
    border: "#B7E9C9",
  },
];

export default function HomePage() {
  const { user } = useAuth();
  const heroRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  // MotionScore S-grade "Screenshot scroll reveal": tilts upright & settles on scroll
  const previewRotateX = useTransform(scrollYProgress, [0, 0.55], [10, 0]);
  const previewScale = useTransform(scrollYProgress, [0, 0.55], [0.96, 1]);
  const previewY = useTransform(scrollYProgress, [0, 1], [0, 44]);
  const headlineY = useTransform(scrollYProgress, [0, 1], [0, -32]);

  return (
    <div className="min-h-screen bg-[#F6F5F0]">
      <ScrollProgressBar />
      <Navbar />

      <main>
        {/* Flat Swiss Editorial Hero — ZERO Gradients */}
        <section
          ref={heroRef}
          className="relative mx-auto max-w-6xl px-6 pb-20 pt-14 sm:pt-20"
        >
          <motion.div
            style={{ y: headlineY }}
            className="mx-auto max-w-3xl text-center"
          >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#111111]/15 bg-white px-4 py-1 text-xs font-semibold text-[#111111] shadow-[2px_2px_0px_#111111]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#E84A27]" />
              <span>Autonomous 8-Step Analytics · Visual Explorer · AutoML</span>
            </motion.div>

            {/* Masked Stagger Line Reveal */}
            <h1 className="font-serif text-5xl leading-[1.03] tracking-tight text-[#111111] sm:text-7xl">
              <span className="block overflow-hidden pb-1">
                <motion.span
                  className="block"
                  initial={{ y: "100%", opacity: 0 }}
                  animate={{ y: "0%", opacity: 1 }}
                  transition={{ duration: 0.55, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
                >
                  Turn raw datasets into
                </motion.span>
              </span>
              <span className="block overflow-hidden pb-1">
                <motion.span
                  className="block"
                  initial={{ y: "100%", opacity: 0 }}
                  animate={{ y: "0%", opacity: 1 }}
                  transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                >
                  <span className="italic text-[#E84A27]">verified intelligence</span>,
                  automatically.
                </motion.span>
              </span>
            </h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#444440] sm:text-lg"
            >
              Noetrix orchestrates 9 specialist AI agents and deterministic Python
              engines to profile, clean, statistically test, visualize, and train
              production-ready ML models—with human approval at every critical gate.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.3 }}
              className="mt-9 flex flex-wrap items-center justify-center gap-3.5"
            >
              <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
                <Link
                  href={user ? "/workspace" : "/login"}
                  className="inline-flex items-center gap-2 rounded-xl border-2 border-[#111111] bg-[#E84A27] px-6 py-3 text-sm font-semibold text-white shadow-[4px_4px_0px_#111111] transition hover:bg-[#C93A1B]"
                >
                  {user ? "Open Your Workspace" : "Sign in to Start"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </motion.div>
              <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
                <Link
                  href="/workspace"
                  className="inline-flex items-center gap-2 rounded-xl border-2 border-[#111111] bg-white px-5 py-3 text-sm font-semibold text-[#111111] shadow-[4px_4px_0px_#DFDDD4] transition hover:shadow-[4px_4px_0px_#111111]"
                >
                  Try Guest Workspace
                </Link>
              </motion.div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="mt-8 flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold text-[#444440]"
            >
              {[
                { icon: Layers, text: "SQLite Run History", color: "text-[#E84A27]" },
                { icon: Cpu, text: "XGBoost · LightGBM · Optuna", color: "text-[#1D4ED8]" },
                { icon: ShieldCheck, text: "Anti-Leakage CV", color: "text-[#15803D]" },
              ].map((pill) => {
                const Icon = pill.icon;
                return (
                  <span
                    key={pill.text}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDDD4] bg-white px-3 py-1"
                  >
                    <Icon className={`h-3.5 w-3.5 ${pill.color}`} />
                    {pill.text}
                  </span>
                );
              })}
            </motion.div>
          </motion.div>

          {/* MotionScore S-grade 3D Tilt Scroll Reveal */}
          <div className="mx-auto mt-14 max-w-5xl" style={{ perspective: 1200 }}>
            <motion.div
              style={{
                rotateX: previewRotateX,
                scale: previewScale,
                y: previewY,
                transformOrigin: "center top",
              }}
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <AnimatedHeroVisual />
            </motion.div>
          </div>
        </section>

        {/* How Noetrix Makes It Happen — Scroll Word Reveal */}
        <section
          id="how-it-works"
          className="mx-auto max-w-6xl border-t border-[#DFDDD4] px-6 py-24"
        >
          <div className="mx-auto mb-14 max-w-2xl text-center">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#E84A27]">
              How it makes it happen
            </p>
            <ScrollWordReveal
              text="AI reasoning meets zero-hallucination engineering."
              highlightWords={["zero-hallucination"]}
              className="mt-3 font-serif text-4xl leading-[1.08] tracking-tight text-[#111111] sm:text-5xl"
            />
            <p className="mt-4 text-sm leading-relaxed text-[#444440]">
              Every workflow separates LLM planning from deterministic Python
              computation so your insights, charts, and models stay 100% auditable.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {HOW_IT_WORKS.map((pillar, idx) => {
              const Icon = pillar.icon;
              return (
                <SpotlightCard
                  key={pillar.num}
                  delay={idx * 0.08}
                  style={{ borderColor: "#111111" }}
                  className="rounded-2xl border-2 bg-white p-7 shadow-[5px_5px_0px_#DFDDD4] transition-shadow hover:shadow-[5px_5px_0px_#111111]"
                >
                  <div
                    style={{ backgroundColor: pillar.accent }}
                    className="absolute inset-x-0 top-0 h-1.5"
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
                    <span className="font-mono text-xs font-bold text-[#71716A]">
                      {pillar.num}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold tracking-tight text-[#111111]">
                    {pillar.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#444440]">
                    {pillar.desc}
                  </p>
                </SpotlightCard>
              );
            })}
          </div>
        </section>

        {/* 3D Orbiting Artifact Folio */}
        <OrbitGallery />

        {/* 9-Agent Pipeline Showcase */}
        <PipelineShowcase />

        {/* Solid Flat Architectural CTA Banner — ZERO Gradients */}
        <section className="mx-auto max-w-6xl px-6 pb-24">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            className="rounded-3xl border-2 border-[#111111] bg-[#111111] px-8 py-14 text-center text-white shadow-[8px_8px_0px_#E84A27] sm:px-14"
          >
            <div className="mx-auto max-w-2xl">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#E84A27]">
                Start Building
              </p>
              <h2 className="mt-2 font-serif text-4xl leading-tight sm:text-5xl">
                Ready to automate your next dataset?
              </h2>
              <p className="mt-3 text-sm text-[#D4D4CE] sm:text-base">
                Sign in with Google or email to save your runs, reopen Visual
                Explorer dashboards, and export tuned models anytime.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
                  <Link
                    href={user ? "/workspace" : "/login"}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#E84A27] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#C93A1B]"
                  >
                    {user ? "Go to Workspace" : "Create Free Account"}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </motion.div>
              </div>
            </div>
          </motion.div>
        </section>
      </main>

      <footer className="border-t border-[#DFDDD4] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 py-8 text-xs text-[#71716A] sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#111111] text-[10px] font-bold text-white">
              N
            </span>
            <span className="font-semibold text-[#111111]">Noetrix</span>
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
