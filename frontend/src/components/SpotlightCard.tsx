"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  spotlightColor?: string;
  style?: React.CSSProperties;
  delay?: number;
}

/**
 * Flat Swiss tactile spring card (zero radial gradients).
 * Uses Motion spring physics for snappy hover lift & press feedback.
 */
export function SpotlightCard({
  children,
  className = "",
  style,
  delay = 0,
}: SpotlightCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      whileHover={{ y: -5, transition: { type: "spring", stiffness: 420, damping: 24 } }}
      whileTap={{ scale: 0.99 }}
      transition={{ duration: 0.42, delay, ease: [0.22, 1, 0.36, 1] }}
      style={style}
      className={`group relative overflow-hidden ${className}`}
    >
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}
