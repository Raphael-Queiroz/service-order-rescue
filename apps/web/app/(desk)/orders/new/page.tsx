"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ApiError, json, request, type Order } from "../../../../lib/orders";
import { DeskRolePlate } from "../../../desk-role-plate";
import { Field, fieldError, Notice, ResumeDeskSession, validationProps } from "../../../order-ui";
import { useSession } from "../../../session-context";
import { useDesk } from "../../desk-context";

const fields = [
  { name: "customer_name", label: "Customer", limit: 100, placeholder: "Customer or company name" },
  { name: "equipment", label: "Equipment identification", limit: 120, placeholder: "Equipment name or model" },
  { name: "reported_issue", label: "Customer report", limit: 2000, placeholder: "Describe the problem reported by the customer" },
] as const;

const emptyDraft = { customer_name: "", equipment: "", reported_issue: "" };

export default function NewOrderPage() {
  const router = useRouter();
  const { role, ready, pendingRole, authError, focusDeskHeading, selectRole, handleUnauthorized } = useSession();
  const { recordOwn, takeOpenFocus } = useDesk();
  const [error, setError] = useState<Error | null>(null);
  const [pending, setPending] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [sessionExpired, setSessionExpired] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const errorSummary = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const deskHeading = useCallback((element: HTMLHeadingElement | null) => {
    heading.current = element;
    focusDeskHeading(element);
    if (element && takeOpenFocus()) element.focus();
  }, [focusDeskHeading, takeOpenFocus]);
  const focusAfterResume = useRef(false);

  useEffect(() => {
    if (pending || !(error instanceof ApiError) || error.status !== 422) return;
    const firstInvalidField = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (firstInvalidField ?? errorSummary.current)?.focus();
  }, [error, pending]);

  useEffect(() => {
    if (role === "reception" && !sessionExpired && focusAfterResume.current) {
      focusAfterResume.current = false;
      heading.current?.focus();
    }
  }, [role, sessionExpired]);

  if (!ready) {
    return <p className="empty" role="status">Loading desk…</p>;
  }

  if (!role) {
    if (sessionExpired) {
      return (
        <ResumeDeskSession role="reception" onResumed={() => {
          focusAfterResume.current = true;
          setSessionExpired(false);
        }}>
          Resume as Reception to continue with your new order. Your entries are still here.
        </ResumeDeskSession>
      );
    }
    return <DeskRolePlate />;
  }

  if (role === "technician") {
    return (
      <section className="file paper" aria-labelledby="new-order-access-title">
        <div className="access-plate">
          <h2 id="new-order-access-title" ref={deskHeading} tabIndex={-1}>New service order</h2>
          <p className="access-copy" role="status">Only Reception can open new service orders.</p>
          <Notice error={authError} />
          <div className="actions">
            <Link className="btn" href="/">Back to orders</Link>
            <button
              type="button"
              className="btn primary"
              disabled={pendingRole !== null}
              aria-busy={pendingRole === "reception"}
              onClick={() => void selectRole("reception")}
            >
              {pendingRole === "reception" ? "Switching…" : "Switch to Reception"}
            </button>
          </div>
        </div>
      </section>
    );
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const order = await request<Order>("", json("POST", draft));
      recordOwn(order);
      router.push("/orders/" + order.number);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setSessionExpired(true);
        handleUnauthorized();
      } else {
        setError(caught as Error);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="file paper" aria-labelledby="intake-title">
      <form ref={form} className="intake" onSubmit={create} noValidate>
        <div className="service-head">
          <h2 id="intake-title" ref={deskHeading} tabIndex={-1}>Check in a new order</h2>
        </div>
        {error && (
          <div ref={errorSummary} tabIndex={-1}>
            <Notice error={error} />
          </div>
        )}
        <fieldset className="intake" disabled={pending}>
          <div className="row">
            {fields.slice(0, 2).map((field) => fieldFor(field))}
          </div>
          {fieldFor(fields[2])}
          <div className="actions">
            <button className="btn primary" type="submit" aria-busy={pending}>
              {pending ? "Creating…" : "Create order"}
            </button>
            <Link className="btn" href="/" scroll={false}>Cancel</Link>
          </div>
        </fieldset>
      </form>
    </section>
  );

  function fieldFor({ name, label, limit, placeholder }: (typeof fields)[number]) {
    const message = fieldError(error, name);
    const props = {
      id: name,
      name,
      maxLength: limit,
      placeholder,
      required: true,
      value: draft[name],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = event.target.value;
        setDraft((current) => ({ ...current, [name]: value }));
      },
      ...validationProps(name, message),
    };
    return (
      <Field key={name} name={name} label={label} message={message}>
        {name === "reported_issue" ? <textarea {...props} rows={4} /> : <input {...props} />}
      </Field>
    );
  }
}
