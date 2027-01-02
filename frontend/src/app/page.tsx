"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  ArrowDown,
  ArrowRight,
  FileSpreadsheet,
  Check,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Mark } from "@/components/Signal";
import { SalesChart, sales } from "@/components/SalesChart";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";

const stages = [
  [
    "Profile",
    "Scan the file for missing values, unexpected formats and duplicate records.",
  ],
  [
    "Clean",
    "Review the suggested fixes. Here, removing a duplicate leaves one record for each day.",
  ],
  [
    "Explore",
    "Inspect the daily totals. June 24 had the highest revenue at $94,000.",
  ],
  [
    "Model",
    "Set a prediction goal and compare models. In this example, the lowest validation error wins.",
  ],
];
const rows = [0, 1, 1, 2, 3];

function Walkthrough() {
  const [stage, setStage] = useState(0);
  const reduced = useReducedMotion();
  return (
    <section className="walk" id="workflow">
      <div className="frame">
        <div className="eyebrow">01 / Analysis walkthrough</div>
        <h2>
          Inside an <em>analysis.</em>
        </h2>
        <div className="walk-grid">
          <div>
            {stages.map(([name, desc], i) => (
              <button
                key={name}
                className="phase"
                onClick={() => setStage(i)}
                aria-expanded={stage === i}
              >
                <span>
                  <small>0{i + 1}</small>
                  {name}
                  {stage === i && (
                    <motion.i
                      layoutId="phase"
                      transition={{
                        type: "spring",
                        stiffness: 340,
                        damping: 30,
                      }}
                    />
                  )}
                </span>
                <motion.span
                  initial={false}
                  animate={{
                    height: stage === i ? "auto" : 0,
                    opacity: stage === i ? 1 : 0,
                  }}
                >
                  <span>{desc}</span>
                </motion.span>
              </button>
            ))}
          </div>
          <div className="sample">
            <div className="file-title">
              <FileSpreadsheet size={19} /> sales.csv{" "}
              <small>Illustrative data</small>
            </div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={stage < 2 ? "table" : stage}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.24 }}
              >
                {stage < 2 ? (
                  <>
                    <div className="record">
                      <span>Date</span>
                      <span>Revenue</span>
                      <span>Status</span>
                    </div>
                    <AnimatePresence>
                      {rows.map((d, i) =>
                        stage === 1 && i === 2 ? null : (
                          <motion.div
                            layout
                            key={i}
                            exit={{ opacity: 0, x: 40, height: 0 }}
                            className={"record " + (i === 2 ? "duplicate" : "")}
                          >
                            <span>Jun 0{d + 1}</span>
                            <span>${sales[d]},000</span>
                            <span>
                              {i === 2 ? "Duplicate" : <Check size={16} />}
                            </span>
                          </motion.div>
                        ),
                      )}
                    </AnimatePresence>
                    <p className="note">
                      {stage === 0
                        ? "25 rows scanned · 1 duplicate"
                        : "24 unique rows · 1 duplicate removed"}
                    </p>
                  </>
                ) : stage === 2 ? (
                  <SalesChart />
                ) : (
                  <>
                    <p className="note">
                      Forecast revenue · Mean absolute error
                    </p>
                    {[
                      "Linear regression",
                      "Random forest",
                      "Gradient boosting",
                    ].map((name, i) => (
                      <div className="score" key={name}>
                        <span>
                          {name}
                          <b>
                            ${[5100, 3800, 3200][i].toLocaleString("en-US")}
                          </b>
                        </span>
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ delay: reduced ? 0 : i * 0.13 }}
                          style={{ width: [100, 74.51, 62.75][i] + "%" }}
                        />
                      </div>
                    ))}
                  </>
                )}
              </motion.div>
            </AnimatePresence>
            <button
              className="advance"
              onClick={() => setStage((stage + 1) % 4)}
            >
              {
                [
                  "Remove duplicate",
                  "Chart revenue",
                  "Compare models",
                  "Replay example",
                ][stage]
              }
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const { user } = useAuth();
  const href = user ? "/workspace" : "/login";
  const reduced = useReducedMotion();
  return (
    <main className="nx">
      <ScrollProgressBar />
      <header className="frame">
        <Link href="/" className="nx-brand">
          <Mark />
          Noetrix
        </Link>
        <nav>
          <a href="#workflow">How it works</a>
          <a href="#capabilities">Capabilities</a>
        </nav>
        <Link href={href} className="entry">
          {user ? "Workspace" : "Log in"}
          <ArrowUpRight size={16} />
        </Link>
      </header>
      <section className="cover">
        <div className="intro frame">
          <div className="eyebrow">
            <i />
            Multi-agent data analytics
          </div>
          <h1>
            {["From raw data", "to clear answers."].map((line, i) => (
              <span key={line}>
                <motion.span
                  initial={{ y: reduced ? 0 : "105%" }}
                  animate={{ y: 0 }}
                  transition={{
                    duration: 0.85,
                    delay: 0.24 + i * 0.12,
                    ease: [0.2, 0.8, 0.2, 1],
                  }}
                >
                  {i ? <em>{line}</em> : line}
                </motion.span>
              </span>
            ))}
          </h1>
          <p>
            Upload a dataset. Noetrix agents clean it, uncover trends and
            compare predictive models, with your approval at each key step.
          </p>
          <div className="actions">
            <Link href={href} className="primary">
              {user ? "Open workspace" : "Start analyzing"}
              <ArrowUpRight size={19} />
            </Link>
            <a href="#workflow">
              Try the demo <ArrowDown size={16} />
            </a>
          </div>
        </div>
        <SalesChart />
      </section>
      <Walkthrough />
      <section className="frame capabilities" id="capabilities">
        <div className="eyebrow">02 / Capabilities</div>
        <h2>
          What you <em>take away.</em>
        </h2>
        {[
          [
            "A clean dataset",
            "Review changes before applying them, then export the cleaned rows as CSV.",
          ],
          [
            "An interactive dashboard",
            "Filter charts, investigate relationships and download a report of the findings.",
          ],
          [
            "A trained model",
            "Compare validation scores, tune the model and download it with a Python prediction script.",
          ],
        ].map(([name, body], i) => (
          <motion.article
            key={name}
            initial={{ opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
          >
            <small>0{i + 1}</small>
            <h3>{name}</h3>
            <p>{body}</p>
          </motion.article>
        ))}
      </section>
      <footer className="frame">
        <Link href="/" className="nx-brand">
          <Mark />
          Noetrix
        </Link>
        <Link href={href} className="primary">
          Open Noetrix <ArrowUpRight size={18} />
        </Link>
      </footer>
    </main>
  );
}
