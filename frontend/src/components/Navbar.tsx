"use client";

import { useCallback, useEffect, useState } from "react";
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
    <header className="sticky top-0 z-40 border-b border-[#DFDDD4] bg-[#F6F5F0]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[#111111] bg-[#E84A27] text-xs font-bold tracking-tight text-white shadow-[2px_2px_0px_#111111] transition-transform duration-200 group-hover:-translate-y-0.5">
            N
          </div>
          <span className="text-[15px] font-bold tracking-tight text-[#111111]">
            Noetrix
          </span>
          <span className="hidden rounded-full border border-[#DFDDD4] bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#444440] sm:inline-block">
            Analytics OS
          </span>
        </Link>

        <nav className="flex items-center gap-3 text-sm text-[#444440] sm:gap-5">
          <Link
            href="/#how-it-works"
            className="hidden font-medium transition-colors hover:text-[#E84A27] md:inline-block"
          >
            How it works
          </Link>
          <Link
            href="/#pipeline"
            className="hidden font-medium transition-colors hover:text-[#E84A27] md:inline-block"
          >
            9 Agents
          </Link>
          {user && (
            <>
              <Link
                href="/workspace"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E84A27] transition hover:text-[#C93A1B]"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Workspace</span>
              </Link>
              <Link
                href="/history"
                className="hidden items-center gap-1.5 text-xs font-medium text-[#444440] transition hover:text-[#111111] sm:inline-flex"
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
            className="hidden items-center gap-2 rounded-full border border-[#DFDDD4] bg-white px-3 py-1.5 text-xs font-medium text-[#111111] transition hover:border-[#111111] active:scale-[0.98] sm:inline-flex"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                offline
                  ? "bg-[#E84A27]"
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
              className="inline-flex text-[#71716A]"
            >
              <RefreshCw className="h-3 w-3" />
            </motion.span>
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/workspace"
                className="inline-flex items-center gap-2 rounded-full border border-[#111111] bg-white px-2.5 py-1 text-xs font-semibold text-[#111111] transition hover:bg-[#FEF0EC]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#E84A27] text-[10px] font-bold text-white">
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
                className="rounded-full border border-[#DFDDD4] bg-white p-1.5 text-[#71716A] transition hover:border-[#E84A27] hover:text-[#E84A27]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-[#E84A27] px-4 py-1.5 text-xs font-semibold text-white shadow-[2px_2px_0px_#111111] transition hover:bg-[#C93A1B]"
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
