"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";

const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Global route-aware Noetrix Symbol Loader (flat solid Swiss palette, zero gradients).
 * Uses Motion pathLength SVG draw + radial progress ring on every page load & route change.
 */
export function NoetrixPageLoader() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const startFrame = requestAnimationFrame(() => {
      setVisible(true);
      setProgress(0);
    });

    const duration = 540;
    const start = performance.now();
    let rafId = 0;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;

    const tick = (now: number) => {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        hideTimer = setTimeout(() => setVisible(false), 120);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(startFrame);
      cancelAnimationFrame(rafId);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [pathname]);

  const offset = CIRCUMFERENCE * (1 - progress);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={`loader-${pathname}`}
          role="progressbar"
          aria-label="Loading Noetrix"
          aria-valuenow={Math.round(progress * 100)}
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
          }}
          className="fixed inset-0 z-[120] grid place-content-center bg-[#F6F5F0]"
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0.6 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.05, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 28 }}
            className="flex flex-col items-center gap-4"
          >
            <div className="relative grid h-28 w-28 place-items-center">
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 h-full w-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  stroke="#DFDDD4"
                  strokeWidth="2.5"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  stroke="#E84A27"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={CIRCUMFERENCE}
                  strokeDashoffset={offset}
                />
              </svg>

              <div className="grid h-16 w-16 place-items-center rounded-2xl border-2 border-[#111111] bg-white shadow-[4px_4px_0px_#111111]">
                <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden="true">
                  <motion.path
                    d="M9 31 V9 L31 31 V9"
                    fill="none"
                    stroke="#111111"
                    strokeWidth="3.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                  />
                  <motion.circle
                    cx="9"
                    cy="9"
                    r="2.6"
                    fill="#E84A27"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 500, damping: 20, delay: 0.1 }}
                  />
                  <motion.circle
                    cx="31"
                    cy="31"
                    r="2.6"
                    fill="#E84A27"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 500, damping: 20, delay: 0.24 }}
                  />
                </svg>
              </div>
            </div>

            <div className="flex items-center gap-2 font-mono text-[11px] font-bold tracking-[0.18em] text-[#111111] tabular-nums">
              <span className="h-2 w-2 rounded-full bg-[#E84A27] animate-pulse-soft" />
              <span>NOETRIX</span>
              <span className="text-[#E84A27]">{Math.round(progress * 100)}%</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
