/* Per-tab memory of the service desk, kept in sessionStorage.
 * Every reader tolerates missing or blocked storage: the desk works without it. */

import type { Order, OrderSummary, Role, Status } from "../../lib/orders";

const PREFIX = "ipe-workshop:";

function read<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(PREFIX + key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) sessionStorage.removeItem(PREFIX + key);
    else sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage is optional.
  }
}

/* Status filter of the drawer. */
const statuses: (Status | "")[] = ["", "open", "in_progress", "completed"];

export function readFilter(role: Role): Status | "" {
  const saved = read<{ status?: unknown }>("order-list:" + role);
  return statuses.find((status) => status === saved?.status) ?? "";
}

export function writeFilter(role: Role, status: Status | "") {
  write("order-list:" + role, { status });
}

/* Unsaved bench notes, one entry per order, with the record they were typed against. */
export type DraftFields = {
  technician_name: string;
  work_performed: string;
  print_test_done: boolean;
  test_result: string;
};
export type StoredDraft = { order: Order; draft: DraftFields };

const draftKey = (role: Role, number: number) => `draft:${role}:${number}`;

export function readDraft(role: Role, number: number): StoredDraft | null {
  const saved = read<StoredDraft>(draftKey(role, number));
  return saved?.order && saved.draft ? saved : null;
}

export function writeDraft(role: Role, number: number, value: StoredDraft | null) {
  write(draftKey(role, number), value);
}

export function draftNumbers(role: Role): number[] {
  const numbers: number[] = [];
  try {
    const start = PREFIX + `draft:${role}:`;
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(start)) numbers.push(Number(key.slice(start.length)));
    }
  } catch {
    // Storage is optional.
  }
  return numbers.filter(Number.isSafeInteger);
}

/* What this tab saw at its last load, to point out what other desks changed since. */
export type SeenSummary = Pick<OrderSummary, "status" | "updated_at">;
export type SeenOrder = Pick<
  Order,
  "status" | "technician_name" | "work_performed" | "test_result" | "print_test_done" | "has_photo" | "version"
>;
export type Seen = { list: Record<string, SeenSummary>; orders: Record<string, SeenOrder> };

export function readSeen(role: Role): Seen {
  const saved = read<Seen>("seen:" + role);
  return { list: saved?.list ?? {}, orders: saved?.orders ?? {} };
}

export function writeSeen(role: Role, seen: Seen) {
  write("seen:" + role, seen);
}

export function seenOrder(order: Order): SeenOrder {
  const { status, technician_name, work_performed, test_result, print_test_done, has_photo, version } = order;
  return { status, technician_name, work_performed, test_result, print_test_done, has_photo, version };
}
