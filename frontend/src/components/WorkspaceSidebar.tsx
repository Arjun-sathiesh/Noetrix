"use client";

import { useEffect, useState, useRef } from "react";
import { Mark } from "./Signal";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  Table2,
  ListChecks,
  Menu,
  X,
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
  activeSection?: string;
  cleaningPending?: boolean;
}

export function WorkspaceSidebar({
  activeRunId,
  activeSection,
  cleaningPending,
}: WorkspaceSidebarProps) {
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
  const runHref = targetRunId
    ? `/runs/${encodeURIComponent(targetRunId)}`
    : "/workspace#upload";
  const sectionHref = (tab: string) =>
    targetRunId ? runHref + "?tab=" + tab : runHref;
  const dashHref = targetRunId
    ? `/runs/${encodeURIComponent(targetRunId)}/dashboard`
    : "/workspace#upload";

  const drawer = useRef<HTMLDialogElement>(null);
  const groups = [
    {
      title: "Overview",
      items: [
        { href: "/workspace", label: "Dashboard Home", icon: Home },
        { href: "/history", label: "My Datasets", icon: History },
      ],
    },
    {
      title: "Data Intelligence",
      items: [
        {
          href: sectionHref("overview"),
          label: "Data Profiling",
          icon: ScanSearch,
        },
        { href: sectionHref("preview"), label: "Data Preview", icon: Table2 },
        {
          href: sectionHref("cleaning"),
          label: "Smart Cleaning",
          icon: ShieldCheck,
        },
        {
          href: sectionHref("eda"),
          label: "Statistical Analysis",
          icon: FlaskConical,
        },
        { href: dashHref, label: "Visual Explorer", icon: BarChart3 },
        {
          href: sectionHref("insights"),
          label: "Insights & Report",
          icon: FileText,
        },
        {
          href: sectionHref("audit"),
          label: "Audit & Trace",
          icon: ListChecks,
        },
      ],
    },
    {
      title: "Machine Learning",
      items: [
        { href: sectionHref("automl"), label: "AutoML Studio", icon: Bot },
        {
          href: sectionHref("automl"),
          label: "Cluster Discovery",
          icon: Sparkles,
        },
        {
          href: sectionHref("automl"),
          label: "Model Tuning & Insights",
          icon: SlidersHorizontal,
        },
      ],
    },
  ];
  const currentHref =
    activeRunId && activeSection ? sectionHref(activeSection) : pathname;
  const current = groups
    .flatMap((group) => group.items)
    .find((item) => item.href === currentHref);
  const navigation = (mobile: boolean) =>
    groups.map((group) => (
      <div key={group.title}>
        {(mobile || !collapsed) && (
          <p className="mb-2 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-desk-muted">
            {group.title}
          </p>
        )}
        <nav aria-label={group.title} className="section-links space-y-1">
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = item === current;
            return (
              <Link
                key={item.label}
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-label={item.label}
                title={collapsed && !mobile ? item.label : undefined}
                onClick={() => {
                  if (mobile) drawer.current?.close();
                }}
              >
                {active && (
                  <motion.span
                    aria-hidden="true"
                    className="section-highlight"
                    layoutId={mobile ? "mobile-section" : "desktop-section"}
                    initial={{ opacity: 0, scaleX: 0.88 }}
                    animate={{ opacity: 1, scaleX: 1 }}
                    transition={{
                      layout: { type: "spring", stiffness: 420, damping: 35 },
                      duration: 0.2,
                    }}
                  />
                )}
                <Icon size={16} className="shrink-0" />
                {(mobile || !collapsed) && (
                  <span className="truncate">{item.label}</span>
                )}
                {cleaningPending && item.href === sectionHref("cleaning") && (
                  <span
                    aria-label="Approval pending"
                    className="ml-auto size-2 shrink-0 rounded-full bg-amber-300"
                  />
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    ));

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => drawer.current?.showModal()}
        className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full bg-desk-action px-4 py-3 text-xs font-semibold text-desk-canvas shadow-lg lg:hidden"
      >
        <Menu size={16} />
        {current?.label ?? "Menu"}
      </button>
      <dialog
        ref={drawer}
        aria-label="Workspace navigation"
        className="m-0 h-dvh max-h-dvh w-72 space-y-5 overflow-y-auto bg-desk-rail p-4 text-white backdrop:bg-black/60"
      >
        <div className="flex items-center justify-between">
          <strong>Workspace</strong>
          <button
            type="button"
            aria-label="Close navigation"
            className="p-2"
            onClick={() => drawer.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        {navigation(true)}
      </dialog>
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-desk-line bg-desk-rail transition-all duration-300 lg:flex ${
          collapsed ? "w-[74px]" : "w-[268px]"
        }`}
      >
        {/* Top Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-desk-line px-4">
          <Link
            href="/workspace"
            className="flex items-center gap-2.5 overflow-hidden"
          >
            <div className="rounded-xl bg-desk-rail p-1">
              <Mark />
            </div>
            {!collapsed && (
              <div className="truncate">
                <p className="text-sm font-bold tracking-tight text-white">
                  Noetrix
                </p>
                <p className="font-mono text-[9px] uppercase tracking-wider text-desk-muted">
                  Analytics OS
                </p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-1.5 text-desk-muted transition hover:bg-desk-line/60 hover:text-white"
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
            className={`flex items-center justify-center gap-2 rounded-xl bg-desk-action py-2.5 text-xs font-semibold text-desk-on-action shadow-sm hover:-translate-y-0.5 transition hover:bg-desk-hover ${
              collapsed ? "px-2" : "px-3.5"
            }`}
          >
            <Plus className="h-4 w-4 shrink-0" />
            {!collapsed && <span>New Dataset</span>}
          </Link>

          {navigation(false)}

          {/* Recent Datasets Quick Jump */}
          {!collapsed && recentRuns.length > 0 && (
            <div>
              <p className="mb-1.5 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-desk-muted">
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
                          ? "bg-desk-tint font-semibold text-desk-green"
                          : "text-desk-ink hover:bg-desk-line/50 hover:text-white"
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
        <div className="border-t border-desk-line p-3">
          {!collapsed && health && (
            <div className="mb-2.5 flex items-center gap-2 rounded-lg bg-desk-panel px-2.5 py-1.5 text-[10px] font-mono text-desk-ink border border-desk-line">
              <span className="h-2 w-2 rounded-full bg-desk-green animate-pulse-soft" />
              <span className="truncate">
                {health.llm_configured ? health.gemini_model : "Engine ready"}
              </span>
            </div>
          )}

          {user ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-desk-line bg-desk-panel p-2">
              <div className="flex min-w-0 items-center gap-2">
                <motion.div
                  whileHover={{ scale: 1.06 }}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-desk-rail text-xs font-bold text-white"
                >
                  {user.name.slice(0, 1).toUpperCase()}
                </motion.div>
                {!collapsed && (
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {user.name}
                    </p>
                    <p className="truncate font-mono text-[9px] text-desk-muted">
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
                  className="rounded-lg p-1.5 text-desk-muted transition hover:bg-desk-error hover:text-desk-rose"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ) : (
            <Link
              href="/login"
              className="flex items-center justify-center gap-2 rounded-xl border border-desk-line bg-desk-panel py-2 text-xs font-semibold text-white transition hover:border-desk-accent hover:text-desk-accent"
            >
              <User className="h-3.5 w-3.5" />
              {!collapsed && <span>Sign in</span>}
            </Link>
          )}
        </div>
      </aside>
    </>
  );
}
