export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function proxy(request: Request, context: RouteContext<"/api/[[...path]]">) {
  const { path = [] } = await context.params;
  const allowed = path[0] === "orders" || path[0] === "auth" || (path.length === 1 && path[0] === "health");
  if (!allowed || path.some((part) => part === "." || part === ".." || /[/\\]/.test(part))) {
    return Response.json({ message: "Address not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const upstream = new URL(
    path[0] === "health" ? "/health" : "/api/" + path.map(encodeURIComponent).join("/"),
    process.env.API_URL ?? "http://127.0.0.1:8000",
  );
  upstream.search = new URL(request.url).search;
  const headers = new Headers();
  for (const name of [
    "content-type", "cookie", "origin", "referer", "x-forwarded-for",
    "x-forwarded-host", "x-forwarded-proto", "cf-connecting-ip",
  ]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const init: RequestInit & { duplex?: "half" } = {
    method: request.method,
    headers,
    cache: "no-store",
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
    redirect: "manual",
  };
  if (request.body) {
    init.body = request.body;
    init.duplex = "half";
  }
  try {
    const response = await fetch(upstream, init);
    const outgoing = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "content-disposition", "x-content-type-options", "retry-after", "x-total-count"]) {
      const value = response.headers.get(name);
      if (value) outgoing.set(name, value);
    }
    for (const cookie of response.headers.getSetCookie()) outgoing.append("set-cookie", cookie);
    return new Response(response.body, { status: response.status, headers: outgoing });
  } catch {
    return Response.json(
      { message: "The service is unavailable. Try again." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as PUT };
