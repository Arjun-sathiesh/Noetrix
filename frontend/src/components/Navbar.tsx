"use client";


import { useCallback, useEffect, useState } from "react";
import { Mark } from "./Signal";
import Link from "next/link";
import { motion } from "motion/react";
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
    <header className="sticky top-0 z-40 border-b border-[#D4E2E6] bg-[#EFF5F6]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="rounded-xl bg-[#102733] p-1"><Mark/></div>
          <span className="text-[15px] font-bold tracking-tight text-[#102733]">
            Noetrix
          </span>
          <span className="hidden rounded-full border border-[#D4E2E6] bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#405966] sm:inline-block">
            Analytics OS
          </span>
        </Link>

        <nav className="flex items-center gap-3 text-sm text-[#405966] sm:gap-5">
          <Link
            href="/#studio"
            className="hidden font-medium transition-colors hover:text-[#006D62] md:inline-block"
          >
            Analysis demo
          </Link>
          {user && (
            <>
              <Link
                href="/workspace"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#006D62] transition hover:text-[#004F47]"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Workspace</span>
              </Link>
              <Link
                href="/history"
                className="hidden items-center gap-1.5 text-xs font-medium text-[#405966] transition hover:text-[#102733] sm:inline-flex"
              >
                <History className="h-3.5 w-3.5" />
                <span>My Datasets</span>
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => void checkHealth()}
            title="Refresh backend connection status"
            className="hidden items-center gap-2 rounded-full border border-[#D4E2E6] bg-white px-3 py-1.5 text-xs font-medium text-[#102733] transition hover:border-[#102733] active:scale-[0.98] sm:inline-flex"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                offline
                  ? "bg-[#006D62]"
                  : health
                  ? "bg-[#15803D] animate-pulse-soft"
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
              className="inline-flex text-[#526E79]"
            >
              <RefreshCw className="h-3 w-3" />
            </motion.span>
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/workspace"
                className="inline-flex items-center gap-2 rounded-full border border-[#102733] bg-white px-2.5 py-1 text-xs font-semibold text-[#102733] transition hover:bg-[#DBF5EF]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#006D62] text-[10px] font-bold text-white">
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
                className="rounded-full border border-[#D4E2E6] bg-white p-1.5 text-[#526E79] transition hover:border-[#006D62] hover:text-[#006D62]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#102733] bg-[#006D62] px-4 py-1.5 text-xs font-semibold text-white shadow-[2px_2px_0px_#102733] transition hover:bg-[#004F47]"
              >
                <span>Log in</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </motion.div>
          )}
        </nav>
      </div>
    </header>
  );
}
