"use client";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";

export const sales = [
  38, 43, 35, 28, 31, 24, 27, 39, 35, 46, 51, 42, 38, 48, 57, 54, 63, 79, 69,
  65, 75, 88, 83, 94,
];
const prior = [
  24, 30, 28, 19, 21, 16, 20, 27, 28, 31, 33, 29, 25, 36, 39, 42, 38, 50, 47,
  48, 54, 62, 59, 68,
];

export function SalesChart() {
  const [day, setDay] = useState(17);
  const reduced = useReducedMotion();
  const x = ((day + 0.5) / sales.length) * 100;
  return (
    <figure
      className="revenue"
      aria-label="Interactive example of daily revenue"
    >
      <div className="plot">
        {[0, 25, 50, 75, 100].map((n) => (
          <div key={n} className="rule" style={{ bottom: n + "%" }} />
        ))}
        {sales.map((v, i) => (
          <div
            key={i}
            className="column"
            onPointerEnter={() => setDay(i)}
            onClick={() => setDay(i)}
          >
            <motion.div
              className="bar"
              initial={{ scaleY: 0 }}
              whileInView={{ scaleY: 1 }}
              viewport={{ once: true }}
              transition={{
                delay: reduced ? 0 : i * 0.026,
                duration: 0.65,
                ease: [0.2, 0.8, 0.2, 1],
              }}
              style={{ height: v + "%", opacity: i === day ? 1 : 0.58 }}
            >
              <span style={{ height: (100 * prior[i]) / v + "%" }} />
            </motion.div>
          </div>
        ))}
        <svg
          className="trend"
          viewBox="0 0 240 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          <motion.polyline
            points={sales.map((v, i) => i * 10 + 5 + "," + (100 - v)).join(" ")}
            fill="none"
            stroke="#ffb085"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: reduced ? 1 : 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 1.45, ease: "easeInOut" }}
          />
        </svg>
        <motion.div
          className="probe"
          initial={false}
          animate={{ left: x + "%", bottom: sales[day] + "%" }}
          transition={
            reduced
              ? { duration: 0 }
              : { type: "spring", stiffness: 360, damping: 32 }
          }
        >
          <div
            className="bubble"
            style={{
              transform: "translateX(" + -x + "%)",
            }}
          >
            <small>JUN {day + 1} · REVENUE</small>
            <strong>${sales[day]},000</strong>{" "}
            <span>+{Math.round((sales[day] / prior[day] - 1) * 100)}%</span>
          </div>
        </motion.div>
      </div>
      <figcaption>
        <span>Sample sales · June 1–24</span>
        <span>vs. previous year</span>
      </figcaption>
      <input
        type="range"
        aria-label="Explore daily sales"
        min={0}
        max={23}
        value={day}
        aria-valuetext={
          "June " +
          (day + 1) +
          ", $" +
          sales[day] +
          ",000, previous year $" +
          prior[day] +
          ",000"
        }
        onChange={(e) => setDay(Number(e.target.value))}
      />
    </figure>
  );
}
