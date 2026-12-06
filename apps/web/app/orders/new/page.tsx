"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiError, json, request, type Order } from "../../../lib/orders";
import { DeskRolePlate } from "../../desk-role-plate";
import { Field, fieldError, Notice, validationProps } from "../../order-ui";
import { useSession } from "../../session-context";

const fields = [
  { name: "customer_name", label: "Customer", limit: 100, placeholder: "Customer or company name" },
  { name: "equipment", label: "Equipment identification", limit: 120, placeholder: "Equipment name or model" },
  { name: "reported_issue", label: "Customer report", limit: 2000, placeholder: "Describe the problem reported by the customer" },
] as const;

export default function NewOrderPage() {
  const router = useRouter();
  const { role, ready, pendingRole, authError, selectRole, handleUnauthorized } = useSession();
  const [error, setError] = useState<Error | null>(null);
  const [pending, setPending] = useState(false);

  if (!ready) {
    return <p className="empty" role="status">Loading desk…</p>;
  }

  if (!role) {
    return <DeskRolePlate />;
  }

  if (role === "technician") {
    return (
      <>
        <Link className="back" href="/">← Service orders</Link>
        <section className="access-plate" aria-labelledby="new-order-access-title">
          <h1 id="new-order-access-title">New service order</h1>
          <p className="access-copy" role="status">Only Reception can open new service orders.</p>
          <Notice error={authError} />
          <div className="actions">
            <Link className="button" href="/">Back to orders</Link>
            <button
              type="button"
              className="primary"
              disabled={pendingRole !== null}
              onClick={() => void selectRole("reception")}
            >
              {pendingRole === "reception" ? "Switching…" : "Switch to Reception"}
            </button>
          </div>
        </section>
      </>
    );
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(null);
    try {
      const order = await request<Order>("", json("POST", data));
      router.push("/orders/" + order.number);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        handleUnauthorized();
        setPending(false);
        return;
      }
      setError(caught as Error);
      setPending(false);
    }
  }

  return (
    <>
      <Link className="back" href="/">← Service orders</Link>
      <div className="intake-grid">
        <h1>New service order</h1>
        <form onSubmit={create} noValidate>
          <Notice error={error} />
          <fieldset disabled={pending}>
            {fields.map(({ name, label, limit, placeholder }) => {
              const message = fieldError(error, name);
              const props = {
                id: name,
                name,
                maxLength: limit,
                placeholder,
                required: true,
                ...validationProps(name, message),
              };
              return (
                <Field key={name} name={name} label={label} message={message}>
                  {name === "reported_issue" ? <textarea {...props} rows={5} /> : <input {...props} />}
                </Field>
              );
            })}
            <div className="actions">
              <button className="button primary" type="submit">
                {pending ? "Creating…" : "Create order"}
              </button>
              <Link className="button" href="/">Cancel</Link>
            </div>
          </fieldset>
        </form>
      </div>
    </>
  );
}
