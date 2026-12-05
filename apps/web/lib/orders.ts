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

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch("/api/orders" + path, { cache: "no-store", ...options });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new ApiError(
      error?.message ?? "Could not access the order. Try again.",
      response.status,
      error?.fields,
    );
  }
  return response.json() as Promise<T>;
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
