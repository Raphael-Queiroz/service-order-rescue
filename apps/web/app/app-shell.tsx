"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Notice } from "./order-ui";
import { useSession } from "./session-context";

export const deskNames = { reception: "Reception desk", technician: "Technician bench" } as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { role, pendingRole, clearRole } = useSession();
  const [switchError, setSwitchError] = useState<Error | null>(null);

  async function switchDesk() {
    if (pendingRole !== null) return;
    setSwitchError(null);
    setSwitchError(await clearRole());
  }

  if (pathname === "/before" || pathname?.startsWith("/before/")) {
    return <>{children}</>;
  }

  return (
    <div className="desk">
      <a className="skip" href="#main">Skip to content</a>
      <header className="desk-head">
        <Link className="brand" href="/" aria-label="Ipe Repair Workshop, home">
          <svg aria-hidden="true" viewBox="0 0 40 40">
            <path d="M1 28 13 4h7L8 28zm10 5L25 5h7L18 33zm10 3 13-26h6L28 36z" />
          </svg>
          <span>Ipe Repair Workshop</span>
        </Link>
        <div className="head-tools">
          {role ? (
            <>
              <span className="role-tag" data-role={role}>{deskNames[role]}</span>
              <button
                type="button"
                className="link-btn"
                aria-disabled={pendingRole !== null || undefined}
                aria-busy={pendingRole === "logout"}
                onClick={switchDesk}
              >
                Switch desk
              </button>
            </>
          ) : (
            <Link href="/before">Before prototype</Link>
          )}
        </div>
      </header>
      {role && switchError && (
        <div className="head-feedback">
          <Notice error={switchError} />
        </div>
      )}
      <main id="main">{children}</main>
      <footer className="desk-foot">
        <span>
          Fictional workshop and records. Every visitor sees what is saved here, so do not enter real data.
          Sample data resets nightly.
        </span>
        <span>Times in São Paulo time</span>
      </footer>
    </div>
  );
}
