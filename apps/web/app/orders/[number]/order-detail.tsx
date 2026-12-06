"use client";

/* The API serves uploaded images directly through the same-origin proxy. */
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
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
import { Field, fieldError, Notice, StatusBadge, validationProps } from "../../order-ui";
import { useSession } from "../../session-context";

const DEFAULT_TECHNICIAN = "Rafael Nunes";
const emptyProgress: Progress = { work_performed: "", print_test_done: false, test_result: "" };

function progressOf(order: Order): Progress {
  return {
    work_performed: order.work_performed,
    print_test_done: order.print_test_done,
    test_result: order.test_result,
  };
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

function OrderDetailContent({ number, role }: { number: string; role: Role }) {
  const { pendingRole, authError, selectRole, handleUnauthorized } = useSession();
  const path = "/" + encodeURIComponent(number);
  const [order, setOrder] = useState<Order | null>(null);
  const [technicianName, setTechnicianName] = useState(DEFAULT_TECHNICIAN);
  const [draft, setDraft] = useState<Progress>(emptyProgress);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [reloadCount, setReloadCount] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [errorSource, setErrorSource] = useState<"order" | "photo" | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    request<Order>(path, { signal: controller.signal })
      .then((result) => {
        setOrder(result);
        setDraft(progressOf(result));
        setTechnicianName(result.technician_name ?? DEFAULT_TECHNICIAN);
        setError(null);
        setErrorSource(null);
      })
      .catch((caught: Error) => {
        if (controller.signal.aborted) return;
        if (caught instanceof ApiError && caught.status === 401) {
          handleUnauthorized();
          return;
        }
        setError(caught);
        setErrorSource("order");
      });
    return () => controller.abort();
  }, [handleUnauthorized, path, reloadCount]);

  async function change(action: "start" | "save" | "complete" | "photo") {
    if (!order || pending) return;
    setPending(true);
    setError(null);
    setErrorSource(null);
    setNotice("");
    const version = order.version;
    let route = path;
    let options: RequestInit;
    if (action === "start") {
      route += "/start";
      options = json("POST", { technician_name: technicianName, version });
    } else if (action === "photo") {
      const form = new FormData();
      form.set("version", String(version));
      if (photo) form.set("file", photo);
      route += "/photo";
      options = { method: "PUT", body: form };
    } else if (action === "complete") {
      route += "/complete";
      options = json("POST", { ...draft, version });
    } else {
      const saved = progressOf(order);
      const changes = Object.fromEntries(
        (Object.keys(draft) as (keyof Progress)[])
          .filter((field) => saved[field] !== draft[field])
          .map((field) => [field, draft[field]]),
      );
      options = json("PATCH", { ...changes, version });
    }
    try {
      const result = await request<Order>(route, options);
      setOrder(result);
      setTechnicianName(result.technician_name ?? DEFAULT_TECHNICIAN);
      if (action === "photo") {
        setPhoto(null);
        setPhotoRevision(result.version);
      } else {
        setDraft(progressOf(result));
      }
      setNotice(
        {
          start: "Service started.",
          save: "Progress saved.",
          complete: "Order completed.",
          photo: "Photo saved.",
        }[action],
      );
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        handleUnauthorized();
        return;
      }
      const nextError = caught as Error;
      setError(nextError);
      setErrorSource(action === "photo" ? "photo" : "order");
    } finally {
      setPending(false);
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
    setReloadCount((count) => count + 1);
  }

  async function switchToReception() {
    const switched = await selectRole("reception");
    if (switched) {
      setError(null);
      setErrorSource(null);
      setNotice("");
    }
  }

  if (!order) {
    return (
      <>
        <Link className="back" href="/">← Service orders</Link>
        {error ? (
          <div>
            <Notice error={error} />
            <button type="button" onClick={reloadOrder}>Try again</button>
          </div>
        ) : (
          <p className="empty" role="status">Loading order…</p>
        )}
      </>
    );
  }

  const isTechnician = role === "technician";
  const inProgress = order.status === "in_progress";
  const completed = order.status === "completed";
  const photoError = isPhotoSpecificError(error, errorSource) ? error : null;
  const topError = photoError ? null : error;
  const showReloadConflict =
    topError instanceof ApiError && topError.status === 409;
  const checklistError = fieldError(topError, "print_test_done");
  const technicianError = fieldError(topError, "technician_name");
  const fileFieldError = fieldError(error, "file");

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
          <h1>{order.equipment}</h1>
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
          <h2>{sectionHeading}</h2>
          <small>
            {completed
              ? "Closed " + formatDate(order.completed_at)
              : "Updated " + formatDate(order.updated_at)}
          </small>
        </div>
        <Notice error={topError ?? authError}>{notice}</Notice>
        {showReloadConflict && (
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
                    value={technicianName}
                    placeholder="Technician name"
                    onChange={(event) => setTechnicianName(event.target.value)}
                    {...validationProps("technician_name", technicianError)}
                  />
                </Field>
                <button className="primary" type="submit">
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
                          setDraft({ ...draft, [name]: event.target.value })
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
                        setDraft({ ...draft, print_test_done: event.target.checked })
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
                  <button type="button" onClick={() => void change("save")}>
                    Save progress
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void change("complete")}
                  >
                    Complete order
                  </button>
                </div>
              </div>
            </fieldset>
          ) : (
            <>
              <p className="calm-note">
                In progress by <strong>{order.technician_name ?? "assigned technician"}</strong>.
                Reload to check for new updates.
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
              <a className="button primary" href={"/api/orders" + path + "/report.pdf"}>
                Download report (PDF)
              </a>
            ) : (
              <div className="completed-restricted">
                <p className="calm-note">
                  Order completed. Final PDF report download is restricted to Reception.
                </p>
                <button
                  type="button"
                  disabled={pendingRole !== null}
                  onClick={() => void switchToReception()}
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
                    key={photoRevision}
                    id="photo"
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
                    {...validationProps("photo", fileFieldError)}
                  />
                </label>
                {photo && (
                  <>
                    <small>{photo.name}</small>
                    <button type="button" onClick={() => void change("photo")}>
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
              src={"/api/orders" + path + "/photo?v=" + (photoRevision || order.version)}
              alt={"Equipment photo for order " + order.number}
            />
          )}
        </section>
      )}
    </>
  );
}

export default function OrderDetail({ number }: { number: string }) {
  const { role, ready } = useSession();

  if (!ready) {
    return <p className="empty" role="status">Loading desk…</p>;
  }

  if (!role) {
    return <DeskRolePlate />;
  }

  return <OrderDetailContent number={number} role={role} />;
}
