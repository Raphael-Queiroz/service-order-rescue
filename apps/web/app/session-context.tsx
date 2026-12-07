"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { getSession, loginAs, logoutSession, type Role } from "../lib/orders";

type SessionContextValue = {
  role: Role | null;
  ready: boolean;
  pendingRole: Role | "logout" | null;
  authError: Error | null;
  enterDesk: (role: Role) => Promise<void>;
  focusDeskHeading: (heading: HTMLHeadingElement | null) => void;
  selectRole: (role: Role) => Promise<boolean>;
  clearRole: () => Promise<Error | null>;
  handleUnauthorized: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const isBefore = useSelectedLayoutSegment() === "before";
  const [role, setRole] = useState<Role | null>(null);
  const [ready, setReady] = useState(false);
  const [pendingRole, setPendingRole] = useState<Role | "logout" | null>(null);
  const [authError, setAuthError] = useState<Error | null>(null);
  const deskEntryFocus = useRef(false);

  useEffect(() => {
    if (isBefore || ready) return;
    const controller = new AbortController();
    getSession(controller.signal)
      .then((currentRole) => {
        if (controller.signal.aborted) return;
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
  }, [isBefore, ready]);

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

  const enterDesk = useCallback(async (nextRole: Role) => {
    deskEntryFocus.current = true;
    if (!(await selectRole(nextRole))) deskEntryFocus.current = false;
  }, [selectRole]);

  const focusDeskHeading = useCallback((heading: HTMLHeadingElement | null) => {
    if (heading && deskEntryFocus.current) {
      deskEntryFocus.current = false;
      heading.focus();
    }
  }, []);

  const clearRole = useCallback(async () => {
    setPendingRole("logout");
    setAuthError(null);
    try {
      await logoutSession();
      setRole(null);
      return null;
    } catch (error) {
      return error as Error;
    } finally {
      setPendingRole(null);
    }
  }, []);

  const handleUnauthorized = useCallback(() => {
    setRole(null);
  }, []);

  return (
    <SessionContext.Provider
      value={{ role, ready, pendingRole, authError, enterDesk, focusDeskHeading, selectRole, clearRole, handleUnauthorized }}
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
