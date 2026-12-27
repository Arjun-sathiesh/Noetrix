"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { RefreshCw } from "lucide-react";
import { getHealth } from "@/lib/api";
import type { HealthStatus } from "@/lib/types";

export function Navbar() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [offline, setOffline] = useState(false);

  const checkHealth = useCallback(async () => {
    setChecking(true);
    try {
      const data = await getHealth();
      setHealth(data);
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      setTimeout(() => setChecking(false), 450);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getHealth()
      .then((data) => {
        if (active) {
          setHealth(data);
          setOffline(false);
        }
      })
      .catch(() => {
        if (active) setOffline(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-[#E4E2DA]/80 bg-[#FAF9F7]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-[#0F5132] to-[#0F766E] text-xs font-semibold tracking-tight text-white shadow-sm transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3">
            N
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-[#18181B]">
            Noetrix
          </span>
          <span className="hidden rounded-full border border-[#B7DFCA] bg-[#E6F5EE] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#0F5132] sm:inline-block">
            Studio
          </span>
        </Link>

        <nav className="flex items-center gap-5 text-sm text-[#52525B]">
          <Link
            href="/#upload"
            className="hidden transition-colors hover:text-[#18181B] sm:inline-block"
          >
            Upload
          </Link>
          <Link
            href="/#pipeline"
            className="hidden transition-colors hover:text-[#18181B] sm:inline-block"
          >
            Pipeline
          </Link>

          <button
            type="button"
            onClick={() => void checkHealth()}
            title="Refresh backend connection status"
            className="inline-flex items-center gap-2 rounded-full border border-[#E4E2DA] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:border-[#CBC8BE] active:scale-[0.98]"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                offline
                  ? "bg-[#B45309]"
                  : health
                  ? "bg-[#0F5132]"
                  : "bg-[#A1A1AA]"
              }`}
            />
            <span className="font-mono text-[11px]">
              {offline
                ? "API offline"
                : health
                ? health.llm_configured
                  ? `${health.gemini_model}`
                  : "Engine ready"
                : "Checking"}
            </span>
            <motion.span
              animate={{ rotate: checking ? 360 : 0 }}
              transition={{ duration: 0.55, ease: "easeInOut" }}
              className="inline-flex text-[#71717A]"
            >
              <RefreshCw className="h-3 w-3" />
            </motion.span>
          </button>
        </nav>
      </div>
    </header>
  );
}
