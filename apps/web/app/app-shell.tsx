"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { roleLabels } from "../lib/orders";
import { useSession } from "./session-context";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { role, pendingRole, clearRole } = useSession();

  if (pathname === "/before" || pathname?.startsWith("/before/")) {
    return <>{children}</>;
  }

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header>
        <div className="top" data-authenticated={role ? "true" : "false"}>
          <Link className="brand" href="/" aria-label="Ipe Repair Workshop, home">
            <svg aria-hidden="true" viewBox="0 0 40 40">
              <path d="M1 28 13 4h7L8 28zm10 5L25 5h7L18 33zm10 3 13-26h6L28 36z" />
            </svg>
            <span>Ipe Repair Workshop</span>
          </Link>
          {role && (
            <nav aria-label="Service desk">
              <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>
                Orders
              </Link>
              {role === "reception" && (
                <Link
                  href="/orders/new"
                  aria-current={pathname === "/orders/new" ? "page" : undefined}
                >
                  New order
                </Link>
              )}
            </nav>
          )}
          <div className="header-tools">
            <Link className="before-link" href="/before">
              Before prototype
            </Link>
            {role && (
              <div className="role-bar">
                <span className="role-tag" data-role={role}>
                  <span className="role-prefix">Role: </span>
                  {roleLabels[role]}
                </span>
                <button
                  type="button"
                  className="link-button"
                  disabled={pendingRole !== null}
                  onClick={() => void clearRole()}
                >
                  Switch role
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer>
        <div className="footer-left">
          <span>Ipe Repair Workshop</span>
          <span aria-hidden="true">·</span>
          <Link className="footer-link" href="/before">
            Before prototype (/before)
          </Link>
        </div>
        <span>Demo · Fictional records · Resets nightly</span>
      </footer>
    </>
  );
}
