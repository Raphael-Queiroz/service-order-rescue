"use client";

/* The API serves uploaded images directly through the same-origin proxy. */
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, formatDate, json, request, type Order, type Progress } from "../../../lib/orders";
import { Field, fieldError, Notice, StatusBadge, validationProps } from "../../order-ui";

const emptyProgress: Progress = { work_performed: "", print_test_done: false, test_result: "" };

function progressOf(order: Order): Progress {
  return {
    work_performed: order.work_performed,
    print_test_done: order.print_test_done,
    test_result: order.test_result,
  };
}

const progressFields = [
  ["work_performed", "Work performed", "Describe the work performed"],
  ["test_result", "Test result", "Describe the print test result"],
] as const;

export default function OrderDetail({ number }: { number: string }) {
  const path = "/" + encodeURIComponent(number);
  const [order, setOrder] = useState<Order | null>(null);
  const [draft, setDraft] = useState<Progress>(emptyProgress);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    request<Order>(path, { signal: controller.signal })
      .then((result) => {
        setOrder(result);
        setDraft(progressOf(result));
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error);
      });
    return () => controller.abort();
  }, [path]);

  async function change(action: "start" | "save" | "complete" | "photo") {
    if (!order || pending) return;
    setPending(true);
    setError(null);
    setNotice("");
    const version = order.version;
    let route = path;
    let options: RequestInit;
    if (action === "start") {
      route += "/start";
      options = json("POST", { technician_name: "Rafael Nunes", version });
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
      if (action === "photo") {
        setPhoto(null);
        setPhotoRevision(result.version);
      } else {
        setDraft(progressOf(result));
      }
      setNotice({
        start: "Service started.",
        save: "Progress saved.",
        complete: "Order completed.",
        photo: "Photo saved.",
      }[action]);
    } catch (error) {
      setError(error as Error);
    } finally {
      setPending(false);
    }
  }

  if (!order) {
    return (
      <>
        <Link className="back" href="/">← Service orders</Link>
        {error ? <Notice error={error} /> : <p role="status">Loading order…</p>}
      </>
    );
  }

  const editing = order.status === "in_progress";
  const completed = order.status === "completed";
  const checklistError = fieldError(error, "print_test_done");

  return (
    <>
      <Link className="back" href="/">← Service orders</Link>
      <div className="plate">
        <div className="summary">
          <div className="order-line"><b className="id">Order #{order.number}</b> <StatusBadge status={order.status} /></div>
          <h1>{order.equipment}</h1>
          <dl className="customer-note"><dt>Customer report</dt><dd className="complaint">{order.reported_issue}</dd></dl>
        </div>
        <figure className="diagram">
          <img src="/hardware-workbench.png" alt="Line drawing of a laptop, monitor and Wi-Fi router on a repair bench" />
          <figcaption>Workshop illustration</figcaption>
        </figure>
      </div>
      <dl className="specs">
        <div><dt>Customer</dt><dd>{order.customer_name}</dd></div>
        <div><dt>Technician</dt><dd>{order.technician_name ?? "Unassigned"}</dd></div>
        <div><dt>Opened</dt><dd>{formatDate(order.created_at)}</dd></div>
        <div><dt>Service started</dt><dd>{formatDate(order.started_at)}</dd></div>
      </dl>
      <section className="form-section">
        <div className="section-title">
          <h2>{completed ? "Service report" : editing ? "Service record" : "Start service"}</h2>
          <small>{completed ? "Closed " + formatDate(order.completed_at) : "Updated " + formatDate(order.updated_at)}</small>
        </div>
        <Notice error={error}>{notice}</Notice>
        {error instanceof ApiError && error.status === 409 && (
          <button onClick={() => window.location.reload()}>Reload order</button>
        )}
        {order.status === "open" && (
          <div className="start">
            <p>Technician <strong>Rafael Nunes</strong></p>
            <button className="primary" disabled={pending} onClick={() => change("start")}>Start service</button>
          </div>
        )}
        {completed && <>
          <dl className="report">
            <div><dt>Work performed</dt><dd>{order.work_performed}</dd></div>
            <div><dt>Print test result</dt><dd>{order.test_result}</dd></div>
          </dl>
          <a className="button primary" href={"/api/orders" + path + "/report.pdf"}>Download report</a>
        </>}
        {editing && (
          <fieldset disabled={pending}>
            <div className="fields">
              {progressFields.map(([name, label, placeholder]) => {
                const message = fieldError(error, name);
                return (
                  <Field key={name} name={name} label={label} message={message}>
                    <textarea id={name} name={name} rows={2} maxLength={2000} value={draft[name]}
                      placeholder={placeholder} onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}
                      {...validationProps(name, message)} />
                  </Field>
                );
              })}
            </div>
            <div className="work-footer">
              <div>
                <label className="check" htmlFor="print_test_done">
                  <input type="checkbox" id="print_test_done" checked={draft.print_test_done}
                    onChange={(event) => setDraft({ ...draft, print_test_done: event.target.checked })}
                    {...validationProps("print_test_done", checklistError)} /> Print test completed
                </label>
                {checklistError && <small className="field-error" id="print_test_done-error">{checklistError}</small>}
              </div>
              <div className="actions">
                <button onClick={() => change("save")}>Save progress</button>
                <button className="primary" onClick={() => change("complete")}>Complete order</button>
              </div>
            </div>
          </fieldset>
        )}
      </section>
      {(editing || order.has_photo || completed) && <section className="photo-section" aria-labelledby="photo-heading">
        <div className="attachment">
          <h3 id="photo-heading">Order photo</h3>
          {!order.has_photo && <small>No photo attached</small>}
          {editing && <fieldset className="upload" disabled={pending}>
            <label className="file">{order.has_photo ? "Replace photo" : "Choose photo"}
              <input key={photoRevision} id="photo" type="file" accept="image/jpeg,image/png"
                onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
                {...validationProps("photo", fieldError(error, "file"))} />
            </label>
            {photo && <><small>{photo.name}</small><button onClick={() => change("photo")}>Save photo</button></>}
          </fieldset>}
        </div>
        {fieldError(error, "file") && <small className="field-error" id="photo-error">{fieldError(error, "file")}</small>}
        {order.has_photo && <img className="preview-image" src={"/api/orders" + path + "/photo?v=" + (photoRevision || order.version)}
          alt={"Equipment photo for order " + order.number} />}
      </section>}
    </>
  );
}
