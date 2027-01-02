"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

const RADIUS = 45;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function RadialLoader() {
  const [visible, setVisible] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    // Only play the entrance sweep once per browser session
    try {
      if (window.sessionStorage.getItem("noetrix_intro_seen") === "1") {
        const frame = requestAnimationFrame(() => setVisible(false));
        return () => cancelAnimationFrame(frame);
      }
      window.sessionStorage.setItem("noetrix_intro_seen", "1");
    } catch {
      // ignore storage errors
    }

    const duration = 820;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min((now - start) / duration, 1);
      // Cubic ease-out for silky ring sweep
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setTimeout(() => setVisible(false), 180);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const offset = CIRCUMFERENCE * (1 - progress);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="progressbar"
          aria-label="Loading Noetrix workspace"
          aria-valuenow={Math.round(progress * 100)}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.36, ease: [0.22, 1, 0.36, 1] } }}
          className="fixed inset-0 z-[100] grid place-content-center bg-desk-inset"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0.6 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center gap-4"
          >
            <div className="relative grid h-28 w-28 place-items-center">
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 h-full w-full -rotate-90"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="noetrixRingGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#ff996f" />
                    <stop offset="50%" stopColor="#ffd18c" />
                    <stop offset="100%" stopColor="#ff996f" />
                  </linearGradient>
                </defs>
                <circle
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  stroke="#503841"
                  strokeWidth="2.5"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  stroke="url(#noetrixRingGrad)"
                  strokeWidth="2.75"
                  strokeLinecap="round"
                  strokeDasharray={CIRCUMFERENCE}
                  strokeDashoffset={offset}
                />
              </svg>

              <div className="grid h-16 w-16 place-items-center rounded-2xl border border-desk-line bg-desk-panel shadow-[0_6px_24px_rgba(15,81,50,0.08)]">
                <span className="font-semibold tracking-tight text-3xl italic text-desk-accent">
                  N
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.14em] text-desk-body tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-desk-green animate-pulse-soft" />
              <span>NOETRIX</span>
              <span className="text-desk-accent">{Math.round(progress * 100)}%</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
