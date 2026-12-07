"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Role } from "../lib/orders";
import { Notice } from "./order-ui";
import { useSession } from "./session-context";

export function DeskRolePlate() {
  const { pendingRole, authError, enterDesk } = useSession();
  const [attemptedRole, setAttemptedRole] = useState<Role | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (attemptedRole && authError && pendingRole === null) errorRef.current?.focus();
  }, [attemptedRole, authError, pendingRole]);

  function enterRole(role: Role) {
    setAttemptedRole(role);
    void enterDesk(role);
  }

  const entryError = authError && (
    <div className="entry-error" ref={errorRef} tabIndex={-1}>
      <Notice error={authError} />
    </div>
  );

  return (
    <section className="entry-plate" aria-labelledby="desk-role-heading">
      <div className="entry-head">
        <h1 id="desk-role-heading">Choose a desk role</h1>
        <p className="entry-lead">
          Open the demo as Technician in a regular window and as Reception in a private window.
          Open order <strong>#1042</strong> in both. Start service and save a note as Technician,
          then reload the page in the Reception window to see the update.
        </p>
      </div>
      {attemptedRole === null && entryError}
      <div className="role-grid">
        <div className="role-card">
          <span className="status" data-s="Open">Demo account · Reception</span>
          <h2>Reception desk</h2>
          <ul className="role-list">
            <li>Open new service orders</li>
            <li>View saved updates and photos</li>
            <li>Download completed PDF reports</li>
          </ul>
          <small className="role-note">Only Technician can edit repair notes.</small>
          {attemptedRole === "reception" && entryError}
          <button
            type="button"
            disabled={pendingRole !== null}
            aria-busy={pendingRole === "reception"}
            onClick={() => enterRole("reception")}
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
          {attemptedRole === "technician" && entryError}
          <button
            type="button"
            className="primary"
            disabled={pendingRole !== null}
            aria-busy={pendingRole === "technician"}
            onClick={() => enterRole("technician")}
          >
            {pendingRole === "technician" ? "Entering…" : "Enter as Technician"}
          </button>
        </div>
      </div>
      <div className="entry-foot">
        <span>No password needed. Demo sessions expire after 12 hours. Sample data resets nightly.</span>
        <Link href="/before">Try the broken browser-only version →</Link>
      </div>
    </section>
  );
}
