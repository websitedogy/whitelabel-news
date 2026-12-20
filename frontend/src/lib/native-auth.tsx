"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiError, apiFetch } from "@/lib/api-client";

interface AuthUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  name: string | null;
  emailVerified: boolean;
  platformRole: "NONE" | "PLATFORM_SUPER_ADMIN";
  avatarUrl?: string | null;
}

interface SessionResponse {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
}

interface AuthContextValue {
  isLoaded: boolean;
  isSignedIn: boolean;
  user: AuthUser | null;
  authError: string | null;
  getToken: () => Promise<string | null>;
  setSession: (session: SessionResponse) => void;
  signOut: (options?: { redirectUrl?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState(0);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const refreshPromise = useRef<Promise<string | null> | null>(null);

  const applySession = useCallback((session: SessionResponse) => {
    setAccessToken(session.accessToken);
    setExpiresAt(Date.now() + session.expiresIn * 1000);
    setUser(session.user);
    setAuthError(null);
  }, []);

  const refreshSession = useCallback(async () => {
    if (refreshPromise.current) {
      return refreshPromise.current;
    }
    const request = (async () => {
      try {
        const session = await apiFetch<SessionResponse>("/v1/auth/refresh", {
          method: "POST",
        });
        applySession(session);
        return session.accessToken;
      } catch (error) {
        setAccessToken(null);
        setExpiresAt(0);
        setUser(null);
        if (error instanceof ApiError && error.status === 401) {
          setAuthError(null);
          return null;
        }
        const message =
          error instanceof Error ? error.message : "Unable to restore session.";
        setAuthError(message);
        throw error;
      } finally {
        refreshPromise.current = null;
      }
    })();
    refreshPromise.current = request;
    return request;
  }, [applySession]);

  useEffect(() => {
    let active = true;
    void refreshSession()
      .catch(() => undefined)
      .finally(() => {
        if (active) {
          setIsLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshSession]);

  useEffect(() => {
    if (!accessToken || !expiresAt) {
      return;
    }
    const refreshIn = Math.max(1_000, expiresAt - Date.now() - 30_000);
    const timer = window.setTimeout(() => {
      void refreshSession().catch(() => undefined);
    }, refreshIn);
    return () => window.clearTimeout(timer);
  }, [accessToken, expiresAt, refreshSession]);

  const getToken = useCallback(async () => {
    if (accessToken && expiresAt > Date.now() + 15_000) {
      return accessToken;
    }
    return refreshSession();
  }, [accessToken, expiresAt, refreshSession]);

  const signOut = useCallback(async (options?: { redirectUrl?: string }) => {
    await apiFetch("/v1/auth/logout", { method: "POST" });
    setAccessToken(null);
    setExpiresAt(0);
    setUser(null);
    if (options?.redirectUrl) {
      window.location.assign(options.redirectUrl);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoaded,
      isSignedIn: Boolean(accessToken && user),
      user,
      authError,
      getToken,
      setSession: applySession,
      signOut,
    }),
    [isLoaded, accessToken, user, authError, getToken, applySession, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return context;
}

export function useUser() {
  const { user } = useAuth();
  return {
    user: user
      ? {
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          fullName: user.name,
          emailAddress: user.email,
          primaryEmailAddress: {
            emailAddress: user.email,
            verification: {
              status: user.emailVerified ? "verified" : "unverified",
            },
          },
        }
      : null,
  };
}
