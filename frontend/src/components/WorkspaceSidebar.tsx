"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  Database,
  FileText,
  FlaskConical,
  History,
  Home,
  LogOut,
  Plus,
  ScanSearch,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  User,
} from "lucide-react";
import { getHealth, listRuns } from "@/lib/api";
import type { HealthStatus, RunHistoryItem } from "@/lib/types";
import { useAuth } from "./AuthContext";

interface WorkspaceSidebarProps {
  activeRunId?: string;
}

export function WorkspaceSidebar({ activeRunId }: WorkspaceSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [recentRuns, setRecentRuns] = useState<RunHistoryItem[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    let active = true;
    listRuns()
      .then((res) => {
        if (active) setRecentRuns((res.runs || []).slice(0, 5));
      })
      .catch(() => {});
    getHealth()
      .then((h) => {
        if (active) setHealth(h);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname, user]);

  const targetRunId = activeRunId || recentRuns[0]?.run_id;
  const runHref = targetRunId ? `/runs/${encodeURIComponent(targetRunId)}` : "/workspace#upload";
  const dashHref = targetRunId
    ? `/runs/${encodeURIComponent(targetRunId)}/dashboard`
    : "/workspace#upload";

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  return (
    <aside
      className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-[#E2E8F0] bg-[#F8FAFC] transition-all duration-300 lg:flex ${
        collapsed ? "w-[74px]" : "w-[268px]"
      }`}
    >
      {/* Top Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-[#E2E8F0] px-4">
        <Link href="/workspace" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] via-[#4338CA] to-[#E11D48] text-xs font-bold text-white shadow-sm">
            N
          </div>
          {!collapsed && (
            <div className="truncate">
              <p className="text-sm font-semibold tracking-tight text-[#0F172A]">
                Noetrix
              </p>
              <p className="font-mono text-[9px] uppercase tracking-wider text-[#64748B]">
                Analytics OS
              </p>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-[#E2E8F0]/60 hover:text-[#0F172A]"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Scrollable Navigation Sections */}
      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {/* Primary CTA */}
        <Link
          href="/workspace#upload"
          className={`flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4338CA] py-2.5 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(37,99,235,0.22)] transition hover:brightness-110 ${
            collapsed ? "px-2" : "px-3.5"
          }`}
        >
          <Plus className="h-4 w-4 shrink-0" />
          {!collapsed && <span>New Dataset</span>}
        </Link>

        {/* Workspace Group */}
        <div>
          {!collapsed && (
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              Workspace
            </p>
          )}
          <nav className="space-y-0.5">
            {[
              { href: "/workspace", label: "Studio Home", icon: Home },
              { href: "/history", label: "Dataset History", icon: History },
            ].map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-[#EEF2FF] text-[#2563EB]"
                      : "text-[#475569] hover:bg-[#E2E8F0]/50 hover:text-[#0F172A]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* 8-Step Analytics Group */}
        <div>
          {!collapsed && (
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              8-Step Analytics
            </p>
          )}
          <nav className="space-y-0.5">
            {[
              { href: runHref, label: "Profiling & Schema", icon: ScanSearch, color: "text-[#2563EB]" },
              { href: runHref, label: "Cleaning Gate (HITL 1)", icon: ShieldCheck, color: "text-[#D97706]" },
              { href: runHref, label: "EDA & Stats Tests", icon: FlaskConical, color: "text-[#0D9488]" },
              { href: dashHref, label: "Power BI Dashboard", icon: BarChart3, color: "text-[#E11D48]" },
              { href: runHref, label: "Grounded Reports", icon: FileText, color: "text-[#4338CA]" },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#475569] transition hover:bg-[#E2E8F0]/50 hover:text-[#0F172A]"
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${item.color}`} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* AutoML & Tuning Group */}
        <div>
          {!collapsed && (
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              AutoML &amp; Tuning
            </p>
          )}
          <nav className="space-y-0.5">
            {[
              { href: runHref, label: "AutoML Model Zoo", icon: Bot, color: "text-[#7C3AED]" },
              { href: runHref, label: "Elbow Clustering", icon: Sparkles, color: "text-[#0D9488]" },
              { href: runHref, label: "Optuna & Explainability", icon: SlidersHorizontal, color: "text-[#2563EB]" },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#475569] transition hover:bg-[#E2E8F0]/50 hover:text-[#0F172A]"
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${item.color}`} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Recent Datasets Quick Jump */}
        {!collapsed && recentRuns.length > 0 && (
          <div>
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              Recent Datasets
            </p>
            <div className="space-y-0.5">
              {recentRuns.slice(0, 4).map((r) => {
                const isCurrent = activeRunId === r.run_id;
                return (
                  <Link
                    key={r.run_id}
                    href={`/runs/${encodeURIComponent(r.run_id)}`}
                    className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition ${
                      isCurrent
                        ? "bg-[#EEF2FF] font-semibold text-[#2563EB]"
                        : "text-[#475569] hover:bg-[#E2E8F0]/50 hover:text-[#0F172A]"
                    }`}
                  >
                    <Database className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{r.dataset_name}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom User & Engine Status Card */}
      <div className="border-t border-[#E2E8F0] p-3">
        {!collapsed && health && (
          <div className="mb-2.5 flex items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[10px] font-mono text-[#475569] border border-[#E2E8F0]">
            <span className="h-2 w-2 rounded-full bg-[#0D9488] animate-pulse-soft" />
            <span className="truncate">
              {health.llm_configured ? health.gemini_model : "Engine ready"}
            </span>
          </div>
        )}

        {user ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-white p-2">
            <div className="flex min-w-0 items-center gap-2">
              <motion.div
                whileHover={{ scale: 1.06 }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2563EB] to-[#4338CA] text-xs font-bold text-white"
              >
                {user.name.slice(0, 1).toUpperCase()}
              </motion.div>
              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#0F172A]">
                    {user.name}
                  </p>
                  <p className="truncate font-mono text-[9px] text-[#64748B]">
                    {user.email}
                  </p>
                </div>
              )}
            </div>
            {!collapsed && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                title="Sign out"
                className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-[#FFF1F2] hover:text-[#E11D48]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : (
          <Link
            href="/login"
            className="flex items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-white py-2 text-xs font-semibold text-[#0F172A] transition hover:border-[#2563EB] hover:text-[#2563EB]"
          >
            <User className="h-3.5 w-3.5" />
            {!collapsed && <span>Sign in</span>}
          </Link>
        )}
      </div>
    </aside>
  );
}
