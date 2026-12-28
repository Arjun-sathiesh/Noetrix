"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, History, LayoutDashboard, LogOut, RefreshCw } from "lucide-react";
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
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0]/80 bg-[#FBFBF9]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] via-[#4338CA] to-[#E11D48] text-xs font-bold tracking-tight text-white shadow-[0_4px_14px_rgba(37,99,235,0.28)] transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3">
            N
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-[#0F172A]">
            Noetrix
          </span>
          <span className="hidden rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#4338CA] sm:inline-block">
            Analytics OS
          </span>
        </Link>

        <nav className="flex items-center gap-3 text-sm text-[#475569] sm:gap-5">
          <Link
            href="/#how-it-works"
            className="hidden transition-colors hover:text-[#2563EB] md:inline-block"
          >
            How it works
          </Link>
          <Link
            href="/#pipeline"
            className="hidden transition-colors hover:text-[#2563EB] md:inline-block"
          >
            9 Agents
          </Link>
          {user && (
            <>
              <Link
                href="/workspace"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] transition hover:text-[#1D4ED8]"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Workspace</span>
              </Link>
              <Link
                href="/history"
                className="hidden items-center gap-1.5 text-xs font-medium text-[#475569] transition hover:text-[#0F172A] sm:inline-flex"
              >
                <History className="h-3.5 w-3.5" />
                <span>History</span>
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => void checkHealth()}
            title="Refresh backend connection status"
            className="hidden items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] shadow-sm transition hover:border-[#CBD5E1] active:scale-[0.98] sm:inline-flex"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                offline
                  ? "bg-[#E11D48]"
                  : health
                  ? "bg-[#0D9488] animate-pulse-soft"
                  : "bg-[#94A3B8]"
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
              className="inline-flex text-[#64748B]"
            >
              <RefreshCw className="h-3 w-3" />
            </motion.span>
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/workspace"
                className="inline-flex items-center gap-2 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-1 text-xs font-semibold text-[#4338CA] transition hover:bg-[#E0E7FF]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-[#2563EB] to-[#4338CA] text-[10px] font-bold text-white">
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
                className="rounded-full border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:border-[#FECDD3] hover:text-[#E11D48]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#4338CA] px-4 py-1.5 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(37,99,235,0.28)] transition hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.98]"
            >
              <span>Log in</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
