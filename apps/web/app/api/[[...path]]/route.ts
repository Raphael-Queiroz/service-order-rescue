export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function proxy(request: Request, context: RouteContext<"/api/[[...path]]">) {
  const { path = [] } = await context.params;
  if (path[0] !== "orders" && !(path.length === 1 && path[0] === "health")) {
    return Response.json({ message: "Address not found." }, { status: 404 });
  }
  const upstream = new URL(
    path[0] === "health" ? "/health" : "/api/" + path.map(encodeURIComponent).join("/"),
    process.env.API_URL ?? "http://127.0.0.1:8000",
  );
  upstream.search = new URL(request.url).search;
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const init: RequestInit & { duplex?: "half" } = {
    method: request.method,
    headers,
    cache: "no-store",
    signal: request.signal,
    redirect: "manual",
  };
  if (request.body) {
    init.body = request.body;
    init.duplex = "half";
  }
  try {
    const response = await fetch(upstream, init);
    const outgoing = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "content-disposition"]) {
      const value = response.headers.get(name);
      if (value) outgoing.set(name, value);
    }
    return new Response(response.body, { status: response.status, headers: outgoing });
  } catch {
    return Response.json(
      { message: "The service is unavailable. Try again." },
      { status: 503 },
    );
  }
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as PUT };
