"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { DeskRolePlate } from "../desk-role-plate";
import { useSession } from "../session-context";

export default function LoginPage() {
  const router = useRouter();
  const { role, ready } = useSession();

  useEffect(() => {
    if (ready && role) {
      router.replace("/");
    }
  }, [ready, role, router]);

  if (!ready) {
    return <p className="empty" role="status">Loading desk…</p>;
  }

  return <DeskRolePlate onSelected={() => router.push("/")} />;
}
