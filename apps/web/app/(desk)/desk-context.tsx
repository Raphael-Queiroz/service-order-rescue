"use client";

import { createContext, useContext } from "react";
import type { Order } from "../../lib/orders";

/* What changed in an order since this tab last loaded it. "details" means the list saw a
 * newer record and the file has not been opened since. */
export type ChangeKey =
  | "new"
  | "status"
  | "technician_name"
  | "work_performed"
  | "test_result"
  | "print_test_done"
  | "has_photo"
  | "details";

export const changeLabels: Record<ChangeKey, string> = {
  new: "new order",
  status: "status",
  technician_name: "technician",
  work_performed: "work performed",
  test_result: "test result",
  print_test_done: "verification",
  has_photo: "photo",
  details: "details",
};

export type DeskContextValue = {
  changes: Record<number, ChangeKey[]>;
  /* Call after loading a file: marks what other desks changed since the last load. */
  noteLoaded: (order: Order) => void;
  /* Call after this desk changed an order: it is not reported back as someone else's change. */
  recordOwn: (order: Order) => void;
  refreshList: () => void;
  setDirty: (number: number, dirty: boolean) => void;
  /* True once after a tab was clicked, so the opened file can take focus. */
  takeOpenFocus: () => boolean;
};

export const DeskContext = createContext<DeskContextValue | null>(null);

export function useDesk() {
  const context = useContext(DeskContext);
  if (!context) throw new Error("useDesk must be used inside the desk layout");
  return context;
}

export function describeChanges(keys: ChangeKey[]) {
  return keys.includes("new") ? changeLabels.new : keys.map((key) => changeLabels[key]).join(", ");
}
