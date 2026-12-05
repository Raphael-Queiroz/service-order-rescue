"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { json, request, type Order } from "../../../lib/orders";
import { Field, fieldError, Notice, validationProps } from "../../order-ui";

const fields = [
  { name: "customer_name", label: "Customer", limit: 100, placeholder: "Customer or company name" },
  { name: "equipment", label: "Equipment identification", limit: 120, placeholder: "Equipment name or model" },
  { name: "reported_issue", label: "Customer report", limit: 2000, placeholder: "Describe the problem reported by the customer" },
] as const;

export default function NewOrderPage() {
  const router = useRouter();
  const [error, setError] = useState<Error | null>(null);
  const [pending, setPending] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(null);
    try {
      const order = await request<Order>("", json("POST", data));
      router.push("/orders/" + order.number);
    } catch (error) {
      setError(error as Error);
      setPending(false);
    }
  }

  return (
    <>
      <Link className="back" href="/">← Service orders</Link>
      <div className="intake-grid"><h1>New service order</h1>
      <form onSubmit={create} noValidate>
        <Notice error={error} />
        <fieldset disabled={pending}>
          {fields.map(({ name, label, limit, placeholder }) => {
            const message = fieldError(error, name);
            const props = { id: name, name, maxLength: limit, placeholder, required: true, ...validationProps(name, message) };
            return (
              <Field key={name} name={name} label={label} message={message}>
                {name === "reported_issue" ? <textarea {...props} rows={5} /> : <input {...props} />}
              </Field>
            );
          })}
          <div className="actions">
            <button className="button primary" type="submit">{pending ? "Creating…" : "Create order"}</button>
            <Link className="button secondary" href="/">Cancel</Link>
          </div>
        </fieldset>
      </form></div>
    </>
  );
}
