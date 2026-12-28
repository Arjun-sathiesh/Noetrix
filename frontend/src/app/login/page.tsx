"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential: string }) => void;
          }) => void;
          prompt: () => void;
        };
      };
    };
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { user, login, signup, loginWithGoogleToken } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

  useEffect(() => {
    if (user) {
      router.replace("/workspace");
    }
  }, [user, router]);

  useEffect(() => {
    if (!googleClientId) return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      window.google?.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (resp) => {
          setError(null);
          setSubmitting(true);
          try {
            await loginWithGoogleToken(resp.credential);
            router.push("/workspace");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Google Sign-In failed.");
          } finally {
            setSubmitting(false);
          }
        },
      });
    };
    document.body.appendChild(script);
    return () => {
      document.body.removeChild(script);
    };
  }, [googleClientId, loginWithGoogleToken, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await signup(email, name, password);
      }
      router.push("/workspace");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = () => {
    setError(null);
    if (!googleClientId) {
      setInfo(
        "To enable live Google Sign-In, set GOOGLE_CLIENT_ID in backend/.env and NEXT_PUBLIC_GOOGLE_CLIENT_ID in frontend/.env.local. Email & password sign-in works immediately right now!"
      );
      return;
    }
    if (window.google?.accounts.id) {
      window.google.accounts.id.prompt();
    } else {
      setInfo("Google Sign-In script is still loading. Try again in a moment.");
    }
  };

  return (
    <div className="min-h-screen bg-[#FBFBF9] lg:grid lg:grid-cols-12">
      {/* Left Animated Editorial Studio Showcase */}
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#1D4ED8] p-12 text-white lg:col-span-6 lg:flex lg:flex-col lg:justify-between">
        {/* Ambient animated studio orbs */}
        <motion.div
          animate={{ x: [0, 18, 0], y: [0, -14, 0] }}
          transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
          className="pointer-events-none absolute -top-24 right-0 h-80 w-80 rounded-full bg-[#0D9488]/25 blur-3xl"
        />
        <motion.div
          animate={{ x: [0, -22, 0], y: [0, 18, 0] }}
          transition={{ duration: 11, repeat: Infinity, ease: "easeInOut" }}
          className="pointer-events-none absolute -bottom-24 -left-10 h-80 w-80 rounded-full bg-[#E11D48]/25 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] to-[#E11D48] text-sm font-bold text-white shadow-md">
              N
            </div>
            <span className="text-lg font-semibold tracking-tight">Noetrix</span>
          </Link>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 font-mono text-[10px] uppercase tracking-widest backdrop-blur">
            Multi-Agent Studio
          </span>
        </div>

        <div className="relative z-10 my-auto max-w-md space-y-6">
          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="font-serif text-5xl leading-[1.06] tracking-tight"
          >
            Your datasets, dashboards &amp; models—{" "}
            <span className="italic text-[#A7F3D0]">saved forever.</span>
          </motion.h1>
          <p className="text-sm leading-relaxed text-white/80">
            Sign in to keep a private history of every uploaded file, resume
            cleaned pipelines, reopen Power BI–style dashboards, and download
            tuned `.joblib` models anytime.
          </p>

          {/* Animated floating preview cards */}
          <div className="grid gap-3 pt-2">
            {[
              {
                icon: ShieldCheck,
                title: "Persistent Run History",
                desc: "Every run, report & model stays saved in SQLite across restarts.",
              },
              {
                icon: BarChart3,
                title: "Instant BI Dashboards",
                desc: "Reopen cross-filtered Plotly visuals and custom charts in one click.",
              },
              {
                icon: Sparkles,
                title: "Optuna + Explainability",
                desc: "Keep tuned models, Elbow curves & `predict.py` scripts organized.",
              },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.15 + idx * 0.1, duration: 0.45 }}
                  className="flex items-start gap-3 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md"
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                    <Icon className="h-4 w-4 text-[#A7F3D0]" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-white/75">{item.desc}</p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>

        <p className="relative z-10 font-mono text-[11px] text-white/60">
          PBKDF2-SHA256 salted hashing · Google OAuth 2.0 ready
        </p>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex min-h-screen flex-col items-center justify-center px-6 py-12 lg:col-span-6">
        <div className="w-full max-w-md">
          <Link
            href="/"
            className="mb-8 inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] transition hover:text-[#0F5132]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to home
          </Link>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-3xl border border-[#E4E2DA] bg-white p-7 shadow-[0_20px_60px_rgba(24,24,27,0.06)] sm:p-9"
          >
            <div className="mb-6 text-center">
              <h2 className="font-serif text-3xl text-[#18181B]">
                {mode === "login" ? "Welcome back" : "Create your account"}
              </h2>
              <p className="mt-1.5 text-xs text-[#52525B]">
                {mode === "login"
                  ? "Sign in to access your saved datasets & AutoML runs."
                  : "Start saving your analytics history in seconds."}
              </p>
            </div>

            {/* Smooth animated mode switcher */}
            <div className="relative mb-6 grid grid-cols-2 rounded-xl bg-[#F4F3EF] p-1">
              {(["login", "signup"] as const).map((tab) => {
                const active = mode === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setMode(tab);
                      setError(null);
                      setInfo(null);
                    }}
                    className={`relative z-10 rounded-lg py-2 text-xs font-semibold transition-colors ${
                      active ? "text-[#18181B]" : "text-[#71717A] hover:text-[#18181B]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="authModePill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm"
                      />
                    )}
                    {tab === "login" ? "Sign In" : "Create Account"}
                  </button>
                );
              })}
            </div>

            {/* Continue with Google Button */}
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.99 }}
              onClick={handleGoogleClick}
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#DDDAD0] bg-white px-4 py-2.5 text-xs font-semibold text-[#18181B] shadow-sm transition hover:border-[#0F5132]/40 hover:bg-[#FAF9F7] disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
                />
              </svg>
              <span>Continue with Google</span>
            </motion.button>

            <div className="my-5 flex items-center gap-3 text-[10px] uppercase tracking-wider text-[#A1A1AA]">
              <span className="h-px flex-1 bg-[#EAE7DE]" />
              <span>or with email</span>
              <span className="h-px flex-1 bg-[#EAE7DE]" />
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <AnimatePresence mode="popLayout">
                {mode === "signup" && (
                  <motion.label
                    key="name-field"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="block overflow-hidden text-xs"
                  >
                    <span className="mb-1 block font-medium text-[#52525B]">
                      Full name
                    </span>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A1A1AA]" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Arjun Sathiesh"
                        className="w-full rounded-xl border border-[#D8D5CC] bg-[#FAF9F7] py-2.5 pl-9 pr-3 text-sm text-[#18181B] transition focus:border-[#0F5132] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </motion.label>
                )}
              </AnimatePresence>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-[#52525B]">Email</span>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A1A1AA]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#D8D5CC] bg-[#FAF9F7] py-2.5 pl-9 pr-3 text-sm text-[#18181B] transition focus:border-[#0F5132] focus:bg-white focus:outline-none"
                  />
                </div>
              </label>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-[#52525B]">
                  Password
                </span>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A1A1AA]" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-xl border border-[#D8D5CC] bg-[#FAF9F7] py-2.5 pl-9 pr-10 text-sm text-[#18181B] transition focus:border-[#0F5132] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-2.5 text-[#71717A] hover:text-[#18181B]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </label>

              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: [0, -5, 5, -3, 0] }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.35 }}
                    className="flex items-start gap-2 rounded-xl border border-[#F5D0A9] bg-[#FFF8EB] px-3.5 py-2.5 text-xs text-[#92400E]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{error}</span>
                  </motion.div>
                )}
                {info && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex items-start gap-2 rounded-xl border border-[#BFD4FF] bg-[#EAF1FF] px-3.5 py-2.5 text-xs text-[#1E40AF]"
                  >
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{info}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.button
                type="submit"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.99 }}
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4338CA] py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(37,99,235,0.25)] transition hover:brightness-110 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {mode === "login" ? "Signing in…" : "Creating account…"}
                  </>
                ) : mode === "login" ? (
                  "Sign In"
                ) : (
                  "Create Account"
                )}
              </motion.button>
            </form>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
