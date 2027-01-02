"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";

function Word({
  word,
  range,
  progress,
  highlight,
}: {
  word: string;
  range: [number, number];
  progress: MotionValue<number>;
  highlight?: boolean;
}) {
  const opacity = useTransform(progress, range, [0.18, 1]);
  const y = useTransform(progress, range, [6, 0]);
  return (
    <motion.span
      style={{ opacity, y }}
      className={`mr-[0.26em] inline-block ${
        highlight ? "italic text-[#5741C4]" : ""
      }`}
    >
      {word}
    </motion.span>
  );
}

/**
 * MotionScore S-grade Scroll Word Reveal pattern from Motion MCP:
 * Words brighten and settle sequentially across the scroll range.
 */
export function ScrollWordReveal({
  text,
  highlightWords = [],
  className = "",
}: {
  text: string;
  highlightWords?: string[];
  className?: string;
}) {
  const ref = useRef<HTMLHeadingElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 0.88", "end 0.55"],
  });

  const words = text.split(" ");
  const highlights = new Set(highlightWords.map((w) => w.toLowerCase()));

  return (
    <h2 ref={ref} className={className}>
      {words.map((word, idx) => {
        const start = idx / words.length;
        const end = Math.min(1, start + 1 / words.length);
        const clean = word.replace(/[^a-zA-Z0-9-]/g, "").toLowerCase();
        return (
          <Word
            key={`${word}-${idx}`}
            word={word}
            range={[start, end]}
            progress={scrollYProgress}
            highlight={highlights.has(clean)}
          />
        );
      })}
    </h2>
  );
}
