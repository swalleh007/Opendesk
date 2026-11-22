import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, tokenStore } from "./api";
import type { User } from "./types";

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => void;
  setUser: (u: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));
  const qc = useQueryClient();

  useEffect(() => {
    if (!tokenStore.get()) return;
    api
      .get<{ user: User }>("/auth/me")
      .then((r) => setUser(r.user))
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  const finish = useCallback(
    (r: { token: string; user: User }) => {
      tokenStore.set(r.token);
      qc.clear();
      setUser(r.user);
      return r.user;
    },
    [qc],
  );

  const value: AuthState = {
    user,
    loading,
    setUser,
    login: async (email, password) => finish(await api.post("/auth/login", { email, password })),
    register: async (name, email, password) => finish(await api.post("/auth/register", { name, email, password })),
    logout: () => {
      tokenStore.clear();
      qc.clear();
      setUser(null);
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export const isStaff = (u: User | null) => u?.role === "ADMIN" || u?.role === "AGENT";
