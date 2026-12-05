"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDate, request, statusLabels, type OrderSummary, type Status } from "../lib/orders";
import { Notice, StatusBadge } from "./order-ui";

const filters = [
  ["", "All"],
  ["open", statusLabels.open],
  ["in_progress", statusLabels.in_progress],
  ["completed", statusLabels.completed],
] as const;

type Results = { status: string; orders: OrderSummary[]; error: Error | null };

export default function OrdersPage() {
  const [status, setStatus] = useState<Status | "">("");
  const [results, setResults] = useState<Results | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    request<OrderSummary[]>(status ? "?status=" + status : "", { signal: controller.signal })
      .then((orders) => setResults({ status, orders, error: null }))
      .catch((error: Error) => {
        if (!controller.signal.aborted) setResults({ status, orders: [], error });
      });
    return () => controller.abort();
  }, [status]);

  const current = results?.status === status ? results : null;

  return (
    <>
      <div className="list-head">
        <h1>Service orders</h1>
        <Link className="button primary" href="/orders/new">New order</Link>
      </div>
      <section aria-label="Service order list">
        <div className="filters" role="group" aria-label="Order status">
          {filters.map(([value, label]) => (
            <button key={value} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>
          ))}
        </div>
        {!current ? <p className="empty" role="status">Loading orders…</p>
          : current.error ? <div className="empty"><Notice error={current.error} /><button onClick={() => location.reload()}>Try again</button></div>
          : !current.orders.length ? <p className="empty" role="status">No orders with this status.</p>
          : <>
            <div className="labels" aria-hidden="true">
              <span>Order</span><span>Customer / Reported issue</span><span>Equipment</span><span>Status</span><span>Updated</span>
            </div>
            <ul className="orders">
              {current.orders.map((order) => (
                <li key={order.number}>
                  <Link className="row" href={"/orders/" + order.number}>
                    <span className="id">#{order.number}</span>
                    <span className="customer"><strong>{order.customer_name}</strong><small>{order.reported_issue}</small></span>
                    <span>{order.equipment}</span>
                    <StatusBadge status={order.status} />
                    <time dateTime={order.updated_at}>{formatDate(order.updated_at)}</time>
                  </Link>
                </li>
              ))}
            </ul>
          </>}
      </section>
    </>
  );
}
