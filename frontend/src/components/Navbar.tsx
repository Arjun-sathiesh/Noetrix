"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { History, LogOut, RefreshCw, User } from "lucide-react";
import { getHealth } from "@/lib/api";
import type { HealthStatus } from "@/lib/types";
import { useAuth } from "./AuthContext";

export function Navbar() {
  const { user, logout } = useAuth();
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
    <header className="sticky top-0 z-40 border-b border-[#E4E2DA]/80 bg-[#FAF9F7]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#0F5132] to-[#0F766E] text-xs font-bold tracking-tight text-white shadow-sm transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3">
            N
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-[#18181B]">
            Noetrix
          </span>
          <span className="hidden rounded-full border border-[#B7DFCA] bg-[#E6F5EE] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#0F5132] sm:inline-block">
            Studio
          </span>
        </Link>

        <nav className="flex items-center gap-3 text-sm text-[#52525B] sm:gap-5">
          <Link
            href="/#upload"
            className="hidden transition-colors hover:text-[#18181B] md:inline-block"
          >
            Upload
          </Link>
          <Link
            href="/#pipeline"
            className="hidden transition-colors hover:text-[#18181B] md:inline-block"
          >
            Pipeline
          </Link>
          <Link
            href="/history"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] transition-colors hover:text-[#0F5132]"
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">History</span>
          </Link>

          <button
            type="button"
            onClick={() => void checkHealth()}
            title="Refresh backend connection status"
            className="hidden items-center gap-2 rounded-full border border-[#E4E2DA] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:border-[#CBC8BE] active:scale-[0.98] sm:inline-flex"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                offline
                  ? "bg-[#D95D39]"
                  : health
                  ? "bg-[#10B981] animate-pulse-soft"
                  : "bg-[#A1A1AA]"
              }`}
            />
            <span className="font-mono text-[10px]">
              {offline
                ? "API offline"
                : health
                ? health.llm_configured
                  ? health.gemini_model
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

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/history"
                className="inline-flex items-center gap-2 rounded-full border border-[#B7DFCA] bg-[#E6F5EE] px-2.5 py-1 text-xs font-semibold text-[#0F5132] transition hover:bg-[#D5EDE0]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0F5132] text-[10px] font-bold text-white">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[90px] truncate sm:inline">
                  {user.name.split(" ")[0]}
                </span>
              </Link>
              <button
                type="button"
                onClick={() => void logout()}
                title="Sign out"
                className="rounded-full border border-[#E4E2DA] bg-white p-1.5 text-[#71717A] transition hover:border-[#F4C6B7] hover:text-[#D95D39]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#18181B] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0F5132]"
            >
              <User className="h-3.5 w-3.5" />
              <span>Sign in</span>
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
