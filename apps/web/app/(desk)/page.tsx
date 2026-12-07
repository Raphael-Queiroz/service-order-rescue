"use client";

import { DeskRolePlate } from "../desk-role-plate";
import { useSession } from "../session-context";

/* The drawer itself lives in the desk layout; with no file open there is nothing to add. */
export default function HomePage() {
  const { role, ready } = useSession();

  if (!ready) {
    return <p className="empty" role="status">Loading desk…</p>;
  }

  if (!role) {
    return <DeskRolePlate />;
  }

  return null;
}
