"use client";

/* The API serves uploaded images directly through the same-origin proxy. */
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import {
  ApiError,
  formatDate,
  json,
  request,
  type Order,
  type Progress,
  type Role,
} from "../../../lib/orders";
import { DeskRolePlate } from "../../desk-role-plate";
import { Field, fieldError, Notice, ReportDownload, ResumeDeskSession, StatusBadge, validationProps } from "../../order-ui";
import { useSession } from "../../session-context";

const DEFAULT_TECHNICIAN = "Rafael Nunes";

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
type Editor = { order: Order; draft: OrderDraft; photoVersion: number; latest?: Order };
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

function isPhotoSpecificError(error: Error | null, source: "order" | "photo" | null) {
  if (!error || source !== "photo") return false;
  if (!(error instanceof ApiError)) return false;
  if (error.status === 413 || error.status === 415 || Boolean(error.fields.file)) {
    return true;
  }
  return error.status === 409 && error.message.toLowerCase().includes("photo limit");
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
    <>
      <Link className="back" href="/">← Service orders</Link>
      <section className="access-plate recovery-plate" aria-labelledby="order-change-title">
        <StatusBadge status={latest.status} />
        <h1 id="order-change-title" ref={heading} tabIndex={-1}>
          Review changes to order #{latest.number}
        </h1>
        <p className="access-copy">
          {canKeepEditing
            ? "Compare your draft with the latest record. Keep your edits to review and save them. Fields you left untouched use the latest values."
            : "The order moved to a different stage. Copy any draft text you want to keep before opening the latest record."}
        </p>
        {fields.length > 0 && (
          <div className="review-fields">
            {fields.map(([field, label]) => (
              <section className="review-field" key={field}>
                <h2>{label}</h2>
                <dl className="report">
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
            <button className="primary" type="button" onClick={() => onResolve(true)}>
              Keep my changes
            </button>
          )}
          <button type="button" onClick={() => onResolve(false)}>
            Use latest and discard draft
          </button>
        </div>
      </section>
    </>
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
  const orderHref = "/orders" + path;
  const fields = [
    ["Customer", order.customer_name],
    ["Equipment", order.equipment],
    ["Customer report", order.reported_issue],
    ["Work performed", order.work_performed],
    ["Verification test result", order.test_result],
    ["Technician", order.technician_name ?? "Unassigned"],
    ["Opened", formatDate(order.created_at)],
    ["Closed", formatDate(order.completed_at)],
  ];

  useEffect(() => {
    focusDeskHeading(title.current);
    if (title.current !== document.activeElement) title.current?.focus();
  }, [focusDeskHeading]);

  return (
    <>
      <Link className="back" href={orderHref}>← Order #{order.number}</Link>
      <article className="access-plate recovery-plate" aria-labelledby="accessible-report-title">
        <h1 id="accessible-report-title" ref={title} tabIndex={-1}>Service report #{order.number}</h1>
        <StatusBadge status={order.status} />
        <dl className="report report-record">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {order.has_photo && (
          <section aria-labelledby="report-photo-title">
            <h2 id="report-photo-title">Order photo</h2>
            <figure>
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
        <ReportDownload
          href={"/api/orders" + path + "/report.pdf"}
          number={order.number}
          onSessionExpired={onSessionExpired}
        />
      </article>
    </>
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
  const path = "/" + encodeURIComponent(number);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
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
  const focusAfterAction = useRef<RefObject<HTMLElement | null> | null>(null);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const sectionTitle = useRef<HTMLHeadingElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const restoreReloadFocus = useRef(false);
  const missingHeading = useCallback((element: HTMLHeadingElement | null) => {
    if (!element) return;
    focusDeskHeading(element);
    if (document.activeElement === document.body) element.focus();
  }, [focusDeskHeading]);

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
        setEditor((current) => {
          if (!current) return editorFor(result);
          if (current.order.version === result.version) {
            const draft = role === "reception" ? draftOf(result) : current.draft;
            return { order: result, draft, photoVersion: current.photoVersion };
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
  }, [expireSession, path, reloadCount, role]);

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

  async function change(action: OrderAction, discardPhoto = false) {
    if (!editor || editor.latest || loading || mutation.current) return;
    if (action === "photo" && !photo) return;
    if (action === "complete" && photo && !discardPhoto) return;
    const { order, draft } = editor;
    const restoreSaveFocus = action === "save" && document.activeElement === saveButton.current;
    const controller = new AbortController();
    mutation.current = controller;
    setPendingAction(action);
    setError(null);
    setErrorSource(null);
    setNotice("");
    const version = order.version;
    let route = path;
    let options: RequestInit;
    if (action === "start") {
      route += "/start";
      options = json("POST", { technician_name: draft.technician_name, version });
    } else if (action === "photo") {
      const form = new FormData();
      form.set("version", String(version));
      if (photo) form.set("file", photo);
      route += "/photo";
      options = { method: "PUT", body: form };
    } else if (action === "complete") {
      route += "/complete";
      options = json("POST", { ...progressOf(draft), version });
    } else {
      const changes = changesSince(progressOf(order), progressOf(draft));
      options = json("PATCH", { ...changes, version });
    }
    try {
      const result = await request<Order>(route, { ...options, signal: controller.signal });
      if (controller.signal.aborted) return;
      setEditor({
        order: result,
        draft: action === "photo" ? draft : draftOf(result),
        photoVersion: action === "photo" ? result.version : editor.photoVersion,
      });
      if (action === "photo") focusAfterAction.current = completeButton;
      if (action === "start" || action === "complete") focusAfterAction.current = sectionTitle;
      if (restoreSaveFocus) focusAfterAction.current = saveButton;
      if (action === "photo" || action === "complete") setPhoto(null);
      setNotice(
        {
          start: "Service started.",
          save: "Progress saved.",
          complete: "Order completed.",
          photo: "Photo saved.",
        }[action],
      );
    } catch (caught) {
      if (controller.signal.aborted) return;
      if (caught instanceof ApiError && caught.status === 401) {
        expireSession();
        return;
      }
      const nextError = caught as Error;
      setError(nextError);
      setErrorSource(action === "photo" ? "photo" : "order");
    } finally {
      mutation.current = null;
      setPendingAction(null);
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

  function updateDraft(changes: Partial<OrderDraft>) {
    setEditor((current) => current && { ...current, draft: { ...current.draft, ...changes } });
  }

  function resolveOrderChange(keepDraft: boolean) {
    if (!editor?.latest) return;
    const latest = editor.latest;
    const draft = draftOf(latest);
    const localChanges = keepDraft ? changesSince(draftOf(editor.order), editor.draft) : {};
    setEditor({ ...editorFor(latest), draft: { ...draft, ...localChanges } });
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
      <section className="access-plate recovery-plate" aria-labelledby="missing-order-title">
        <h1 id="missing-order-title" ref={missingHeading} tabIndex={-1}>Order #{number} not found</h1>
        <p className="access-copy">Check the service orders list for the record you want to open.</p>
        <Link className="button primary" href="/">Back to service orders</Link>
      </section>
    );
  }

  if (loading || loadError || !editor) {
    return (
      <>
        <Link className="back" href="/">← Service orders</Link>
        {loadError ? (
          <div>
            <h1 ref={focusDeskHeading} tabIndex={-1}>Order #{number}</h1>
            <Notice error={loadError} />
            <button ref={retryButton} type="button" onClick={() => {
              restoreReloadFocus.current = true;
              reloadOrder();
            }}>Try again</button>
          </div>
        ) : (
          <p className="empty" role="status">Loading order…</p>
        )}
      </>
    );
  }

  if (editor.latest) {
    return <OrderChangeReview editor={editor} latest={editor.latest} photo={photo} onResolve={resolveOrderChange} />;
  }

  const { order, draft, photoVersion } = editor;
  const isTechnician = role === "technician";
  const inProgress = order.status === "in_progress";
  const completed = order.status === "completed";
  const photoError = isPhotoSpecificError(error, errorSource) ? error : null;
  const topError = photoError ? null : error;
  const conflict = topError instanceof ApiError && topError.status === 409 ? topError : null;
  const checklistError = fieldError(topError, "print_test_done");
  const technicianError = fieldError(topError, "technician_name");
  const fileFieldError = fieldError(error, "file");
  const photoDescription = [photo && "selected-photo", fileFieldError && "photo-error"]
    .filter(Boolean).join(" ") || undefined;

  if (showReport && role === "reception" && completed) {
    return <AccessibleReport order={order} path={path} photoVersion={photoVersion} onSessionExpired={expireSession} />;
  }

  const sectionHeading = completed
    ? "Service report"
    : inProgress
      ? "Service record"
      : isTechnician
        ? "Start service"
        : "Waiting for service";

  return (
    <>
      <Link className="back" href="/">← Service orders</Link>
      <div className="plate">
        <div className="summary">
          <div className="order-line">
            <b className="id">Order #{order.number}</b>
            <StatusBadge status={order.status} />
          </div>
          <h1 ref={focusDeskHeading} tabIndex={-1}>{order.equipment}</h1>
          <dl className="customer-note">
            <dt>Customer report</dt>
            <dd className="complaint">{order.reported_issue}</dd>
          </dl>
        </div>
        <figure className="diagram">
          <img
            src="/hardware-workbench.png"
            alt="Line drawing of a laptop, monitor and Wi-Fi router on a repair bench"
          />
          <figcaption>Workshop illustration</figcaption>
        </figure>
      </div>
      <dl className="specs">
        <div>
          <dt>Customer</dt>
          <dd>{order.customer_name}</dd>
        </div>
        <div>
          <dt>Technician</dt>
          <dd>{order.technician_name ?? "Unassigned"}</dd>
        </div>
        <div>
          <dt>Opened</dt>
          <dd>{formatDate(order.created_at)}</dd>
        </div>
        <div>
          <dt>Service started</dt>
          <dd>{formatDate(order.started_at)}</dd>
        </div>
      </dl>
      <section className="form-section">
        <div className="section-title">
          <h2 ref={sectionTitle} tabIndex={-1}>{sectionHeading}</h2>
          <small>
            {completed
              ? "Closed " + formatDate(order.completed_at)
              : "Updated " + formatDate(order.updated_at)}
          </small>
        </div>
        {conflict ? (
          <div className="notice error" role="alert">
            {conflict.message.replace(" Reload the page to continue.", "")}{" "}
            Use Reload order to review the latest record. Your draft will stay on this page.
          </div>
        ) : <Notice error={topError ?? authError}>{notice}</Notice>}
        {conflict && (
          <button
            type="button"
            className="reload-btn"
            disabled={pending}
            onClick={reloadOrder}
          >
            Reload order
          </button>
        )}

        {order.status === "open" &&
          (isTechnician ? (
            <form onSubmit={submitStart} noValidate>
              <fieldset className="start-fields" disabled={pending}>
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
                <button className="primary" type="submit" aria-busy={pendingAction === "start"}>
                  {pending ? "Starting…" : "Start service"}
                </button>
              </fieldset>
            </form>
          ) : (
            <p className="calm-note">
              This order is open and waiting for a technician to start bench work.
            </p>
          ))}

        {inProgress &&
          (isTechnician ? (
            <fieldset disabled={pending}>
              <div className="fields">
                {progressFields.map(([name, label, placeholder]) => {
                  const message = fieldError(topError, name);
                  return (
                    <Field key={name} name={name} label={label} message={message}>
                      <textarea
                        id={name}
                        name={name}
                        rows={2}
                        maxLength={2000}
                        value={draft[name]}
                        placeholder={placeholder}
                        onChange={(event) =>
                          updateDraft({ [name]: event.target.value })
                        }
                        {...validationProps(name, message)}
                      />
                    </Field>
                  );
                })}
              </div>
              <div className="work-footer">
                <div>
                  <label className="check" htmlFor="print_test_done">
                    <input
                      type="checkbox"
                      id="print_test_done"
                      checked={draft.print_test_done}
                      onChange={(event) =>
                        updateDraft({ print_test_done: event.target.checked })
                      }
                      {...validationProps("print_test_done", checklistError)}
                    />{" "}
                    Verification test completed
                  </label>
                  {checklistError && (
                    <small className="field-error" id="print_test_done-error">
                      {checklistError}
                    </small>
                  )}
                </div>
                <div className="actions">
                  <button ref={saveButton} type="button" aria-busy={pendingAction === "save"} onClick={() => void change("save")}>
                    Save progress
                  </button>
                  {photo ? (
                    <button className="primary" type="button" aria-busy={pendingAction === "photo"} onClick={() => void change("photo")}>
                      Attach photo before closing
                    </button>
                  ) : (
                    <button ref={completeButton} className="primary" type="button" aria-busy={pendingAction === "complete"} onClick={() => void change("complete")}>
                      Complete order
                    </button>
                  )}
                </div>
              </div>
              {photo && (
                <div className="pending-photo">
                  <p role="status"><b>{photo.name}</b> is selected. Save it to include it in the report.</p>
                  <button type="button" aria-busy={pendingAction === "complete"} onClick={() => void change("complete", true)}>
                    Complete without saving this photo
                  </button>
                </div>
              )}
            </fieldset>
          ) : (
            <>
              <p className="calm-note">
                In progress by <strong>{order.technician_name ?? "assigned technician"}</strong>.{" "}
                <button ref={reloadButton} type="button" className="inline-action" onClick={() => {
                  restoreReloadFocus.current = true;
                  reloadOrder();
                }}>Reload</button>{" "}
                to check for new updates.
              </p>
              <dl className="report">
                <div>
                  <dt>Work performed</dt>
                  <dd>{order.work_performed || "No notes recorded yet."}</dd>
                </div>
                <div>
                  <dt>Test result</dt>
                  <dd>{order.test_result || "Pending verification test."}</dd>
                </div>
                <div>
                  <dt>Verification test</dt>
                  <dd>
                    {order.print_test_done
                      ? "Verification test completed"
                      : "Verification test pending"}
                  </dd>
                </div>
              </dl>
            </>
          ))}

        {completed && (
          <>
            <dl className="report">
              <div>
                <dt>Work performed</dt>
                <dd>{order.work_performed}</dd>
              </div>
              <div>
                <dt>Verification test result</dt>
                <dd>{order.test_result}</dd>
              </div>
            </dl>
            {role === "reception" ? (
              <div className="actions">
                <ReportDownload
                  href={"/api/orders" + path + "/report.pdf"}
                  number={order.number}
                  onSessionExpired={expireSession}
                />
                <Link className="button" href={"/orders" + path + "?report=html"}>
                  Read accessible report (HTML)
                </Link>
              </div>
            ) : (
              <div className="completed-restricted">
                <p className="calm-note">
                  Order completed. Final PDF report download is restricted to Reception.
                </p>
                <button
                  type="button"
                  disabled={pendingRole !== null}
                  aria-busy={pendingRole === "reception"}
                  onClick={() => void selectRole("reception")}
                >
                  {pendingRole === "reception" ? "Switching…" : "Switch to Reception to download"}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {((inProgress && isTechnician) || order.has_photo) && (
        <section
          className="photo-section"
          aria-labelledby="photo-heading"
          data-has-photo={order.has_photo ? "true" : "false"}
        >
          <div className="attachment">
            <h3 id="photo-heading">Order photo</h3>
            {!order.has_photo && <small className="photo-empty">No photo attached</small>}
            {inProgress && isTechnician && (
              <fieldset className="upload" disabled={pending}>
                <label className="file">
                  {order.has_photo ? "Replace photo" : "Choose photo"}
                  <input
                    id="photo"
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={(event) => {
                      setPhoto(event.currentTarget.files?.[0] ?? null);
                      event.currentTarget.value = "";
                    }}
                    {...validationProps("photo", fileFieldError)}
                    aria-describedby={photoDescription}
                  />
                </label>
                {photo && (
                  <>
                    <small id="selected-photo">{photo.name} selected.</small>
                    <button type="button" aria-busy={pendingAction === "photo"} onClick={() => void change("photo")}>
                      Save photo
                    </button>
                  </>
                )}
              </fieldset>
            )}
          </div>
          {fileFieldError && (
            <small className="field-error" id="photo-error">
              {fileFieldError}
            </small>
          )}
          {photoError instanceof ApiError && !fileFieldError && (
            <div className="notice error" role="alert">
              {photoError.status === 409
                ? `${photoError.message} Existing order photos can still be replaced.`
                : photoError.message}
            </div>
          )}
          {order.has_photo && (
            <img
              className="preview-image"
              src={"/api/orders" + path + "/photo?v=" + photoVersion}
              alt={"Equipment photo for order " + order.number}
            />
          )}
        </section>
      )}
    </>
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
