"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getSession, loginAs, logoutSession, type Role } from "../lib/orders";

type SessionContextValue = {
  role: Role | null;
  ready: boolean;
  pendingRole: Role | "logout" | null;
  authError: Error | null;
  selectRole: (role: Role) => Promise<boolean>;
  clearRole: () => Promise<void>;
  handleUnauthorized: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role | null>(null);
  const [ready, setReady] = useState(false);
  const [pendingRole, setPendingRole] = useState<Role | "logout" | null>(null);
  const [authError, setAuthError] = useState<Error | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getSession(controller.signal)
      .then((currentRole) => {
        setRole(currentRole);
        setReady(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRole(null);
          setReady(true);
        }
      });
    return () => controller.abort();
  }, []);

  const selectRole = useCallback(async (nextRole: Role) => {
    setPendingRole(nextRole);
    setAuthError(null);
    try {
      const resolved = await loginAs(nextRole);
      setRole(resolved);
      setReady(true);
      return true;
    } catch (error) {
      setAuthError(error as Error);
      return false;
    } finally {
      setPendingRole(null);
    }
  }, []);

  const clearRole = useCallback(async () => {
    setPendingRole("logout");
    setAuthError(null);
    try {
      await logoutSession();
      setRole(null);
    } catch (error) {
      setAuthError(error as Error);
    } finally {
      setPendingRole(null);
    }
  }, []);

  const handleUnauthorized = useCallback(() => {
    setRole(null);
  }, []);

  return (
    <SessionContext.Provider
      value={{ role, ready, pendingRole, authError, selectRole, clearRole, handleUnauthorized }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession must be used inside SessionProvider");
  }
  return context;
}
