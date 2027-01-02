"use client";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { Mark } from "./Signal";

export function NoetrixPageLoader() {
  const path = usePathname();
  const reduced = useReducedMotion();
  if (reduced) return null;
  return (
    <motion.div
      key={path}
      aria-hidden
      className={
        path === "/" || path === "/login"
          ? "nx-loader"
          : "nx-loader studio-loader"
      }
      initial={{ clipPath: "inset(0 0 0 0)" }}
      animate={{ clipPath: "inset(0 0 100% 0)" }}
      transition={{ delay: 0.42, duration: 0.4, ease: [0.76, 0, 0.24, 1] }}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1.6, opacity: 1 }}
        transition={{ duration: 0.44 }}
      >
        <Mark />
      </motion.div>
      <div className="flex h-12 items-end gap-1">
        {[8, 15, 11, 18, 25, 19, 27, 35].map((height, i) => (
          <motion.i
            key={i}
            className="w-1 rounded-full bg-[#ff946c]"
            initial={{ height: 3 }}
            animate={{ height: [3, height, 3] }}
            transition={{ duration: 0.39, delay: i * 0.016 }}
          />
        ))}
      </div>
    </motion.div>
  );
}
