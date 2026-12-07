"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Role } from "../lib/orders";
import { Notice } from "./order-ui";
import { useSession } from "./session-context";

const desks = [
  {
    role: "reception",
    tab: "Desk 01",
    title: "Reception desk",
    duties: ["Check in new service orders", "View saved work and photos", "Download completed PDF reports"],
    note: "Bench notes are read-only at Reception.",
    action: "Enter as Reception",
  },
  {
    role: "technician",
    tab: "Desk 02",
    title: "Technician bench",
    duties: ["Start service on open orders", "Record work, verification and a photo", "Complete orders after verification"],
    note: "Cannot check in orders or download the final PDF.",
    action: "Enter as Technician",
  },
] as const;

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
    <section className="entry desk-page" aria-labelledby="desk-role-heading">
      <div className="entry-head">
        <h1 id="desk-role-heading" tabIndex={-1}>Choose a desk</h1>
        <p>
          Follow order <b>#1042</b>, already checked in at the front counter, to the bench and back.
          Open Technician in a regular window and Reception in a private window, so each desk keeps
          its own sign-in.
        </p>
      </div>
      {attemptedRole === null && entryError}
      <div className="desk-cards">
        {desks.map((desk) => (
          <article className="desk-card paper" key={desk.role} aria-labelledby={"desk-" + desk.role}>
            <span className="card-tab">{desk.tab}</span>
            <h2 id={"desk-" + desk.role}>{desk.title}</h2>
            <ul>
              {desk.duties.map((duty) => <li key={duty}>{duty}</li>)}
            </ul>
            <small>{desk.note}</small>
            {attemptedRole === desk.role && entryError}
            <button
              type="button"
              className="btn ink"
              disabled={pendingRole !== null}
              aria-busy={pendingRole === desk.role}
              onClick={() => enterRole(desk.role)}
            >
              {pendingRole === desk.role ? "Entering…" : desk.action}
            </button>
          </article>
        ))}
      </div>
      <ol className="route" aria-label="Order #1042 walkthrough">
        <li><b>1</b>Technician opens #1042 and starts service.</li>
        <li><b>2</b>Technician saves a note on the bench record.</li>
        <li><b>3</b>Reception reloads #1042 and sees the note.</li>
        <li><b>4</b>Technician attaches a photo, verifies and completes.</li>
        <li><b>5</b>Reception downloads the PDF report.</li>
      </ol>
      <p className="entry-foot">
        <span>No password needed. Demo sessions expire after 12 hours.</span>
        <Link href="/before">Try the broken browser-only version →</Link>
      </p>
    </section>
  );
}
