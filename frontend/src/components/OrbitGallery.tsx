"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";

interface OrbitCardItem {
  id: string;
  tag: string;
  title: string;
  metric: string;
  accent: string;
  soft: string;
  border: string;
  visual: "bars" | "line" | "heatmap" | "scatter" | "donut" | "waterfall" | "waves" | "ledger" | "clusters";
}

const ORBIT_CARDS: OrbitCardItem[] = [
  {
    id: "profile",
    tag: "STEP 02",
    title: "Schema Profile",
    metric: "14 cols · 98% valid",
    accent: "#0F5132",
    soft: "#E6F5EE",
    border: "#B7DFCA",
    visual: "ledger",
  },
  {
    id: "clean",
    tag: "STEP 03",
    title: "Outlier Cap",
    metric: "IQR · 42 trimmed",
    accent: "#D95D39",
    soft: "#FDEFEA",
    border: "#F4C6B7",
    visual: "scatter",
  },
  {
    id: "corr",
    tag: "STEP 04",
    title: "Correlations",
    metric: "r = 0.84 strong",
    accent: "#1D4ED8",
    soft: "#EAF1FF",
    border: "#BFD4FF",
    visual: "heatmap",
  },
  {
    id: "dist",
    tag: "STEP 05",
    title: "Normality Test",
    metric: "p = 0.004 skew",
    accent: "#0F766E",
    soft: "#E6F6F4",
    border: "#B0E1DC",
    visual: "waves",
  },
  {
    id: "viz",
    tag: "STEP 06",
    title: "Trend Signal",
    metric: "+24.8% QoQ",
    accent: "#C27803",
    soft: "#FEF4DD",
    border: "#F6D99A",
    visual: "line",
  },
  {
    id: "automl",
    tag: "AGENT 7",
    title: "Model Zoo",
    metric: "XGB · 0.941 AUC",
    accent: "#7C3AED",
    soft: "#F3EEFF",
    border: "#D8C6FC",
    visual: "bars",
  },
  {
    id: "shap",
    tag: "AGENT 8",
    title: "SHAP Drivers",
    metric: "Top 5 features",
    accent: "#BE185D",
    soft: "#FDF0F6",
    border: "#F5C2D9",
    visual: "waterfall",
  },
  {
    id: "balance",
    tag: "QUALITY",
    title: "Class Split",
    metric: "62% / 38%",
    accent: "#0F766E",
    soft: "#E6F6F4",
    border: "#B0E1DC",
    visual: "donut",
  },
  {
    id: "cluster",
    tag: "DISCOVERY",
    title: "Segments",
    metric: "k = 4 clusters",
    accent: "#1D4ED8",
    soft: "#EAF1FF",
    border: "#BFD4FF",
    visual: "clusters",
  },
];

function MiniCardArtwork({ type, accent }: { type: OrbitCardItem["visual"]; accent: string }) {
  switch (type) {
    case "bars":
      return (
        <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
          {[18, 34, 48, 56, 40, 62].map((h, i) => (
            <rect
              key={i}
              x={8 + i * 18}
              y={64 - h}
              width="12"
              height={h}
              rx="3"
              fill={accent}
              fillOpacity={0.35 + i * 0.12}
            />
          ))}
        </svg>
      );
    case "line":
      return (
        <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
          <path
            d="M4 54 C 22 48, 32 34, 48 38 C 66 42, 76 18, 96 14 C 106 12, 112 8, 116 6"
            fill="none"
            stroke={accent}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="96" cy="14" r="4.5" fill={accent} />
          <path
            d="M4 54 C 22 48, 32 34, 48 38 C 66 42, 76 18, 96 14 C 106 12, 112 8, 116 6 L116 66 L4 66 Z"
            fill={accent}
            fillOpacity="0.14"
          />
        </svg>
      );
    case "heatmap":
      return (
        <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
          {[0.9, 0.4, 0.2, 0.7, 0.35, 0.85, 0.55, 0.25, 0.2, 0.6, 0.95, 0.5].map((op, idx) => {
            const col = idx % 4;
            const row = Math.floor(idx / 4);
            return (
              <rect
                key={idx}
                x={10 + col * 26}
                y={6 + row * 19}
                width="21"
                height="15"
                rx="3"
                fill={accent}
                fillOpacity={op}
              />
            );
          })}
        </svg>
      );
    case "scatter":
      return (
        <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
          {[
            [18, 48, 4], [30, 42, 5], [42, 34, 4], [52, 38, 3.5],
            [64, 28, 5], [76, 24, 4], [88, 18, 5.5], [100, 12, 4], [96, 46, 5],
          ].map(([cx, cy, r], idx) => (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r={r}
              fill={idx === 8 ? "#18181B" : accent}
              fillOpacity={idx === 8 ? 0.35 : 0.78}
            />
          ))}
        </svg>
      );
    case "donut":
      return (
        <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
          <circle cx="60" cy="34" r="22" fill="none" stroke={accent} strokeWidth="9" strokeOpacity="0.2" />
          <circle
            cx="60"
            cy="34"
            r="22"
            fill="none"
            stroke={accent}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray="86 140"
            transform="rotate(-90 60 34)"
          />
          <circle cx="60" cy="34" r="4" fill={accent} />
        </svg>
      );
    case "waterfall":
      return (
        <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
          {[
            { y: 8, w: 68, x: 24, op: 0.95 },
            { y: 21, w: 50, x: 34, op: 0.7 },
            { y: 34, w: 38, x: 20, op: 0.55 },
            { y: 47, w: 58, x: 30, op: 0.85 },
          ].map((b, i) => (
            <rect key={i} x={b.x} y={b.y} width={b.w} height="9" rx="3" fill={accent} fillOpacity={b.op} />
          ))}
        </svg>
      );
    case "waves":
      return (
        <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
          <path
            d="M4 56 Q 34 56, 48 24 T 74 24 T 116 56 Z"
            fill={accent}
            fillOpacity="0.22"
          />
          <path
            d="M4 56 Q 34 56, 48 24 T 74 24 T 116 56"
            fill="none"
            stroke={accent}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case "clusters":
      return (
        <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
          <circle cx="30" cy="24" r="14" fill="#1D4ED8" fillOpacity="0.18" />
          <circle cx="30" cy="24" r="4" fill="#1D4ED8" />
          <circle cx="80" cy="22" r="12" fill="#D95D39" fillOpacity="0.22" />
          <circle cx="80" cy="22" r="4" fill="#D95D39" />
          <circle cx="56" cy="48" r="14" fill="#0F5132" fillOpacity="0.18" />
          <circle cx="56" cy="48" r="4" fill="#0F5132" />
          <circle cx="98" cy="48" r="10" fill="#7C3AED" fillOpacity="0.2" />
          <circle cx="98" cy="48" r="3.5" fill="#7C3AED" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
          {[10, 26, 42, 56].map((y, i) => (
            <g key={y}>
              <rect x="10" y={y} width="26" height="7" rx="3" fill={accent} fillOpacity="0.85" />
              <rect x="44" y={y} width={58 - i * 8} height="7" rx="3" fill={accent} fillOpacity="0.28" />
            </g>
          ))}
        </svg>
      );
  }
}

export function OrbitGallery() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });

  // Scroll-driven tilt & gentle horizontal sweep inspired by aabonsmit's 3D folio orbit
  const scrollRotateY = useTransform(scrollYProgress, [0, 1], [-28, 28]);
  const scrollY = useTransform(scrollYProgress, [0, 1], [18, -18]);

  const count = ORBIT_CARDS.length;

  return (
    <section
      ref={sectionRef}
      className="relative mx-auto max-w-6xl overflow-hidden border-t border-[#E4E2DA] px-6 py-24"
    >
      {/* Subtle warm colorful studio backdrop halos */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 left-1/4 h-72 w-72 rounded-full bg-[#10B981]/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-1/4 h-72 w-72 rounded-full bg-[#D95D39]/10 blur-3xl"
      />

      <div className="relative z-10 mx-auto mb-10 max-w-2xl text-center">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#0F766E]">
          Live artifact orbit
        </p>
        <h2 className="mt-3 font-serif text-4xl leading-[1.08] tracking-tight text-[#18181B] sm:text-5xl">
          Every run creates a{" "}
          <span className="italic text-[#D95D39]">living folio</span> of
          verified outputs.
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-[#52525B]">
          Scroll to tilt the orbit, or hover any card to pause and inspect the
          deterministic artifacts our agents generate.
        </p>
      </div>

      {/* 3D Perspective Orbiting Ring */}
      <motion.div
        style={{ y: scrollY }}
        className="orbit-stage orbit-perspective relative mx-auto flex h-[340px] w-full items-center justify-center sm:h-[390px]"
      >
        <motion.div
          style={{ rotateY: scrollRotateY, transformStyle: "preserve-3d" }}
          className="relative flex h-full w-full items-center justify-center"
        >
          <div
            className="orbit-ring relative h-[210px] w-[162px] sm:h-[228px] sm:w-[176px]"
            style={{ transformStyle: "preserve-3d" }}
          >
            {ORBIT_CARDS.map((card, i) => {
              const angle = (360 / count) * i;
              return (
                <div
                  key={card.id}
                  style={{
                    transform: `rotateY(${angle}deg) translateZ(var(--orbit-radius, 290px))`,
                    borderColor: card.border,
                    backgroundColor: "#FFFFFF",
                  }}
                  className="absolute inset-0 flex flex-col justify-between rounded-2xl border p-3.5 shadow-[0_14px_34px_rgba(24,24,27,0.09)] transition-shadow duration-300 hover:shadow-[0_20px_48px_rgba(24,24,27,0.16)]"
                >
                  <div className="flex items-center justify-between">
                    <span
                      style={{ color: card.accent, backgroundColor: card.soft }}
                      className="rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider"
                    >
                      {card.tag}
                    </span>
                    <span
                      style={{ backgroundColor: card.accent }}
                      className="h-2 w-2 rounded-full animate-pulse-soft"
                    />
                  </div>

                  <div
                    style={{ backgroundColor: card.soft }}
                    className="my-2.5 flex-1 overflow-hidden rounded-xl p-2"
                  >
                    <MiniCardArtwork type={card.visual} accent={card.accent} />
                  </div>

                  <div>
                    <p className="text-[13px] font-semibold leading-tight text-[#18181B]">
                      {card.title}
                    </p>
                    <p
                      style={{ color: card.accent }}
                      className="mt-0.5 font-mono text-[10px] font-medium"
                    >
                      {card.metric}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>
      </motion.div>

      <style jsx>{`
        .orbit-stage {
          --orbit-radius: 235px;
        }
        @media (min-width: 640px) {
          .orbit-stage {
            --orbit-radius: 330px;
          }
        }
        @media (min-width: 1024px) {
          .orbit-stage {
            --orbit-radius: 390px;
          }
        }
      `}</style>
    </section>
  );
}
