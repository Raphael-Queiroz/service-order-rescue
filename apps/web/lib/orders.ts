export type Role = "reception" | "technician";

export const roleLabels: Record<Role, string> = {
  reception: "Reception",
  technician: "Technician",
};

export type Status = "open" | "in_progress" | "completed";

export const statusLabels: Record<Status, string> = {
  open: "Open",
  in_progress: "In progress",
  completed: "Completed",
};

export type OrderSummary = {
  number: number;
  customer_name: string;
  equipment: string;
  status: Status;
  reported_issue: string;
  updated_at: string;
};

export type Progress = {
  work_performed: string;
  print_test_done: boolean;
  test_result: string;
};

export type Order = OrderSummary & Progress & {
  technician_name: string | null;
  has_photo: boolean;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  version: number;
};

export type OrderPage = {
  items: OrderSummary[];
  total: number;
  limit: number;
  offset: number;
};

type SessionPayload = {
  role: Role | null;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

async function parseResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new ApiError(
      error?.message ?? fallbackMessage,
      response.status,
      error?.fields ?? {},
    );
  }
  return response.json() as Promise<T>;
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch("/api/orders" + path, { cache: "no-store", ...options });
  return parseResponse<T>(response, "Could not access the order. Try again.");
}

export async function fetchReport(url: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) {
    return parseResponse<never>(response, "Could not access the order. Try again.");
  }
  const report = await response.blob();
  if (report.type !== "application/pdf" || !report.size) {
    throw new ApiError("Could not access the order. Try again.", response.status);
  }
  return report;
}

export async function listOrders(
  params: { status?: Status | ""; limit?: number; offset?: number } = {},
  signal?: AbortSignal,
): Promise<OrderPage> {
  const limit = params.limit ?? 50;
  const offset = params.offset ?? 0;
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (limit !== 50) query.set("limit", String(limit));
  if (offset > 0) query.set("offset", String(offset));
  const suffix = query.size ? "?" + query.toString() : "";
  const response = await fetch("/api/orders" + suffix, { cache: "no-store", signal });
  const items = await parseResponse<OrderSummary[]>(response, "Could not load service orders. Try again.");
  const countHeader = response.headers.get("X-Total-Count");
  const parsedTotal = countHeader !== null ? Number(countHeader) : NaN;
  const total = Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : items.length;
  return { items, total, limit, offset };
}

export async function getSession(signal?: AbortSignal): Promise<Role | null> {
  const response = await fetch("/api/auth/me", { cache: "no-store", signal });
  const payload = await parseResponse<SessionPayload>(response, "Could not verify demo session.");
  return payload.role;
}

export async function loginAs(role: Role): Promise<Role> {
  const response = await fetch("/api/auth/login", {
    cache: "no-store",
    ...json("POST", { role }),
  });
  const payload = await parseResponse<SessionPayload>(response, "Could not start demo session.");
  if (!payload.role) {
    throw new ApiError("Could not start demo session.", 500);
  }
  return payload.role;
}

export async function logoutSession(): Promise<void> {
  const response = await fetch("/api/auth/logout", {
    method: "POST",
    cache: "no-store",
  });
  await parseResponse<SessionPayload>(response, "Could not switch demo role.");
}

export function json(method: string, body: object): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function formatDate(value: string | null) {
  return value ? dateTime.format(new Date(value)) : "—";
}
