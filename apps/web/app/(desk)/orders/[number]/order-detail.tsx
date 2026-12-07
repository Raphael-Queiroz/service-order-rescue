"use client";

/* The API serves uploaded images directly through the same-origin proxy. */
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import {
  ApiError,
  formatDate,
  json,
  request,
  type Order,
  type Progress,
  type Role,
} from "../../../../lib/orders";
import { DeskRolePlate } from "../../../desk-role-plate";
import { Field, fieldError, Notice, ReportDownload, ResumeDeskSession, StatusBadge, validationProps } from "../../../order-ui";
import { useSession } from "../../../session-context";
import { useDesk, type ChangeKey } from "../../desk-context";
import { readDraft, writeDraft } from "../../desk-storage";

const DEFAULT_TECHNICIAN = "Rafael Nunes";
const PHOTO_TYPES = ["image/jpeg", "image/png"];
const PHOTO_LIMIT = 2 * 1024 * 1024;
const LONG_REPORT = 220;
const LONG_EQUIPMENT = 34;

function progressOf(order: Progress): Progress {
  return {
    work_performed: order.work_performed,
    print_test_done: order.print_test_done,
    test_result: order.test_result,
  };
}

function draftOf(order: Order) {
  return { ...progressOf(order), technician_name: order.technician_name ?? DEFAULT_TECHNICIAN };
}

type OrderDraft = ReturnType<typeof draftOf>;
/* kept: the draft was carried over a newer record, so the saved values are shown beside it. */
type Editor = { order: Order; draft: OrderDraft; photoVersion: number; latest?: Order; kept?: boolean };
type OrderAction = "start" | "save" | "complete" | "photo";

function editorFor(order: Order): Editor {
  return { order, draft: draftOf(order), photoVersion: order.version };
}

function changesSince<T extends object>(original: T, draft: T): Partial<T> {
  return Object.fromEntries(
    (Object.keys(draft) as (keyof T)[])
      .filter((field) => original[field] !== draft[field])
      .map((field) => [field, draft[field]]),
  ) as Partial<T>;
}

function isDirty(editor: Editor) {
  return Object.keys(changesSince(draftOf(editor.order), editor.draft)).length > 0;
}

/* The editor this tab should show for a freshly loaded order, picking up unsaved notes. */
function editorFromStorage(role: Role, order: Order): Editor {
  const stored = role === "technician" ? readDraft(role, order.number) : null;
  if (!stored) return editorFor(order);
  const saved: Editor = { order: stored.order, draft: { ...draftOf(stored.order), ...stored.draft }, photoVersion: order.version };
  if (!isDirty(saved)) return editorFor(order);
  if (stored.order.version === order.version) return { ...saved, order };
  return { ...saved, latest: order };
}

function isPhotoSpecificError(error: Error | null, source: "order" | "photo" | null) {
  if (!error || source !== "photo") return false;
  if (!(error instanceof ApiError)) return false;
  if (error.status === 413 || error.status === 415 || Boolean(error.fields.file)) {
    return true;
  }
  return error.status === 409 && error.message.toLowerCase().includes("photo limit");
}

function photoProblem(file: File) {
  if (!PHOTO_TYPES.includes(file.type)) return "Choose a valid JPEG or PNG image.";
  if (file.size > PHOTO_LIMIT) return "Choose a photo up to 2 MiB.";
  return null;
}

function readiness(draft: OrderDraft) {
  const missing = [
    !draft.work_performed.trim() && "work performed",
    !draft.test_result.trim() && "test result",
    !draft.print_test_done && "verification test",
  ].filter((item): item is string => Boolean(item));
  if (!missing.length) return "Ready to complete.";
  const list = missing.length < 2 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}`;
  return `To complete, add: ${list}.`;
}

const progressFields = [
  ["work_performed", "Work performed", "Describe the work performed"],
  ["test_result", "Test result", "Describe the verification test result"],
] as const;

const reviewFields = [
  ["technician_name", "Technician"],
  ...progressFields,
  ["print_test_done", "Verification test completed"],
] as const;

function reviewValue(value: string | boolean) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return value || "—";
}

function OrderChangeReview({
  editor,
  latest,
  photo,
  onResolve,
}: {
  editor: Editor;
  latest: Order;
  photo: File | null;
  onResolve: (keepDraft: boolean) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const initialDraft = draftOf(editor.order);
  const latestDraft = draftOf(latest);
  const fields = reviewFields.filter(([field]) =>
    editor.draft[field] !== initialDraft[field] || latestDraft[field] !== initialDraft[field],
  );
  const canKeepEditing = latest.status === editor.order.status && latest.status !== "completed";

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <section className="file paper" aria-labelledby="order-change-title">
      <div className="access-plate">
        <StatusBadge status={latest.status} />
        <h2 id="order-change-title" ref={heading} tabIndex={-1}>
          Review changes to order #{latest.number}
        </h2>
        <p className="access-copy">
          {canKeepEditing
            ? "Compare your draft with the latest record. Keep your edits to review and save them. Fields you left untouched use the latest values."
            : "The order moved to a different stage. Copy any draft text you want to keep before opening the latest record."}
        </p>
        {fields.length > 0 && (
          <div className="review-fields">
            {fields.map(([field, label]) => (
              <section className="review-field" key={field}>
                <h3>{label}</h3>
                <dl>
                  <div>
                    <dt>{editor.draft[field] === initialDraft[field] ? "Previous record" : "Your edit"}</dt>
                    <dd>{reviewValue(editor.draft[field])}</dd>
                  </div>
                  <div>
                    <dt>Latest record</dt>
                    <dd>{field === "technician_name" ? latest.technician_name ?? "Unassigned" : reviewValue(latestDraft[field])}</dd>
                  </div>
                </dl>
              </section>
            ))}
          </div>
        )}
        {photo && (
          <p className="pending-photo">
            Selected photo: <b>{photo.name}</b>.{" "}
            {canKeepEditing ? "Keep your changes to retain this selection." : "The latest record cannot accept this selection."}
          </p>
        )}
        <div className="actions">
          {canKeepEditing && (
            <button className="btn primary" type="button" onClick={() => onResolve(true)}>
              Keep my changes
            </button>
          )}
          <button className="btn" type="button" onClick={() => onResolve(false)}>
            Use latest and discard draft
          </button>
        </div>
      </div>
    </section>
  );
}

function AccessibleReport({
  order,
  path,
  photoVersion,
  onSessionExpired,
}: { order: Order; path: string; photoVersion: number; onSessionExpired: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  const { focusDeskHeading } = useSession();
  const meta = [
    ["Customer", order.customer_name],
    ["Equipment", order.equipment],
    ["Technician", order.technician_name ?? "Unassigned"],
    ["Closed", formatDate(order.completed_at)],
  ];
  const lines = [
    ["Customer report", order.reported_issue],
    ["Work performed", order.work_performed],
    ["Verification test result", order.test_result],
  ];

  useEffect(() => {
    focusDeskHeading(title.current);
    if (title.current !== document.activeElement) title.current?.focus();
  }, [focusDeskHeading]);

  return (
    <section className="file paper" aria-labelledby="accessible-report-title">
      <Link className="back-link" href={"/orders" + path}>← Back to order #{order.number}</Link>
      <article className="report-sheet">
        <p className="order-line">
          <b className="code">Ipe Repair Workshop · Order #{order.number}</b>
          <StatusBadge status={order.status} />
        </p>
        <h2 id="accessible-report-title" ref={title} tabIndex={-1}>Service report #{order.number}</h2>
        <dl className="meta">
          {meta.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <dl className="lines">
          {lines.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {order.has_photo && (
          <section aria-labelledby="report-photo-title">
            <h3 id="report-photo-title">Order photo</h3>
            <figure className="photo-frame">
              <img
                className="preview-image"
                src={"/api/orders" + path + "/photo?v=" + photoVersion}
                alt={`Attached service photo for ${order.equipment}, order #${order.number}`}
              />
              <figcaption>Photo attached during bench service.</figcaption>
            </figure>
          </section>
        )}
        <p className="calm-note">Fictional records · São Paulo time</p>
        <div className="actions">
          <ReportDownload
            href={"/api/orders" + path + "/report.pdf"}
            number={order.number}
            onSessionExpired={onSessionExpired}
          />
        </div>
      </article>
    </section>
  );
}

/* A record line; lines another desk changed since this tab's last load are marked. */
function RecordLine({ label, changed, children }: { label: string; changed: boolean; children: ReactNode }) {
  return (
    <div className={changed ? "changed" : undefined}>
      <dt>{label}{changed && <span className="new-mark">Updated</span>}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function OrderDetailContent({
  number,
  role,
  sessionRole,
  showReport,
  onExpired,
  onResumed,
}: {
  number: string;
  role: Role | null;
  sessionRole: Role;
  showReport: boolean;
  onExpired: (role: Role) => void;
  onResumed: () => void;
}) {
  const { pendingRole, authError, focusDeskHeading, selectRole, handleUnauthorized } = useSession();
  const { changes, noteLoaded, recordOwn, refreshList, setDirty, takeOpenFocus } = useDesk();
  const path = "/" + encodeURIComponent(number);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoIssue, setPhotoIssue] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [pendingAction, setPendingAction] = useState<OrderAction | null>(null);
  const pending = pendingAction !== null;
  const [error, setError] = useState<Error | null>(null);
  const [errorSource, setErrorSource] = useState<"order" | "photo" | null>(null);
  const [notice, setNotice] = useState("");
  const mutation = useRef<AbortController | null>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const completeButton = useRef<HTMLButtonElement>(null);
  const photoHeading = useRef<HTMLHeadingElement>(null);
  const askBlock = useRef<HTMLDivElement>(null);
  const focusAfterAction = useRef<RefObject<HTMLElement | null> | null>(null);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const sectionTitle = useRef<HTMLHeadingElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const restoreReloadFocus = useRef(false);
  const fileHeading = useCallback((element: HTMLHeadingElement | null) => {
    if (!element) return;
    focusDeskHeading(element);
    if (takeOpenFocus()) element.focus();
  }, [focusDeskHeading, takeOpenFocus]);
  const missingHeading = useCallback((element: HTMLHeadingElement | null) => {
    if (!element) return;
    focusDeskHeading(element);
    if (takeOpenFocus() || document.activeElement === document.body) element.focus();
  }, [focusDeskHeading, takeOpenFocus]);

  const expireSession = useCallback(() => {
    if (!role) return;
    setLoading(true);
    onExpired(role);
    handleUnauthorized();
  }, [handleUnauthorized, onExpired, role]);

  useEffect(() => {
    if (!role) return;
    const controller = new AbortController();
    request<Order>(path, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        noteLoaded(result);
        setEditor((current) => {
          if (!current) return editorFromStorage(role, result);
          if (current.order.version === result.version) {
            const draft = role === "reception" ? draftOf(result) : current.draft;
            return { order: result, draft, photoVersion: current.photoVersion, kept: current.kept };
          }
          if (role === "reception") return editorFor(result);
          return { ...current, latest: result };
        });
        setLoadError(null);
        setError(null);
        setErrorSource(null);
        setLoading(false);
      })
      .catch((caught: Error) => {
        if (controller.signal.aborted) return;
        if (caught instanceof ApiError && caught.status === 401) {
          expireSession();
          return;
        }
        setLoadError(caught);
        setLoading(false);
      });
    return () => {
      controller.abort();
      mutation.current?.abort();
    };
  }, [expireSession, noteLoaded, path, reloadCount, role]);

  // Unsaved bench notes stay with this tab while other files are open.
  useEffect(() => {
    if (role !== "technician" || !editor || editor.latest) return;
    const dirty = editor.order.status !== "completed" && isDirty(editor);
    writeDraft(role, editor.order.number, dirty ? { order: editor.order, draft: editor.draft } : null);
    setDirty(editor.order.number, dirty);
  }, [editor, role, setDirty]);

  useEffect(() => {
    const target = focusAfterAction.current;
    if (pending || !target) return;
    focusAfterAction.current = null;
    if (target !== saveButton || document.activeElement === document.body) {
      target.current?.focus();
    }
  }, [pending]);

  useEffect(() => {
    if (!loading && restoreReloadFocus.current) {
      restoreReloadFocus.current = false;
      (reloadButton.current ?? sectionTitle.current ?? retryButton.current)?.focus();
    }
  }, [loading]);

  useEffect(() => {
    if (asking) askBlock.current?.focus();
  }, [asking]);

  async function change(action: OrderAction, options: { discardPhoto?: boolean; base?: Editor } = {}) {
    const current = options.base ?? editor;
    if (!current || current.latest || loading || mutation.current) return null;
    if (action === "photo" && !photo) return null;
    if (action === "complete" && photo && !options.discardPhoto) {
      // A chosen photo that was never saved gets one question before the order closes.
      setAsking(true);
      return null;
    }
    const { order, draft } = current;
    const restoreSaveFocus = action === "save" && document.activeElement === saveButton.current;
    const controller = new AbortController();
    mutation.current = controller;
    setPendingAction(action);
    setAsking(false);
    setError(null);
    setErrorSource(null);
    setNotice("");
    const version = order.version;
    let route = path;
    let init: RequestInit;
    if (action === "start") {
      route += "/start";
      init = json("POST", { technician_name: draft.technician_name, version });
    } else if (action === "photo") {
      const form = new FormData();
      form.set("version", String(version));
      if (photo) form.set("file", photo);
      route += "/photo";
      init = { method: "PUT", body: form };
    } else if (action === "complete") {
      route += "/complete";
      init = json("POST", { ...progressOf(draft), version });
    } else {
      const changed = changesSince(progressOf(order), progressOf(draft));
      init = json("PATCH", { ...changed, version });
    }
    try {
      const result = await request<Order>(route, { ...init, signal: controller.signal });
      if (controller.signal.aborted) return null;
      const next: Editor = {
        order: result,
        draft: action === "photo" ? draft : draftOf(result),
        photoVersion: action === "photo" ? result.version : current.photoVersion,
      };
      setEditor(next);
      recordOwn(result);
      if (action === "photo") focusAfterAction.current = completeButton;
      if (action === "start" || action === "complete") focusAfterAction.current = sectionTitle;
      if (restoreSaveFocus) focusAfterAction.current = saveButton;
      if (action === "photo" || action === "complete") setPhoto(null);
      setNotice(
        {
          start: "Service started.",
          save: "Progress saved.",
          complete: "Order completed. Reception can now download the report.",
          photo: "Photo saved.",
        }[action],
      );
      return next;
    } catch (caught) {
      if (controller.signal.aborted) return null;
      if (caught instanceof ApiError && caught.status === 401) {
        expireSession();
        return null;
      }
      setError(caught as Error);
      setErrorSource(action === "photo" ? "photo" : "order");
      if (action === "photo") focusAfterAction.current = photoHeading;
      return null;
    } finally {
      mutation.current = null;
      setPendingAction(null);
    }
  }

  async function savePhotoAndComplete() {
    const saved = await change("photo");
    if (saved) await change("complete", { discardPhoto: true, base: saved });
  }

  function choosePhoto(file: File | null) {
    setAsking(false);
    if (!file) return;
    const problem = photoProblem(file);
    setPhotoIssue(problem);
    setPhoto(problem ? null : file);
    if (errorSource === "photo") {
      setError(null);
      setErrorSource(null);
    }
  }

  function submitStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change("start");
  }

  function reloadOrder() {
    setNotice("");
    setError(null);
    setErrorSource(null);
    setLoadError(null);
    setLoading(true);
    setReloadCount((count) => count + 1);
  }

  function checkForUpdates() {
    restoreReloadFocus.current = true;
    reloadOrder();
    refreshList();
  }

  function updateDraft(next: Partial<OrderDraft>) {
    setEditor((current) => current && { ...current, draft: { ...current.draft, ...next } });
  }

  function resolveOrderChange(keepDraft: boolean) {
    if (!editor?.latest) return;
    const latest = editor.latest;
    const draft = draftOf(latest);
    const localChanges = keepDraft ? changesSince(draftOf(editor.order), editor.draft) : {};
    setEditor({ ...editorFor(latest), draft: { ...draft, ...localChanges }, kept: keepDraft });
    if (!keepDraft) setPhoto(null);
    setNotice(keepDraft ? "Your changes are back in the editor. Review and save when ready." : "Latest order loaded.");
  }

  if (!role) {
    return (
      <ResumeDeskSession role={sessionRole} onResumed={onResumed}>
        Resume to reopen order #{number}. Any unsaved edits and selected photo are kept on this page.
      </ResumeDeskSession>
    );
  }

  if (loadError instanceof ApiError && loadError.status === 404) {
    return (
      <section className="file paper" aria-labelledby="missing-order-title">
        <div className="access-plate">
          <h2 id="missing-order-title" ref={missingHeading} tabIndex={-1}>Order #{number} not found</h2>
          <p className="access-copy">Check the service files for the record you want to open.</p>
          <Link className="btn primary" href="/" scroll={false}>Back to service orders</Link>
        </div>
      </section>
    );
  }

  if (loading || loadError || !editor) {
    return (
      <section className="file paper" aria-labelledby="order-loading-title" aria-busy={!loadError}>
        {loadError ? (
          <div className="access-plate">
            <h2 id="order-loading-title" ref={focusDeskHeading} tabIndex={-1}>Order #{number}</h2>
            <Notice error={loadError} />
            <button ref={retryButton} className="btn" type="button" onClick={() => {
              restoreReloadFocus.current = true;
              reloadOrder();
            }}>Try again</button>
          </div>
        ) : (
          <p className="empty" role="status" id="order-loading-title">Loading order #{number}…</p>
        )}
      </section>
    );
  }

  if (editor.latest) {
    return <OrderChangeReview editor={editor} latest={editor.latest} photo={photo} onResolve={resolveOrderChange} />;
  }

  const { order, draft, photoVersion } = editor;
  const isTechnician = role === "technician";
  const inProgress = order.status === "in_progress";
  const completed = order.status === "completed";
  const editing = isTechnician && inProgress;
  const marks = changes[order.number] ?? [];
  const marked = (key: ChangeKey) => marks.includes(key) || marks.includes("new");
  const photoError = isPhotoSpecificError(error, errorSource) ? error : null;
  const topError = photoError ? null : error;
  const conflict = topError instanceof ApiError && topError.status === 409 ? topError : null;
  const checklistError = fieldError(topError, "print_test_done");
  const technicianError = fieldError(topError, "technician_name");
  const fileFieldError = fieldError(error, "file") ?? photoIssue ?? undefined;
  const photoDescription = [photo && "selected-photo", fileFieldError && "photo-error"]
    .filter(Boolean).join(" ") || undefined;

  if (showReport && role === "reception" && completed) {
    return <AccessibleReport order={order} path={path} photoVersion={photoVersion} onSessionExpired={expireSession} />;
  }

  const sectionHeading = order.status === "open"
    ? isTechnician ? "Start service" : "Waiting for service"
    : "Bench record";
  const longReport = order.reported_issue.length > LONG_REPORT;
  const complaint = (
    <dl className={longReport ? "complaint wide" : "complaint"}>
      <dt>Customer report</dt>
      <dd>{order.reported_issue}</dd>
    </dl>
  );
  const checkButton = (
    <button ref={reloadButton} type="button" className="btn small" onClick={checkForUpdates}>
      Check for updates
    </button>
  );

  const photoSection = (editing || order.has_photo) && (
    <section
      className={!editing && marked("has_photo") ? "attachment changed" : "attachment"}
      aria-labelledby="photo-heading"
      data-has-photo={order.has_photo ? "true" : "false"}
    >
      <div className="attach-head">
        <h3 id="photo-heading" ref={photoHeading} tabIndex={-1}>
          Order photo
          {!editing && marked("has_photo") && <span className="new-mark">Updated</span>}
        </h3>
        <small>{order.has_photo ? "Photo attached" : "No photo attached"}</small>
      </div>
      {editing && (
        <div className="picker">
          <label className="file-pick">
            {order.has_photo ? "Replace photo" : "Choose photo"}
            <input
              id="photo"
              type="file"
              accept="image/jpeg,image/png"
              onChange={(event) => {
                choosePhoto(event.currentTarget.files?.[0] ?? null);
                event.currentTarget.value = "";
              }}
              {...validationProps("photo", fileFieldError)}
              aria-describedby={photoDescription}
            />
          </label>
          {photo ? (
            <>
              <small id="selected-photo"><b>{photo.name}</b> chosen, not saved yet.</small>
              <button type="button" className="btn" aria-busy={pendingAction === "photo"} onClick={() => void change("photo")}>
                Save photo
              </button>
            </>
          ) : (
            <small>JPEG or PNG, up to 2 MiB.</small>
          )}
        </div>
      )}
      {fileFieldError && (
        <small className="field-error" id="photo-error" role="alert">
          {fileFieldError}
        </small>
      )}
      {photoError instanceof ApiError && !fieldError(error, "file") && (
        <div className="notice error" role="alert">
          {photoError.status === 409
            ? `${photoError.message} Existing order photos can still be replaced.`
            : photoError.message}
        </div>
      )}
      {order.has_photo && (
        <figure className="photo-frame">
          <img
            className="preview-image"
            src={"/api/orders" + path + "/photo?v=" + photoVersion}
            alt={"Equipment photo for order " + order.number}
          />
          <figcaption>Attached by {order.technician_name ?? "the technician"}</figcaption>
        </figure>
      )}
    </section>
  );

  return (
    <section className="file paper" aria-labelledby="file-title">
      <div className="plate">
        <div className="plate-copy">
          <p className="order-line">
            <b className="code">Order #{order.number}</b>
            <StatusBadge status={order.status} />
          </p>
          <h2
            id="file-title"
            ref={fileHeading}
            tabIndex={-1}
            className={order.equipment.length > LONG_EQUIPMENT ? "long" : undefined}
          >
            {order.equipment}
          </h2>
          <p className="plate-customer">{order.customer_name}</p>
          {!longReport && complaint}
        </div>
        <figure className="sketch">
          <img
            src="/hardware-workbench.png"
            width={1360}
            height={544}
            alt="Line drawing of a laptop, monitor and Wi-Fi router on a repair bench"
          />
          <figcaption>Workshop illustration</figcaption>
        </figure>
      </div>
      {longReport && complaint}

      {completed && (
        <div className="handover">
          <p className="stamp">
            <b>Completed · verification test done</b>
            <span className="time">Closed {formatDate(order.completed_at)}</span>
          </p>
          {role === "reception" ? (
            <>
              <p>
                The report carries the customer report, the bench work, the verification result
                {order.has_photo ? " and the order photo" : ""}.
              </p>
              <div className="actions">
                <ReportDownload
                  href={"/api/orders" + path + "/report.pdf"}
                  number={order.number}
                  onSessionExpired={expireSession}
                />
                <Link className="btn" href={"/orders" + path + "?report=html"}>
                  Read accessible report (HTML)
                </Link>
              </div>
            </>
          ) : (
            <>
              <p>Order completed. Final PDF report download is restricted to Reception.</p>
              <div className="actions">
                <button
                  type="button"
                  className="btn"
                  disabled={pendingRole !== null}
                  aria-busy={pendingRole === "reception"}
                  onClick={() => void selectRole("reception")}
                >
                  {pendingRole === "reception" ? "Switching…" : "Switch to Reception to download"}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <dl className="specs">
        <div>
          <dt>Technician</dt>
          <dd>{order.technician_name ?? "Unassigned"}</dd>
        </div>
        <div>
          <dt>Opened</dt>
          <dd className="time">{formatDate(order.created_at)}</dd>
        </div>
        <div>
          <dt>Service started</dt>
          <dd className="time">{order.started_at ? formatDate(order.started_at) : "Not started"}</dd>
        </div>
        <div>
          <dt>Closed</dt>
          <dd className="time">{order.completed_at ? formatDate(order.completed_at) : "Not closed"}</dd>
        </div>
      </dl>

      <section className="service" aria-labelledby="service-title">
        <div className="service-head">
          <h3 id="service-title" ref={sectionTitle} tabIndex={-1}>{sectionHeading}</h3>
          <small>Updated {formatDate(order.updated_at)}</small>
        </div>
        {conflict ? (
          <div className="notice error" role="alert">
            {conflict.message.replace(" Reload the page to continue.", "")}{" "}
            Use Reload order to review the latest record. Your draft will stay on this page.
          </div>
        ) : <Notice error={topError ?? authError}>{notice}</Notice>}
        {conflict && (
          <div className="actions">
            <button type="button" className="btn" disabled={pending} onClick={reloadOrder}>
              Reload order
            </button>
          </div>
        )}

        {order.status === "open" &&
          (isTechnician ? (
            <form onSubmit={submitStart} noValidate>
              <fieldset className="start-form" disabled={pending}>
                <Field name="technician_name" label="Technician" message={technicianError}>
                  <input
                    id="technician_name"
                    name="technician_name"
                    type="text"
                    maxLength={100}
                    value={draft.technician_name}
                    placeholder="Technician name"
                    onChange={(event) => updateDraft({ technician_name: event.target.value })}
                    {...validationProps("technician_name", technicianError)}
                  />
                </Field>
                <button className="btn primary" type="submit" aria-busy={pendingAction === "start"}>
                  {pending ? "Starting…" : "Start service"}
                </button>
              </fieldset>
            </form>
          ) : (
            <div className="calm-row">
              <p className="calm">This order is open and waiting for a technician to start bench work.</p>
              {checkButton}
            </div>
          ))}

        {inProgress && !isTechnician && (
          <>
            <div className="calm-row">
              <p className="calm">In progress by <b>{order.technician_name ?? "the assigned technician"}</b>.</p>
              {checkButton}
            </div>
            <dl className="record">
              <RecordLine label="Work performed" changed={marked("work_performed")}>
                {order.work_performed || "No notes recorded yet."}
              </RecordLine>
              <RecordLine label="Test result" changed={marked("test_result")}>
                {order.test_result || "Not recorded yet."}
              </RecordLine>
              <RecordLine label="Verification test" changed={marked("print_test_done")}>
                {order.print_test_done ? "Completed" : "Pending"}
              </RecordLine>
            </dl>
          </>
        )}

        {editing && (
          <fieldset disabled={pending} className="work">
            <div className="work-fields">
              {progressFields.map(([name, label, placeholder]) => {
                const message = fieldError(topError, name);
                const saved = order[name];
                const hint = editor.kept && draft[name] !== saved
                  ? `Latest saved version: ${saved ? `“${saved.length > 160 ? saved.slice(0, 160) + "…" : saved}”` : "empty"}`
                  : null;
                const describedBy = [message && name + "-error", hint && name + "-hint"].filter(Boolean).join(" ") || undefined;
                return (
                  <Field key={name} name={name} label={label} message={message}>
                    <textarea
                      id={name}
                      name={name}
                      rows={3}
                      maxLength={2000}
                      value={draft[name]}
                      placeholder={placeholder}
                      onChange={(event) => updateDraft({ [name]: event.target.value })}
                      {...validationProps(name, message)}
                      aria-describedby={describedBy}
                    />
                    {hint && <small className="saved-hint" id={name + "-hint"}>{hint}</small>}
                  </Field>
                );
              })}
            </div>
            {photoSection}
            <div className="work-foot">
              <div className="verify">
                <label className="check" htmlFor="print_test_done">
                  <input
                    type="checkbox"
                    id="print_test_done"
                    checked={draft.print_test_done}
                    onChange={(event) => updateDraft({ print_test_done: event.target.checked })}
                    {...validationProps("print_test_done", checklistError)}
                  />
                  Verification test completed
                </label>
                {checklistError && (
                  <small className="field-error" id="print_test_done-error">
                    {checklistError}
                  </small>
                )}
                <p className="ready">{readiness(draft)}</p>
              </div>
              <div className="actions">
                <button ref={saveButton} type="button" className="btn" aria-busy={pendingAction === "save"} onClick={() => void change("save")}>
                  Save progress
                </button>
                <button
                  ref={completeButton}
                  type="button"
                  className={asking ? "btn" : "btn primary"}
                  aria-busy={pendingAction === "complete"}
                  onClick={() => void change("complete")}
                >
                  Complete order
                </button>
              </div>
            </div>
            {asking && photo && (
              <div className="ask" ref={askBlock} tabIndex={-1} role="alert">
                <p><b>{photo.name}</b> is chosen but not saved. Save it so the report includes it?</p>
                <div className="actions">
                  <button type="button" className="btn primary" onClick={() => void savePhotoAndComplete()}>
                    Save photo and complete
                  </button>
                  <button type="button" className="btn" onClick={() => void change("complete", { discardPhoto: true })}>
                    Complete without this photo
                  </button>
                </div>
              </div>
            )}
          </fieldset>
        )}

        {completed && (
          <dl className="record two">
            <RecordLine label="Work performed" changed={marked("work_performed")}>{order.work_performed}</RecordLine>
            <RecordLine label="Verification test result" changed={marked("test_result")}>{order.test_result}</RecordLine>
          </dl>
        )}
      </section>

      {!editing && photoSection}
    </section>
  );
}

export default function OrderDetail({ number, showReport }: { number: string; showReport: boolean }) {
  const { role, ready } = useSession();
  const [expiredRole, setExpiredRole] = useState<Role | null>(null);

  if (!ready) {
    return <p className="empty" role="status">Loading desk…</p>;
  }

  const sessionRole = role ?? expiredRole;
  if (!sessionRole) {
    return <DeskRolePlate />;
  }

  return (
    <OrderDetailContent
      key={sessionRole}
      number={number}
      role={role}
      sessionRole={sessionRole}
      showReport={showReport}
      onExpired={setExpiredRole}
      onResumed={() => setExpiredRole(null)}
    />
  );
}
