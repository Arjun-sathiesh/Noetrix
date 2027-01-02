"use client";
import { verifyEmail, accountRecovery, resetPassword } from "@/lib/api";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SalesChart } from "@/components/SalesChart";
import { Mark } from "@/components/Signal";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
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
  const { user, login, completeLogin, signup, loginWithGoogleToken } = useAuth();
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const recoveryToken = params.get("reset");
    if (recoveryToken) {
      window.history.replaceState(null, "", "/login");
      queueMicrotask(() => {
        setResetToken(recoveryToken);
        setInfo("Enter a new password with at least 12 characters.");
      });
      return;
    }
    const token = params.get("verify");
    if (!token) return;
    window.history.replaceState(null, "", "/login");
    verifyEmail(token).then((response) => setInfo(response.message))
      .catch((err) => setError(err instanceof Error ? err.message : "Verification failed."));
  }, []);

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
    script.nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || "";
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
            setError(
              err instanceof Error ? err.message : "Google Sign-In failed.",
            );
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
      if (challenge) { await completeLogin(challenge, code); router.push("/workspace"); return; }
      if (resetToken) {
        const response = await resetPassword(resetToken, password);
        setResetToken(""); setPassword(""); setInfo(response.message);
        return;
      }
      if (mode === "login") {
        const next = await login(email, password);
        if (next) { setChallenge(next); setInfo("Check your email for an eight-digit sign-in code."); return; }
      } else {
        await signup(email, name, password);
        setInfo("Check your email to verify your account before signing in.");
        setMode("login");
        return;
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
        "To enable live Google Sign-In, set GOOGLE_CLIENT_ID in backend/.env and NEXT_PUBLIC_GOOGLE_CLIENT_ID in frontend/.env.local. Email & password sign-in works immediately right now!",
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
    <div className="min-h-screen text-[#2c161c] bg-[#faeee2] lg:grid lg:grid-cols-12">
      <section className="auth-story flex flex-col justify-between bg-[#160f14] px-6 py-6 text-[#fff5e9] lg:col-span-6 lg:p-12">
        <Link href="/" className="nx-brand">
          <Mark />
          Noetrix
        </Link>
        <div className="hidden lg:block">
          <h1>
            Every dataset
            <br />
            <em>tells a story.</em>
          </h1>
          <SalesChart />
        </div>
        <p className="hidden text-sm text-[#d6c4c2] lg:block">
          Explore the sample chart above, or sign in to work with your data.
        </p>
      </section>
      {/* Right Auth Form Panel */}
      <div className="flex min-h-[calc(100svh-9rem)] flex-col items-center justify-center px-6 py-8 lg:min-h-screen lg:py-12 lg:col-span-6">
        <div className="w-full max-w-md">
          <Link
            href="/"
            className="mb-8 inline-flex items-center gap-1.5 text-xs font-medium text-[#644d47] transition hover:text-[#ad4026]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to home
          </Link>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-3xl border border-[#dfc8bb] bg-white p-7 shadow-[0_20px_60px_rgba(24,24,27,0.06)] sm:p-9"
          >
            <div className="mb-6 text-center">
              <h2 className="font-serif text-5xl text-[#2c161c]">
                {mode === "login" ? "Welcome back" : "Create your account"}
              </h2>
              <p className="mt-1.5 text-xs text-[#644d47]">
                {mode === "login"
                  ? "Sign in to access your saved datasets & AutoML runs."
                  : "Start saving your analytics history in seconds."}
              </p>
            </div>

            {/* Smooth animated mode switcher */}
            <div className="relative mb-6 grid grid-cols-2 rounded-xl bg-[#faeee2] p-1">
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
                      active
                        ? "text-[#2c161c]"
                        : "text-[#765e55] hover:text-[#2c161c]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="authModePill"
                        transition={{
                          type: "spring",
                          stiffness: 420,
                          damping: 32,
                        }}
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
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#DDDAD0] bg-white px-4 py-2.5 text-xs font-semibold text-[#2c161c] shadow-sm transition hover:border-[#ad4026]/40 hover:bg-[#faeee2] disabled:opacity-60"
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

            {mode === "login" && !resetToken && <div className="flex gap-4 text-sm mb-4">
                {[false, true].map((resend) => <button key={String(resend)} type="button" disabled={submitting || !email}
                  onClick={async () => {
                    setSubmitting(true); setError(null);
                    try { setInfo((await accountRecovery(email, resend)).message); }
                    catch (err) { setError(err instanceof Error ? err.message : "Request failed."); }
                    finally { setSubmitting(false); }
                  }}>{resend ? "Resend verification email" : "Forgot password?"}</button>)}
              </div>}
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {challenge && <label>Sign-in code<input aria-label="Sign-in code" className="block w-full rounded p-3 text-black" value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} required /></label>}
              <AnimatePresence mode="popLayout">
                {mode === "signup" && (
                  <motion.label
                    key="name-field"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="block overflow-hidden text-xs"
                  >
                    <span className="mb-1 block font-medium text-[#644d47]">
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
                        className="w-full rounded-xl border border-[#D8D5CC] bg-[#faeee2] py-2.5 pl-9 pr-3 text-sm text-[#2c161c] transition focus:border-[#ad4026] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </motion.label>
                )}
              </AnimatePresence>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-[#644d47]">
                  Email
                </span>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A1A1AA]" />
                  <input
                    type="email"
                    required={!resetToken}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#D8D5CC] bg-[#faeee2] py-2.5 pl-9 pr-3 text-sm text-[#2c161c] transition focus:border-[#ad4026] focus:bg-white focus:outline-none"
                  />
                </div>
              </label>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-[#644d47]">
                  Password
                </span>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A1A1AA]" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={mode === "signup" || resetToken ? 12 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 12 characters"
                    className="w-full rounded-xl border border-[#D8D5CC] bg-[#faeee2] py-2.5 pl-9 pr-10 text-sm text-[#2c161c] transition focus:border-[#ad4026] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-2.5 text-[#765e55] hover:text-[#2c161c]"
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
                    className="flex items-start gap-2 rounded-xl border border-[#D1CBFA] bg-[#ffe1c9] px-3.5 py-2.5 text-xs text-[#1E40AF]"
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
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#2c161c] bg-[#ad4026] py-3 text-sm font-semibold text-white shadow-[3px_3px_0px_#2c161c] transition hover:bg-[#8b3019] disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {mode === "login" ? "Signing inâ€¦" : "Creating accountâ€¦"}
                  </>
                ) : mode === "login" ? (
                  resetToken ? "Update password" : challenge ? "Verify code" : "Sign In"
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
