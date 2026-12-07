"use client";

/* The archive of service files. Each order is a numbered tab in the drawer; the open file
 * (the route's page) is placed right under the row that holds its tab. The page always sits
 * in the same keyed slot, so it keeps its state when tabs, filters or the session change. */

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { ApiError, listOrders, statusLabels, type Order, type OrderSummary, type Role, type Status } from "../../lib/orders";
import { Notice, StatusBadge } from "../order-ui";
import { useSession } from "../session-context";
import { DeskContext, describeChanges, type ChangeKey, type DeskContextValue } from "./desk-context";
import { draftNumbers, readFilter, readSeen, seenOrder, writeFilter, writeSeen } from "./desk-storage";

const LIST_LIMIT = 100;
const DETAIL_KEYS = ["status", "technician_name", "work_performed", "test_result", "print_test_done", "has_photo"] as const;

const filters: [Status | "", string][] = [
  ["", "All"],
  ["open", statusLabels.open],
  ["in_progress", statusLabels.in_progress],
  ["completed", statusLabels.completed],
];

type ListState = { items: OrderSummary[]; total: number; error: Error | null };

type DeskState = {
  role: Role | null;
  status: Status | "";
  query: string;
  list: ListState | null;
  changes: Record<number, ChangeKey[]>;
  dirty: number[];
};

function deskFor(role: Role | null): DeskState {
  return {
    role,
    status: role ? readFilter(role) : "",
    query: "",
    list: null,
    changes: {},
    dirty: role ? draftNumbers(role) : [],
  };
}

function selectedFrom(pathname: string | null): number | "new" | null {
  if (pathname === "/orders/new") return "new";
  const match = pathname?.match(/^\/orders\/(\d+)$/);
  return match ? Number(match[1]) : null;
}

function columnsFor(deskWidth: number, drawerWidth: number) {
  if (deskWidth < 640) return 1;
  return Math.max(2, Math.min(5, Math.floor((drawerWidth + 6) / 196)));
}

function mergeChanges(current: Record<number, ChangeKey[]>, found: Record<number, ChangeKey[]>) {
  const next = { ...current };
  for (const [number, keys] of Object.entries(found)) {
    const merged = [...(next[Number(number)] ?? []), ...keys];
    // Precise fields replace the generic "details" mark.
    const precise = merged.filter((key) => key !== "details");
    next[Number(number)] = [...new Set(precise.length ? precise : merged)];
  }
  return next;
}

/* Compares a fresh list with the one this tab saw last, then remembers the fresh one. */
function noteList(role: Role, items: OrderSummary[]) {
  const seen = readSeen(role);
  const hadList = Object.keys(seen.list).length > 0;
  const found: Record<number, ChangeKey[]> = {};
  for (const item of items) {
    const old = seen.list[item.number];
    if (!old) {
      if (hadList) found[item.number] = ["new"];
    } else if (old.updated_at !== item.updated_at) {
      found[item.number] = [old.status !== item.status ? "status" : "details"];
    }
  }
  seen.list = Object.fromEntries(items.map(({ number, status, updated_at }) => [number, { status, updated_at }]));
  writeSeen(role, seen);
  return found;
}

function remember(role: Role, order: Order) {
  const seen = readSeen(role);
  const old = seen.orders[order.number];
  seen.orders[order.number] = seenOrder(order);
  seen.list[order.number] = { status: order.status, updated_at: order.updated_at };
  writeSeen(role, seen);
  return old;
}

function matches(order: OrderSummary, query: string) {
  if (!query) return true;
  return `#${order.number} ${order.number} ${order.customer_name} ${order.equipment}`.toLowerCase().includes(query);
}

const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;

export default function DeskLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { role, focusDeskHeading, handleUnauthorized } = useSession();
  const selected = selectedFrom(pathname);
  const [desk, setDesk] = useState(() => deskFor(role));
  const [reloadCount, setReloadCount] = useState(0);
  const [cols, setCols] = useState(4);
  const drawerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const openFocus = useRef(false);
  const closeFocus = useRef<number | null>(null);
  const selectedRef = useRef(selected);
  const missingRefresh = useRef<number | null>(null);

  // A new desk starts with its own filter, drafts and change marks.
  if (desk.role !== role) setDesk(deskFor(role));

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    if (!role) return;
    const controller = new AbortController();
    listOrders({ limit: LIST_LIMIT }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        const found = noteList(role, page.items);
        setDesk((current) => current.role !== role ? current : {
          ...current,
          list: { items: page.items, total: page.total, error: null },
          changes: mergeChanges(current.changes, found),
        });
      })
      .catch((error: Error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          handleUnauthorized();
          return;
        }
        setDesk((current) => current.role !== role ? current : {
          ...current,
          list: { items: current.list?.items ?? [], total: current.list?.total ?? 0, error },
        });
      });
    return () => controller.abort();
  }, [handleUnauthorized, reloadCount, role]);

  // An order opened by address, or just created, may be missing from the loaded list.
  const items = desk.list?.items;
  useEffect(() => {
    if (typeof selected !== "number" || !items || items.some((order) => order.number === selected)) return;
    if (missingRefresh.current === selected) return;
    missingRefresh.current = selected;
    setReloadCount((count) => count + 1);
  }, [items, selected]);

  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    const deskElement = drawer.closest<HTMLElement>(".desk");
    const observer = new ResizeObserver(() => {
      setCols(columnsFor(deskElement?.clientWidth ?? window.innerWidth, drawer.clientWidth));
    });
    observer.observe(drawer);
    return () => observer.disconnect();
  }, []);

  // "/" jumps to the search; Esc closes the open file when focus is not in a text field.
  useEffect(() => {
    if (!role) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const typing = target?.closest(
        'textarea, select, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="file"])',
      );
      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (event.key === "Escape" && !typing && typeof selectedRef.current === "number") {
        event.preventDefault();
        closeFocus.current = selectedRef.current;
        router.push("/", { scroll: false });
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [role, router]);

  // After Esc closes a file, focus returns to its tab.
  useEffect(() => {
    if (selected !== null || closeFocus.current === null) return;
    document.getElementById("tab-" + closeFocus.current)?.focus();
    closeFocus.current = null;
  }, [selected]);

  const refreshList = useCallback(() => setReloadCount((count) => count + 1), []);

  const noteLoaded = useCallback((order: Order) => {
    if (!role) return;
    const old = remember(role, order);
    if (!old || old.version === order.version) return;
    const fields = DETAIL_KEYS.filter((key) => old[key] !== order[key]);
    if (!fields.length) return;
    setDesk((current) => current.role !== role ? current : {
      ...current,
      changes: mergeChanges(current.changes, { [order.number]: fields }),
    });
  }, [role]);

  const recordOwn = useCallback((order: Order) => {
    if (!role) return;
    remember(role, order);
    setDesk((current) => {
      if (current.role !== role || !current.changes[order.number]) return current;
      const changes = { ...current.changes };
      delete changes[order.number];
      return { ...current, changes };
    });
    setReloadCount((count) => count + 1);
  }, [role]);

  const setDirty = useCallback((number: number, dirty: boolean) => {
    setDesk((current) => {
      if (current.dirty.includes(number) === dirty) return current;
      return {
        ...current,
        dirty: dirty ? [...current.dirty, number] : current.dirty.filter((value) => value !== number),
      };
    });
  }, []);

  const takeOpenFocus = useCallback(() => {
    const wanted = openFocus.current;
    openFocus.current = false;
    return wanted;
  }, []);

  const context = useMemo<DeskContextValue>(
    () => ({ changes: desk.changes, noteLoaded, recordOwn, refreshList, setDirty, takeOpenFocus }),
    [desk.changes, noteLoaded, recordOwn, refreshList, setDirty, takeOpenFocus],
  );

  function chooseFilter(status: Status | "") {
    if (role) writeFilter(role, status);
    setDesk((current) => ({ ...current, status }));
  }

  const file = <Fragment key="file">{children}</Fragment>;
  const list = desk.list;
  const query = desk.query.trim().toLowerCase();
  const visible = (list?.items ?? []).filter(
    (order) => (!desk.status || order.status === desk.status) && matches(order, query),
  );

  const drawerItems: ReactNode[] = [];
  if (!role) {
    drawerItems.push(file);
  } else {
    const tabs: { id: number | "new"; node: ReactNode }[] = [];
    if (selected === "new" && role === "reception") {
      tabs.push({
        id: "new",
        node: (
          <div key="new" className="tab new-tab" aria-current="page">
            <span className="tab-top"><b className="code">New</b><span className="status" data-s="open">Draft</span></span>
            <span className="tab-device">New service order</span>
            <span className="tab-customer">Filling in below</span>
          </div>
        ),
      });
    }
    for (const order of visible) {
      const open = selected === order.number;
      const changed = desk.changes[order.number];
      const unsaved = role === "technician" && order.status !== "completed" && desk.dirty.includes(order.number);
      tabs.push({
        id: order.number,
        node: (
          <Link
            key={"tab-" + order.number}
            id={"tab-" + order.number}
            className="tab"
            href={open ? "/" : "/orders/" + order.number}
            scroll={open ? false : undefined}
            aria-current={open ? "page" : undefined}
            onClick={(event) => {
              if (!open && isPlainClick(event)) openFocus.current = true;
            }}
          >
            <span className="tab-top">
              <b className="code">#{order.number}</b>
              <StatusBadge status={order.status} />
            </span>
            <span className="tab-device">{order.equipment}</span>
            <span className="tab-customer">{order.customer_name}</span>
            {unsaved ? (
              <span className="tab-flag">Unsaved notes</span>
            ) : changed ? (
              <span className="tab-flag">Updated: {describeChanges(changed)}</span>
            ) : null}
            {open && <span className="sr-only">. Open file, select to close</span>}
          </Link>
        ),
      });
    }
    const at = tabs.findIndex((tab) => tab.id === selected);
    const rowEnd = at < 0 ? -1 : Math.min(tabs.length - 1, Math.floor(at / cols) * cols + cols - 1);
    if (at < 0) drawerItems.push(file);
    tabs.forEach((tab, index) => {
      drawerItems.push(tab.node);
      if (index === rowEnd) drawerItems.push(file);
    });

    if (!list) {
      drawerItems.push(<p key="loading" className="drawer-note" role="status">Loading orders…</p>);
    } else if (list.error) {
      drawerItems.push(
        <div key="error" className="drawer-empty">
          <Notice error={list.error} />
          <button type="button" className="btn" onClick={refreshList}>Try again</button>
        </div>,
      );
    } else if (!tabs.length) {
      const typed = desk.query.trim();
      const statusName = desk.status ? statusLabels[desk.status].toLowerCase() : "";
      const elsewhere = typed && desk.status ? list.items.filter((order) => matches(order, query)).length : 0;
      let text = "No service files yet.";
      if (typed && desk.status) {
        text = `No ${statusName} files match “${typed}”.`;
        if (elsewhere) text += ` ${elsewhere === 1 ? "One file matches" : `${elsewhere} files match`} in other statuses.`;
      } else if (typed) {
        text = `No service files match “${typed}”. Try an order number, a customer or a piece of equipment.`;
      } else if (desk.status) {
        text = `No ${statusName} files right now.`;
      }
      drawerItems.push(
        <div key="empty" className="drawer-empty">
          <p role="status">{text}</p>
          {(typed || desk.status) && (
            <div className="actions">
              {typed && (
                <button type="button" className="btn" onClick={() => {
                  setDesk((current) => ({ ...current, query: "" }));
                  searchRef.current?.focus();
                }}>
                  Clear search
                </button>
              )}
              {desk.status && (
                <button type="button" className="btn" onClick={() => chooseFilter("")}>Show all statuses</button>
              )}
            </div>
          )}
        </div>,
      );
    }
  }

  const changed = Object.keys(desk.changes).map(Number);
  const total = list?.items.length ?? 0;
  const count = (status: Status | "") => (list?.items ?? []).filter((order) => !status || order.status === status).length;

  return (
    <DeskContext.Provider value={context}>
      <div className={role ? "archive" : undefined}>
        {role && (
          <>
            <div className="archive-head">
              <div>
                <h1 ref={pathname === "/" ? focusDeskHeading : undefined} tabIndex={-1}>Service files</h1>
                <p>
                  {role === "reception"
                    ? "Check in equipment at the counter and follow each repair."
                    : "Open a numbered file to work on it at the bench."}
                </p>
              </div>
              {role === "reception" && (
                <Link
                  className={selected === null ? "btn primary" : "btn"}
                  href="/orders/new"
                  aria-disabled={selected === "new" || undefined}
                  onClick={(event) => {
                    if (isPlainClick(event)) openFocus.current = true;
                  }}
                >
                  New order
                </Link>
              )}
            </div>
            <div className="finder">
              <div className="field">
                <label htmlFor="order-search">Find an order</label>
                <input
                  ref={searchRef}
                  id="order-search"
                  type="search"
                  value={desk.query}
                  placeholder="Order number, customer or equipment"
                  autoComplete="off"
                  onChange={(event) => {
                    const value = event.target.value;
                    setDesk((current) => ({ ...current, query: value }));
                  }}
                />
              </div>
              <div className="filters" role="group" aria-label="Order status">
                {filters.map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={desk.status === value} onClick={() => chooseFilter(value)}>
                    {label}
                    {list && <span aria-hidden="true">{count(value)}</span>}
                  </button>
                ))}
              </div>
            </div>
            {changed.length > 0 && (
              <p className="notice update" role="status">
                Updated since your last load:{" "}
                {changed.map((number, index) => (
                  <Fragment key={number}>
                    {index > 0 && ", "}
                    <b>#{number}</b> ({describeChanges(desk.changes[number])})
                  </Fragment>
                ))}
                .
              </p>
            )}
            <div className="result-line">
              <p>
                {!list
                  ? " "
                  : visible.length === total
                    ? `${total} service ${total === 1 ? "file" : "files"}`
                    : `${visible.length} of ${total} service files`}
                {list && list.total > total && ` · showing the ${total} most recent of ${list.total}`}
              </p>
              <p className="keys">Press <kbd>/</kbd> to search · <kbd>Esc</kbd> closes a file</p>
            </div>
          </>
        )}
        <div
          ref={drawerRef}
          className={role ? "drawer" : undefined}
          style={role ? ({ "--cols": cols } as CSSProperties) : undefined}
        >
          {drawerItems}
        </div>
      </div>
    </DeskContext.Provider>
  );
}
