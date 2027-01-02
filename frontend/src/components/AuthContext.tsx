"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  authGoogle,
  authLogin,
  authLoginCode,
  authLogout,
  authMe,
  authSignup,
} from "@/lib/api";
import type { AuthUser } from "@/lib/types";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<string | undefined>;
  completeLogin: (challenge: string, code: string) => Promise<void>;
  signup: (email: string, name: string, password: string) => Promise<void>;
  loginWithGoogleToken: (idToken: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Remove tokens stored by previous versions.
    window.localStorage.removeItem("noetrix_auth_token");
    let active = true;
    authMe()
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) {
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await authLogin({ email, password });
    if (res.user) setUser(res.user);
    return res.challenge;
  }, []);

  const completeLogin = useCallback(async (challenge: string, code: string) => {
    setUser((await authLoginCode(challenge, code)).user);
  }, []);

  const signup = useCallback(
    async (email: string, name: string, password: string) => {
      await authSignup({ email, name, password });
    },
    []
  );

  const loginWithGoogleToken = useCallback(async (idToken: string) => {
    const res = await authGoogle(idToken);
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    await authLogout();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login, completeLogin, signup, loginWithGoogleToken, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
