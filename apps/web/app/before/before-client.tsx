"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import styles from "./before.module.css";

const STORAGE_KEY = "ipe-workshop:before:1042";
const LEGACY_KEY = "oficina-ipe:before:1042";
const CHANGE_EVENT = "ipe-before-storage";

type BeforeOrder = {
  started: boolean;
  work: string;
  startedAt: string | null;
};

type Snapshot = {
  detail: boolean;
  order: BeforeOrder;
  temporary: boolean;
};

const initialOrder: BeforeOrder = { started: false, work: "", startedAt: null };
const serverSnapshot = JSON.stringify({ detail: false, order: initialOrder, temporary: false });
let transientOrder: BeforeOrder | null = null;

function readSnapshotString(): string {
  if (typeof window === "undefined") return serverSnapshot;
  const detail = window.location.hash === "#order-1042" || window.location.hash === "#os-1042";
  if (transientOrder) return JSON.stringify({ detail, order: transientOrder, temporary: true });
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return JSON.stringify({ detail, order: initialOrder, temporary: true });
  }
  let order = initialOrder;
  try {
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BeforeOrder>;
      order = {
        started: Boolean(parsed.started),
        work: typeof parsed.work === "string" ? parsed.work : "",
        startedAt: typeof parsed.startedAt === "string" ? parsed.startedAt : null,
      };
    }
  } catch {
    // Discard a malformed record while keeping storage-backed saves available.
  }
  return JSON.stringify({ detail, order, temporary: false });
}

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("hashchange", callback);
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

function writeStoredOrder(order: BeforeOrder) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(order));
    transientOrder = null;
  } catch {
    transientOrder = order;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return transientOrder === null;
}

export function BeforePrototype() {
  const rawSnapshot = useSyncExternalStore(subscribe, readSnapshotString, () => serverSnapshot);
  const { detail, order, temporary } = JSON.parse(rawSnapshot) as Snapshot;
  const [workDraft, setWorkDraft] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const previousDetail = useRef<boolean | null>(null);
  const workField = useRef<HTMLTextAreaElement>(null);
  const focusWork = useRef(false);

  const status = order.started ? "In progress" : "Open";
  const workValue = workDraft ?? order.work;

  useEffect(() => {
    if (previousDetail.current !== null && previousDetail.current !== detail) heading.current?.focus();
    previousDetail.current = detail;
  }, [detail]);

  useEffect(() => {
    if (detail && order.started && focusWork.current) {
      focusWork.current = false;
      workField.current?.focus();
    }
  }, [detail, order.started]);

  function startService() {
    setResetMessage("");
    setFeedback("");
    setWorkDraft(null);
    focusWork.current = true;
    writeStoredOrder({
      ...order,
      started: true,
      startedAt: new Date().toISOString(),
    });
  }

  function saveProgress() {
    setResetMessage("");
    const trimmed = workValue.trim();
    setWorkDraft(null);
    const saved = writeStoredOrder({
      ...order,
      work: trimmed,
    });
    setFeedback(saved
      ? "Progress saved in this browser only."
      : "Progress kept in this tab until you reload or close it.");
  }

  function resetDemo() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_KEY);
      transientOrder = null;
    } catch {
      transientOrder = initialOrder;
    }
    setWorkDraft(null);
    setFeedback("");
    setResetMessage(transientOrder
      ? "Demo reset in this tab. Reloading may restore earlier browser data."
      : "Local browser demo reset to Open.");
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  const startedLabel = order.startedAt
    ? new Date(order.startedAt).toLocaleString("en-US", { timeZone: "America/Sao_Paulo" })
    : "";

  return (
    <div className={styles.page}>
      <aside className={styles.banner} aria-label="Prototype limitation notice">
        <p aria-live="polite">
          <strong>Before snapshot — Browser-only prototype.</strong>{" "}
          {temporary ? (
            <>Browser storage is unavailable. Changes are kept in this tab until you reload or close it.</>
          ) : (
            <>Data is saved only in this browser&apos;s <code>localStorage</code>. Open this URL in
              another browser profile to see why Reception never receives Technician updates.</>
          )}
        </p>
        <div className={styles.bannerActions}>
          <Link className={styles.rescueLink} href="/">
            Open rescued app →
          </Link>
          <button type="button" className={styles.resetButton} onClick={resetDemo}>
            Reset local demo
          </button>
        </div>
      </aside>
      <header className={styles.header}>
        <strong>Ipe Repair Workshop</strong> · Browser-only demo
      </header>
      <main className={styles.main} id="main">
        <p className={styles.note}>The workshop, customer and service record are fictional.</p>
        <p className={styles.resetStatus} role="status">{resetMessage}</p>
        {!detail ? (
          <>
            <h1 className={styles.heading} ref={heading} tabIndex={-1}>Service orders</h1>
            <article className={styles.card}>
              <p>
                <a className={styles.link} href="#order-1042">
                  <strong>Order #1042</strong> · Horizon Stationery
                </a>
              </p>
              <p>Laser printer · {status}</p>
            </article>
          </>
        ) : (
          <>
            <p className={styles.backRow}>
              <a className={styles.link} href="#orders">
                ← Service orders
              </a>
            </p>
            <article className={styles.card}>
              <h1 className={styles.heading} ref={heading} tabIndex={-1}>Order #1042</h1>
              <p>
                <strong>Horizon Stationery</strong> · Laser printer
              </p>
              <p>The paper jams on the second page.</p>
              <p role="status">
                <strong id="status">{status}</strong>
              </p>
              {order.started ? (
                <>
                  <p>
                    Rafael Nunes · <time>{startedLabel}</time>
                  </p>
                  <label className={styles.label} htmlFor="work">
                    Work performed
                  </label>
                  <textarea
                    id="work"
                    ref={workField}
                    className={styles.textarea}
                    value={workValue}
                    onChange={(event) => {
                      setFeedback("");
                      setWorkDraft(event.target.value);
                    }}
                  />
                  <button type="button" id="save" className={styles.actionButton} onClick={saveProgress}>
                    Save progress
                  </button>
                  <p id="feedback" className={styles.feedback} role="status">
                    {feedback}
                  </p>
                </>
              ) : (
                <button type="button" id="start" className={styles.actionButton} onClick={startService}>
                  Start service
                </button>
              )}
            </article>
          </>
        )}
      </main>
    </div>
  );
}
