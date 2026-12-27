"use client";

import { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowDownRight, ShieldCheck, Sparkles, Terminal } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { PipelineShowcase } from "@/components/PipelineShowcase";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";
import { UploadDropzone } from "@/components/UploadDropzone";

export default function HomePage() {
  const heroRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  const imageY = useTransform(scrollYProgress, [0, 1], [0, 48]);
  const imageScale = useTransform(scrollYProgress, [0, 1], [1, 0.965]);
  const textY = useTransform(scrollYProgress, [0, 1], [0, -24]);

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      <ScrollProgressBar />
      <Navbar />

      <main>
        {/* Editorial Hero */}
        <section
          ref={heroRef}
          className="relative mx-auto max-w-6xl px-6 pb-20 pt-14 sm:pt-20"
        >
          <motion.div
            style={{ y: textY }}
            className="mx-auto max-w-3xl text-center"
          >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#D6E6DD] bg-[#F1F7F4] px-3.5 py-1 text-xs font-medium text-[#0F5132]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Multi-agent analytics &amp; AutoML workspace</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="font-serif text-5xl leading-[1.04] tracking-tight text-[#18181B] sm:text-7xl"
            >
              From raw dataset to{" "}
              <span className="italic text-[#0F5132]">verified insight</span>,
              automatically.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#52525B] sm:text-lg"
            >
              Noetrix pairs Gemini reasoning with deterministic Python tooling to
              profile, clean, analyze, visualize, and model real-world messy
              datasets—with human approval at every critical step.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.22 }}
              className="mt-8 flex flex-wrap items-center justify-center gap-3"
            >
              <Link
                href="#upload"
                className="inline-flex items-center gap-2 rounded-lg bg-[#18181B] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#0F5132] active:scale-[0.98]"
              >
                Upload a dataset
                <ArrowDownRight className="h-4 w-4" />
              </Link>
              <Link
                href="#pipeline"
                className="inline-flex items-center gap-2 rounded-lg border border-[#E4E2DA] bg-white px-5 py-2.5 text-sm font-medium text-[#18181B] transition hover:border-[#CBC8BE]"
              >
                Explore the 9 agents
              </Link>
            </motion.div>
          </motion.div>

          {/* Parallax Editorial Showcase Visual */}
          <motion.div
            style={{ y: imageY, scale: imageScale }}
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto mt-14 max-w-5xl"
          >
            <div className="overflow-hidden rounded-3xl border border-[#E4E2DA] bg-[#F2F0EA] p-2 shadow-[0_24px_70px_rgba(24,24,27,0.08)] sm:p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/hero-studio.svg"
                alt="Noetrix editorial workspace preview showing schema profiling ledger, emerald trend signal, and human-in-the-loop cleaning approval card"
                className="h-auto w-full rounded-2xl object-cover"
              />
            </div>
          </motion.div>
        </section>

        {/* Upload Workspace Section */}
        <section
          id="upload"
          className="mx-auto max-w-6xl border-t border-[#E4E2DA] px-6 py-24"
        >
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.5 }}
              className="lg:col-span-5"
            >
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#0F5132]">
                Start a run
              </p>
              <h2 className="mt-3 font-serif text-4xl leading-[1.08] tracking-tight text-[#18181B]">
                Built for messy{" "}
                <span className="italic text-[#52525B]">real-world files.</span>
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-[#52525B]">
                Upload spreadsheets with BOM headers, semicolon delimiters,
                currency strings, disguised nulls like{" "}
                <code className="rounded bg-[#ECEAE3] px-1.5 py-0.5 font-mono text-[11px] text-[#18181B]">
                  N/A
                </code>{" "}
                or{" "}
                <code className="rounded bg-[#ECEAE3] px-1.5 py-0.5 font-mono text-[11px] text-[#18181B]">
                  ?
                </code>
                , mixed casing, and duplicates. Agent 1 profiles every column
                and hands you a structured plan before touching a single row.
              </p>

              <div className="mt-6 overflow-hidden rounded-2xl border border-[#E4E2DA] bg-[#F4F3EF]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/upload-visual.svg"
                  alt="Layered frosted data sheets representing raw, profiled, and cleaned dataset artifacts"
                  className="h-auto w-full object-cover"
                />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.55, delay: 0.08 }}
              className="lg:col-span-7"
            >
              <UploadDropzone />

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-xl border border-[#E4E2DA] bg-white/70 p-4">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5132]" />
                  <div>
                    <p className="text-xs font-semibold text-[#18181B]">
                      Anti-leakage by design
                    </p>
                    <p className="mt-0.5 text-xs text-[#52525B]">
                      Immutable raw Parquet preserved separately from analytics
                      cleaning and ML pipelines.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-[#E4E2DA] bg-white/70 p-4">
                  <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5132]" />
                  <div>
                    <p className="text-xs font-semibold text-[#18181B]">
                      Deterministic math
                    </p>
                    <p className="mt-0.5 text-xs text-[#52525B]">
                      Every null count, skew score, and audit log entry is
                      computed by verified Python code.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        <PipelineShowcase />
      </main>

      <footer className="border-t border-[#E4E2DA] bg-[#F4F3EF]/60">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 py-8 text-xs text-[#71717A] sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#0F5132] text-[10px] font-semibold text-white">
              N
            </span>
            <span className="font-medium text-[#18181B]">Noetrix</span>
            <span>· Automated Data Analytics &amp; AutoML</span>
          </div>
          <p className="font-mono text-[11px]">
            FastAPI · LangGraph · Gemini · Next.js
          </p>
        </div>
      </footer>
    </div>
  );
}
