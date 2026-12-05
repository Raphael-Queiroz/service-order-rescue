import type { ReactNode } from "react";
import { ApiError, statusLabels, type Status } from "../lib/orders";

export function StatusBadge({ status }: { status: Status }) {
  return <span className="status" data-s={statusLabels[status]}>{statusLabels[status]}</span>;
}

export function Notice({ error, children }: { error?: Error | null; children?: ReactNode }) {
  if (error) {
    return (
      <div className="notice error" role="alert">
        {error instanceof ApiError ? error.message : "Connection failed. Try again."}
      </div>
    );
  }
  return children ? <div className="notice success" role="status">{children}</div> : null;
}

export function fieldError(error: Error | null, name: string) {
  return error instanceof ApiError ? error.fields[name] : undefined;
}

export function Field({
  label, name, message, children,
}: { label: string; name: string; message?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {children}
      {message && <small className="field-error" id={name + "-error"}>{message}</small>}
    </div>
  );
}

export function validationProps(name: string, message: string | undefined) {
  return {
    "aria-invalid": message ? true as const : undefined,
    "aria-describedby": message ? name + "-error" : undefined,
  };
}
