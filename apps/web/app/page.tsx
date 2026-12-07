"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ApiError,
  formatDate,
  listOrders,
  statusLabels,
  type OrderPage,
  type Role,
  type Status,
} from "../lib/orders";
import { DeskRolePlate } from "./desk-role-plate";
import { Notice, StatusBadge } from "./order-ui";
import { useSession } from "./session-context";

const PAGE_LIMIT = 50;

const filters = [
  ["", "All"],
  ["open", statusLabels.open],
  ["in_progress", statusLabels.in_progress],
  ["completed", statusLabels.completed],
] as const;

type Results = {
  key: string;
  page: OrderPage;
  error: Error | null;
};

type ListPosition = { status: Status | ""; offset: number };
const firstPage: ListPosition = { status: "", offset: 0 };

function listPositionKey(role: Role) {
  return "ipe-workshop:order-list:" + role;
}

function readListPosition(role: Role): ListPosition {
  try {
    const saved: Partial<ListPosition> | null = JSON.parse(
      sessionStorage.getItem(listPositionKey(role)) ?? "null",
    );
    if (saved && filters.some(([status]) => status === saved.status)) {
      const { offset = 0, status = "" } = saved;
      if (Number.isSafeInteger(offset) && offset >= 0 && offset % PAGE_LIMIT === 0) {
        return { status, offset };
      }
    }
  } catch {
    // The list can work without browser storage.
  }
  return firstPage;
}

function OrdersList({ role }: { role: Role }) {
  const { focusDeskHeading, handleUnauthorized } = useSession();
  const [{ status, offset }, setPosition] = useState(() => readListPosition(role));
  const [reloadCount, setReloadCount] = useState(0);
  const [results, setResults] = useState<Results | null>(null);

  const queryKey = `${role}:${status}:${offset}:${reloadCount}`;

  useEffect(() => {
    try {
      sessionStorage.setItem(listPositionKey(role), JSON.stringify({ status, offset }));
    } catch {
      // Storage is optional for the current list view.
    }
  }, [offset, role, status]);

  useEffect(() => {
    const controller = new AbortController();
    listOrders({ status, limit: PAGE_LIMIT, offset }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        if (offset > 0 && offset >= page.total) {
          const lastOffset = Math.floor(Math.max(0, page.total - 1) / PAGE_LIMIT) * PAGE_LIMIT;
          setPosition({ status, offset: lastOffset });
          return;
        }
        setResults({ key: queryKey, page, error: null });
      })
      .catch((error: Error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          handleUnauthorized();
          return;
        }
        setResults({
          key: queryKey,
          page: { items: [], total: 0, limit: PAGE_LIMIT, offset },
          error,
        });
      });
    return () => controller.abort();
  }, [handleUnauthorized, offset, queryKey, status]);

  const current = results?.key === queryKey ? results : null;

  function chooseFilter(nextStatus: Status | "") {
    setPosition({ status: nextStatus, offset: 0 });
  }

  return (
    <>
      <div className="list-head">
        <h1 ref={focusDeskHeading} tabIndex={-1}>Service orders</h1>
        {role === "reception" ? (
          <Link className="button primary" href="/orders/new">
            New order
          </Link>
        ) : (
          <p className="role-caption">Signed in as Technician — select an order to work on.</p>
        )}
      </div>
      <section aria-label="Service order list">
        <div className="filters" role="group" aria-label="Order status">
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => chooseFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {!current ? (
          <p className="empty" role="status">Loading orders…</p>
        ) : current.error ? (
          <div className="empty">
            <Notice error={current.error} />
            <button type="button" onClick={() => setReloadCount((count) => count + 1)}>
              Try again
            </button>
          </div>
        ) : !current.page.items.length ? (
          <p className="empty" role="status">No orders with this status.</p>
        ) : (
          <>
            <div className="labels" aria-hidden="true">
              <span>Order</span>
              <span>Customer / Reported issue</span>
              <span>Equipment</span>
              <span>Status</span>
              <span>Updated</span>
            </div>
            <ul className="orders">
              {current.page.items.map((order) => (
                <li key={order.number}>
                  <Link className="row" href={"/orders/" + order.number}>
                    <span className="id">#{order.number}</span>
                    <span className="customer">
                      <strong>{order.customer_name}</strong>
                      <small>{order.reported_issue}</small>
                    </span>
                    <span className="equipment">{order.equipment}</span>
                    <StatusBadge status={order.status} />
                    <time dateTime={order.updated_at}>
                      <span className="mobile-updated">Updated </span>
                      {formatDate(order.updated_at)}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
            {current.page.total > PAGE_LIMIT && (
              <div className="pagination" aria-label="Pagination">
                <span className="page-count">
                  Showing {offset + 1}–
                  {Math.min(offset + current.page.items.length, current.page.total)} of{" "}
                  {current.page.total} orders
                </span>
                <div className="pagination-actions">
                  <button
                    type="button"
                    disabled={offset === 0}
                    onClick={() => setPosition({ status, offset: Math.max(0, offset - PAGE_LIMIT) })}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={offset + PAGE_LIMIT >= current.page.total}
                    onClick={() => setPosition({ status, offset: offset + PAGE_LIMIT })}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}

export default function HomePage() {
  const { role, ready } = useSession();

  if (!ready) {
    return <p className="empty" role="status">Loading desk…</p>;
  }

  if (!role) {
    return <DeskRolePlate />;
  }

  return <OrdersList key={role} role={role} />;
}
