# Service Order Rescue

> I rebuilt a browser-only repair tracker so reception and technicians could share order updates, attach service photos, and generate a PDF report.

> [!NOTE]
> **Work in progress.** The public demo is not online yet. *Ipe Repair Workshop*, its customers and every service record in this repository are fictional.

![Order #1042 moving from the bench to reception and into the PDF report](docs/demo.gif)

**Live demo:** coming soon · **Video (90 s):** coming soon · **Case study:** coming soon

## Order #1042, before and after

Every screen below follows the same order: a laser printer from Horizon Stationery that jams on the second page. The technician is on the left and reception is on the right, each in its own browser profile.

**1. Before.** The technician starts #1042 and saves a note in the original prototype. Reception reloads and the order is still *Open*, because each browser keeps its own copy.

![Before: the technician sees In progress while reception still sees Open](docs/images/before-1042.png)

**2. After.** The technician starts #1042 in the rescued app. Reception checks for updates and sees *In progress*, with the changed fields marked.

![After: reception sees the technician's update and the fields that changed](docs/images/after-1042.png)

**3. Final outcome.** The technician attaches a photo and completes the service. Reception downloads the PDF report of #1042, photo included.

![Final outcome: the completed order and its PDF report with the service photo](docs/images/report-1042.png)

## The problem

A small repair workshop tracked its orders in a single web page that saved everything to `localStorage`. The bench and the front counter used different computers, so a technician's progress never reached reception. Reception kept calling the bench to ask about orders, customers got conflicting answers, and there was no photo or report to hand over at pickup.

| | Before: browser-only prototype | After: rescued service desk |
|---|---|---|
| Where data lives | `localStorage` in each browser | One PostgreSQL database |
| Reception sees the bench's work | Never | On the next load or **Check for updates** |
| Two edits at the same time | The last browser wins silently | The second save gets HTTP 409 and a review of what changed |
| Who can do what | Anyone can do anything | Reception checks in orders and downloads reports; the technician starts, records and completes service |
| Service photo | None | JPEG or PNG up to 2 MiB, cleaned of EXIF and GPS data |
| Handover document | None | PDF report with the work, the verification test and the photo |

## What it does

- **Two desks, one record.** The entry page lets a visitor choose the **Reception** desk or the **Technician** bench with one click. Each desk keeps its own signed session, so two browser profiles act as two people.
- **Service files.** The desk shows orders as a drawer of numbered files with search, status filters and counts. Opening a file keeps the list in view. Unsaved bench notes survive switching between files.
- **Bench workflow.** The technician starts service, saves progress, attaches a photo and completes the order once the verification test is recorded. If a photo was chosen but not saved, the app asks before completing.
- **Change tracking.** Reception sees which fields changed since its last load. A conflicting edit returns the current record instead of overwriting it.
- **Reports.** Reception downloads a PDF report or reads the same report as accessible HTML.
- **The original bug, on purpose.** The `/before` route reproduces the browser-only prototype, so visitors can compare both versions in the same demo. The untouched original lives in `demo-before/`.

## Architecture

```mermaid
flowchart LR
    B["Reception and Technician<br/>browser profiles"] --> W["web · Next.js 16<br/>pages + same-origin /api proxy"]
    W -->|"private network"| A["api · FastAPI<br/>sessions, roles, rules, photos, PDF"]
    A --> D[("db · PostgreSQL 18")]
```

The browser only ever talks to one origin. Next.js forwards `/api/orders`, `/api/auth` and `/api/health` to FastAPI, which is the only component with database access. On the VPS, Cloudflare and Caddy sit in front of the web container.

Each technical decision maps to something the workshop can see:

- **PostgreSQL as the single source of truth:** reception and the bench always look at the same order.
- **`SELECT ... FOR UPDATE` plus a `version` column:** one person's edit never silently erases another's.
- **State rules as database constraints:** an order cannot be completed without the work performed, the test result and the verification check.
- **Roles enforced in the API:** each desk can only perform its own tasks, whatever the browser sends.

The full diagram, component list and request flow are in [docs/architecture.md](docs/architecture.md).

## Security and public demo safeguards

- **Sessions:** `HttpOnly`, `SameSite=Lax` cookies signed with HMAC-SHA256, valid for 12 hours, `Secure` behind HTTPS.
- **Authorization:** a role matrix enforced by FastAPI on every route. Requests without a session get 401, and requests from the wrong desk get 403.
- **Demo roles:** a visitor picks a desk without a password, and every visitor shares the same records. The roles show the permission model. They are not user accounts.
- **CSRF:** every `POST`, `PATCH` and `PUT` must come from an allowed `Origin`.
- **Uploads:** the real format is checked with Pillow, decompression bombs are rejected, and every photo is re-encoded to drop EXIF, GPS and trailing bytes. Photos are served with `X-Content-Type-Options: nosniff`.
- **Browser headers:** a Content Security Policy limits scripts, styles and requests to the app's own origin and forbids framing. Every response also sends `X-Content-Type-Options: nosniff` and a strict `Referrer-Policy`.
- **Abuse limits:** per-IP rate limits stored in PostgreSQL return 429 with `Retry-After`, including on the public health check. The demo accepts at most 50 orders and 20 photos.
- **Edge:** the per-IP limits trust the address that Cloudflare reports, so the VPS must reject web traffic that does not come through Cloudflare. See [docs/architecture.md](docs/architecture.md#public-demo-requirements-on-the-vps).
- **Daily reset:** the public demo restores its three fictional orders every night.
- **Secrets:** none in Git or in images. A gitleaks pre-commit hook blocks accidental commits.

## Tech stack

| Technology | Why |
|---|---|
| Next.js 16 and React 19 | App Router pages plus a server-side proxy, so the API needs no public port and no CORS |
| FastAPI on Python 3.12 | Typed request validation and a small, readable API surface |
| psycopg 3 with raw SQL | Row locks and constraints stay explicit, with no ORM in between |
| PostgreSQL 18 | Shared data, integrity rules, and the rate-limit counters without Redis |
| Pillow and ReportLab | Photo cleaning and the A4 PDF report |
| Docker Compose | The same three containers locally and on the VPS |
| GitHub Actions and GHCR | Lint, types, tests and build on every pull request; images and deploy on `main` |
| Playwright | Two-profile browser checks of the full order workflow |

## Running locally

You need Docker Desktop. Run the commands below in PowerShell at the project root.

1. Create a `.env` with local-only values. The keys are listed in `.env.example`.

   ```powershell
   @(
       'POSTGRES_USER=workshop'
       "POSTGRES_PASSWORD=$([guid]::NewGuid().ToString('N'))"
       'POSTGRES_DB=workshop'
       "SESSION_SECRET=$([guid]::NewGuid().ToString('N'))$([guid]::NewGuid().ToString('N'))"
   ) | Set-Content -LiteralPath .env -Encoding ascii
   ```

2. Start the stack and load the three fictional orders. The API runs its migrations at startup, and the seed command never overwrites existing edits.

   ```powershell
   docker compose up --build -d --wait
   docker compose exec -T api python -m app.manage seed
   ```

3. Open http://localhost:3000. Use a regular window for the Technician bench and a private window for the Reception desk, because two tabs of the same profile share one sign-in.

To restore the three original orders at any time, run:

```powershell
docker compose exec -T api python -m app.manage reset
```

### Walk through order #1042

1. **Before.** Open http://localhost:3000/before in both windows. In the Technician window, open **Order #1042**, click **Start service**, type a note and click **Save progress**. Reload the Reception window: the order is still **Open**.
2. **After.** Click **Open rescued app** in both windows, then **Enter as Technician** in one and **Enter as Reception** in the other. Open file **#1042** in both. As Technician, click **Start service**, type `Replaced the feed roller.` and click **Save progress**. As Reception, click **Check for updates**.
3. **Final outcome.** As Technician, enter a test result, check **Verification test completed**, choose a JPEG or PNG photo and click **Complete order**, then **Save photo and complete**. As Reception, click **Check for updates** and then **Download report (PDF)**.

The original prototype also runs on its own with Python 3.12: `python demo-before/serve.py`, then open http://localhost:3001/#order-1042.

## Tests

API checks, including the PostgreSQL integration suite in its own throwaway database:

```powershell
docker compose --profile test run --build --rm api-test
docker compose --profile test stop db-test
```

Lint, format and type checks:

```powershell
Push-Location apps/api; uv sync --locked; uv run --no-sync ruff check .; uv run --no-sync ruff format --check .; Pop-Location
Push-Location apps/web; npm ci; npm run lint; npm run typecheck; npm run build; Pop-Location
```

Browser checks use Playwright. Install it with `npm install --no-save playwright` and `npx playwright install chromium`, or point `PLAYWRIGHT_MODULE` at an existing installation. Set `DEMO_URL` when the app is not on http://localhost:3000.

- `node tests/browser.cjs` runs the two-profile workflow against the running stack: order creation, the 409 conflict review, the photo, completion and the PDF download.
- `node tests/browser.cjs --fixtures` checks the desk at 360 px with fixture responses. It needs the web app running, either the Compose stack or `npm run dev` in `apps/web`.
- `node demo-before/verify.cjs` shows the original bug in two independent contexts. Start `python demo-before/serve.py` first.

The CI workflow in `.github/workflows/ci.yml` runs the API and web checks on every pull request.

## License

[MIT](LICENSE)
