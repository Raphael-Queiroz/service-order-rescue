import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ApiError, fetchReport, roleLabels, statusLabels, type Role, type Status } from "../lib/orders";
import { useSession } from "./session-context";

export function StatusBadge({ status }: { status: Status }) {
  return <span className="status" data-s={status}>{statusLabels[status]}</span>;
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

export function ReportDownload({
  href,
  number,
  onSessionExpired,
}: { href: string; number: number; onSessionExpired: () => void }) {
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function download(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError(null);
    try {
      const report = await fetchReport(href, controller.signal);
      if (controller.signal.aborted) return;
      const blobUrl = URL.createObjectURL(report);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `service-order-${number}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (caught) {
      if (controller.signal.aborted) return;
      if (caught instanceof ApiError && caught.status === 401) {
        onSessionExpired();
      } else {
        setError(caught as Error);
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <>
      <a className="btn primary" href={href} aria-busy={pending} aria-disabled={pending || undefined} onClick={download}>
        Download report (PDF)
      </a>
      {error && <div className="download-feedback"><Notice error={error} /></div>}
    </>
  );
}

export function ResumeDeskSession({
  role,
  children,
  onResumed,
}: { role: Role; children: ReactNode; onResumed: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { authError, pendingRole, selectRole } = useSession();

  useEffect(() => {
    heading.current?.focus();
  }, []);

  async function resume() {
    if (await selectRole(role)) onResumed();
  }

  return (
    <div className="desk-page">
      <section className="access-plate" aria-labelledby="expired-session-title">
        <h1 id="expired-session-title" ref={heading} tabIndex={-1}>Session expired</h1>
        <p className="access-copy">{children}</p>
        <Notice error={authError} />
        <button className="btn primary" type="button" disabled={pendingRole !== null} aria-busy={pendingRole === role} onClick={resume}>
          {pendingRole ? "Resuming…" : `Resume as ${roleLabels[role]}`}
        </button>
      </section>
    </div>
  );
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
