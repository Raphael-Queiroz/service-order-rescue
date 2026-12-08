# Architecture

Ipe Repair Workshop is a small three-tier app. Every request from the browser goes to one origin. Next.js serves the pages and forwards `/api/*` to FastAPI on the private Compose network. FastAPI is the only component that talks to PostgreSQL.

```mermaid
flowchart LR
    subgraph Browsers["Two browser profiles"]
        R["Reception desk"]
        T["Technician bench"]
    end

    subgraph Edge["Public demo only"]
        CF["Cloudflare<br/>Full (Strict) TLS"]
        CD["Caddy on the VPS<br/>repairworkshop.viewboxlabs.com"]
    end

    subgraph Compose["Docker Compose network"]
        W["web · Next.js 16<br/>pages + same-origin /api proxy"]
        A["api · FastAPI<br/>sessions, RBAC, rules, photos, PDF"]
        D[("db · PostgreSQL 18<br/>service_orders · rate_limits")]
    end

    R --> CF
    T --> CF
    CF --> CD
    CD -->|"127.0.0.1:3003"| W
    W -->|"API_URL=http://api:8000"| A
    A --> D
```

Locally, the browsers reach `web` directly on `127.0.0.1:3000`. Cloudflare and Caddy exist only on the VPS.

## Components

| Component | Responsibility |
|---|---|
| `apps/web` | Next.js App Router. The entry page lets a visitor choose a desk. The desk shows the order list as a drawer of files. The `/before` route reproduces the original browser-only prototype. `app/api/[[...path]]/route.ts` forwards only `orders`, `auth` and `health` to the API, with a 10-second timeout and `Cache-Control: no-store`. |
| `apps/api` | FastAPI with psycopg and raw SQL. It signs session cookies, enforces role permissions, validates every state change, cleans uploaded photos and renders the PDF report with ReportLab. Migrations run at startup. |
| `db` | PostgreSQL 18. `service_orders` holds the orders, including the photo bytes. `rate_limits` holds per-IP request counters. |
| `demo-before/` | The original static prototype, kept for comparison. It stores data in `localStorage` only. |

## Decisions and their consequences

| Decision | Consequence for the workshop |
|---|---|
| One PostgreSQL database behind the API | Reception and the bench read the same order. The bug in the original prototype, where each browser kept its own copy, cannot happen. |
| Row lock (`SELECT ... FOR UPDATE`) plus a `version` column on every edit | Two people editing the same order cannot overwrite each other. The second save gets HTTP 409 and the app shows what changed. |
| State rules as database `CHECK` constraints | An order cannot be completed without the work performed, the test result and the verification check, even if the API had a bug. |
| Roles enforced in the API, not only in the UI | Reception cannot edit bench work and the technician cannot download the final report, whatever request the browser sends. |
| Same-origin proxy in Next.js | The session cookie stays `HttpOnly` and `SameSite=Lax`, the API has no public port, and the browser never needs CORS. |
| Photos re-encoded with Pillow before storage | EXIF and GPS metadata are removed and anything appended to the file is discarded. Only JPEG and PNG up to 2 MiB are accepted. |
| Photo bytes stored in PostgreSQL | One volume and one nightly backup cover both the orders and their photos. The demo caps photos at 20, so the database stays under about 40 MB. |
| Rate limits stored in PostgreSQL | The public demo is protected from scripted abuse without adding Redis. |
| Content Security Policy set by Next.js | Pages load scripts, styles and data only from the app's own origin and cannot be framed by another site. Next.js inlines its bootstrap scripts, so the policy allows inline scripts instead of using nonces. |

## Request flow for order #1042

1. The technician clicks **Start service**. The browser sends `POST /api/orders/1042/start` with the order's `version`.
2. Next.js forwards the request, its cookie and its `Origin` header to FastAPI.
3. FastAPI checks the signed session, the role, the origin and the rate limit. It locks the row, compares the version and updates the status in one transaction.
4. Reception clicks **Check for updates**, or reloads. The next `GET /api/orders/1042` returns the new status, and the desk marks the fields that changed since the last load.
5. After completion, Reception requests `GET /api/orders/1042/report.pdf`. FastAPI builds the PDF from the saved record and the cleaned photo.

## Public demo requirements on the VPS

The repository cannot enforce these. Check each one when the demo is published.

1. **Secrets generated on the server.** `POSTGRES_PASSWORD` and `SESSION_SECRET` in the server's `.env` are random values created there. Never reuse a value from a local `.env` or from an example.
2. **Web traffic only through Cloudflare.** With `TRUST_PROXY=true`, the API reads the visitor's address from `CF-Connecting-IP`. Cloudflare overwrites that header, but a client that reaches Caddy directly can send any value and get a fresh rate-limit bucket on every request. Reject direct traffic in Caddy, with the ranges published at https://www.cloudflare.com/ips/:

   ```caddy
   repairworkshop.viewboxlabs.com {
       @direct not remote_ip <Cloudflare IPv4 and IPv6 ranges>
       abort @direct
       encode gzip zstd
       reverse_proxy 127.0.0.1:3003
   }
   ```

   A firewall rule that limits ports 80 and 443 to those ranges, or Cloudflare Authenticated Origin Pulls, gives the same protection.
3. **Nightly reset.** A scheduled job on the server runs `docker compose exec -T api python -m app.manage reset`. It restores the three fictional orders and clears old rate-limit rows. The README promises visitors this reset.
