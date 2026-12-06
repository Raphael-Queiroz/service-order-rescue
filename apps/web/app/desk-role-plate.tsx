"use client";

import Link from "next/link";
import type { Role } from "../lib/orders";
import { Notice } from "./order-ui";
import { useSession } from "./session-context";

export function DeskRolePlate({ onSelected }: { onSelected?: (role: Role) => void }) {
  const { pendingRole, authError, selectRole } = useSession();

  async function enter(role: Role) {
    const ok = await selectRole(role);
    if (ok && onSelected) {
      onSelected(role);
    }
  }

  return (
    <section className="entry-plate" aria-labelledby="desk-role-heading">
      <div className="entry-head">
        <p className="eyebrow">Service order rescue · Shared PostgreSQL demo</p>
        <h1 id="desk-role-heading">Choose a desk role</h1>
        <p className="entry-lead">
          Open two independent browser profiles — one as Technician and another as Reception — to
          test live PostgreSQL sync, optimistic version checks, and PDF handoff.
        </p>
      </div>
      <Notice error={authError} />
      <div className="role-grid">
        <div className="role-card">
          <span className="status" data-s="Open">Demo account · Reception</span>
          <h2>Reception desk</h2>
          <ul className="role-list">
            <li>Open new service orders</li>
            <li>Monitor live status and photos</li>
            <li>Download completed PDF reports</li>
          </ul>
          <small className="role-note">Read-only on repair notes.</small>
          <button
            type="button"
            disabled={pendingRole !== null}
            onClick={() => void enter("reception")}
          >
            {pendingRole === "reception" ? "Entering…" : "Enter as Reception"}
          </button>
        </div>
        <div className="role-card">
          <span className="status" data-s="In progress">Demo account · Technician</span>
          <h2>Technician bench</h2>
          <ul className="role-list">
            <li>Start open orders and assign technician</li>
            <li>Save work progress and upload photos</li>
            <li>Complete orders after verification</li>
          </ul>
          <small className="role-note">Cannot create orders or download final PDF.</small>
          <button
            type="button"
            className="primary"
            disabled={pendingRole !== null}
            onClick={() => void enter("technician")}
          >
            {pendingRole === "technician" ? "Entering…" : "Enter as Technician"}
          </button>
        </div>
      </div>
      <div className="entry-foot">
        <span>
          One-click demo session (signed HttpOnly cookie, expires in 12h). Sample data resets
          nightly.
        </span>
        <Link href="/before">Try the broken browser-only version →</Link>
      </div>
    </section>
  );
}
