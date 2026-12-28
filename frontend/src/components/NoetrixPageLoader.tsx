"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";

const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Global route-aware Noetrix Symbol Loader.
 * Plays a crisp, animated geometric Noetrix 'N' stroke-draw + orbital ring sweep
 * on every page load and route navigation.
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

    const duration = 560;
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
        hideTimer = setTimeout(() => setVisible(false), 140);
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
            transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
          }}
          className="fixed inset-0 z-[120] grid place-content-center bg-[#FBFBF9]/95 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0.5 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.06, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center gap-4"
          >
            <div className="relative grid h-28 w-28 place-items-center">
              {/* Outer animated radial sweep ring */}
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 h-full w-full -rotate-90"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="noetrixCobaltGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#2563EB" />
                    <stop offset="50%" stopColor="#4338CA" />
                    <stop offset="100%" stopColor="#E11D48" />
                  </linearGradient>
                </defs>
                <circle
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="2.5"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  stroke="url(#noetrixCobaltGrad)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={CIRCUMFERENCE}
                  strokeDashoffset={offset}
                />
              </svg>

              {/* Animated Noetrix Geometric N Symbol */}
              <div className="grid h-16 w-16 place-items-center rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_10px_30px_rgba(37,99,235,0.16)]">
                <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden="true">
                  <motion.path
                    d="M9 31 V9 L31 31 V9"
                    fill="none"
                    stroke="url(#noetrixCobaltGrad)"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  />
                  <motion.circle
                    cx="9"
                    cy="9"
                    r="2.4"
                    fill="#2563EB"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ delay: 0.12 }}
                  />
                  <motion.circle
                    cx="31"
                    cy="31"
                    r="2.4"
                    fill="#E11D48"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ delay: 0.28 }}
                  />
                </svg>
              </div>
            </div>

            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.18em] text-[#475569] tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] animate-pulse-soft" />
              <span>NOETRIX</span>
              <span className="text-[#2563EB]">{Math.round(progress * 100)}%</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
