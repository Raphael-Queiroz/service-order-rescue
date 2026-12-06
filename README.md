# Ipe Repair Workshop service orders

Ipe Repair Workshop, Horizon Stationery, Rafael Nunes, and the paper jam are fictional. This local portfolio demo follows a laser printer from reception to the technician's print test and back to reception for a PDF. The three screens are the order list, new order form, and order detail. The service desk and report use English. The browser-only demo stores each profile’s updates separately. Customer-entered text is displayed as recorded.

## Run the corrected demo

Start Docker Desktop and wait for the engine to become available. Run the commands below in PowerShell at the project root. This local copy includes an ignored `.env` with demo credentials. To configure a fresh copy, use these local-only values:

```powershell
@(
    'POSTGRES_USER=workshop'
    "POSTGRES_PASSWORD=$([guid]::NewGuid().ToString('N'))"
    'POSTGRES_DB=workshop'
    "SESSION_SECRET=$([guid]::NewGuid().ToString('N'))$([guid]::NewGuid().ToString('N'))"
    'WEB_BIND_IP=127.0.0.1'
) | Set-Content -LiteralPath .env -Encoding ascii
```

```powershell
docker compose up --build -d --wait
docker compose exec -T api python -m app.manage seed
```

Open [the order list](http://localhost:3000) or [order #1042](http://localhost:3000/orders/1042). The API applies migrations at startup. The separate seed command can run repeatedly and preserves edits to order #1042. [API and database health](http://localhost:3000/api/health) is served through the same origin.

For a phone on a trusted local network, set `WEB_BIND_IP=0.0.0.0` and include the phone-facing web origin in `ALLOWED_ORIGINS` in `.env`, then rerun `docker compose up -d --wait`. Open `http://<computer-LAN-IP>:3000` on the phone. The firewall must allow the incoming connection.

For a clean rehearsal after completing order #1042, run `docker compose stop` and use a new Compose project name for both commands, such as `docker compose -p service-order-rehearsal up --build -d --wait` and `docker compose -p service-order-rehearsal exec -T api python -m app.manage seed`. The original volume remains available.

## Record a 60-second walkthrough

Use independent browser profiles, for example Chrome and Edge, with one window for Technician and one for Reception.

1. **0–15 s.** Run `python demo-before/serve.py` from the project root with Python 3.12. Open [the initial order #1042](http://localhost:3001/#order-1042) in both profiles. In Technician, click **Start service**, enter **Replaced the feed roller**, and click **Save progress**. Refresh both windows. Technician keeps the service text and sees **In progress**. Reception still sees **Open**. Use fresh profiles or clear their site data for port 3001 to repeat this segment.
2. **15–45 s.** Open [order 1042](http://localhost:3000/orders/1042) in both profiles. In Technician, select **Start service**, enter **Replaced the feed roller** and select **Save progress**. Try **Complete order** before entering the test. Check **Print test completed**, enter **Five pages printed without a jam** and complete the order.
3. **45–60 s.** In Reception, refresh and select **Download report**. Open service-order-1042.pdf and show the customer's original complaint alongside the service and test result.

Use **New order** to register another customer. During service, select **Choose photo**, choose a JPEG or PNG up to 2 MiB and select **Save photo**. The workbench drawing is shared across orders. The uploaded photo belongs to the individual order.

## Check restart persistence

Complete order #1042 with a photo. Run `docker compose restart`, wait for the containers to come back, and reload the order. Verify the photo and download the PDF again. Use the saved version to verify that an edit returns HTTP 409 after completion:

```powershell
$url = 'http://localhost:3000/api/orders/1042'
$order = Invoke-RestMethod -Uri $url
$body = @{ version = $order.version; work_performed = 'Attempted edit after completion' } | ConvertTo-Json
Invoke-RestMethod -Uri $url -Method Patch -ContentType 'application/json; charset=utf-8' -Body $body
```

## Architecture

`demo-before/` is the browser-only snapshot. The corrected Next.js app uses a same-origin server proxy configured with `API_URL`. FastAPI enforces order transitions, validates photographs, and generates the PDF from the saved record.

Postgres assigns new order numbers starting at 1043. A row lock covers version and state checks and the subsequent update. The response is sent after the transaction commits. The list selects metadata. Order timestamps use timezone-aware storage and are displayed in São Paulo time.

## Tests

Run the integration suite in its separate Postgres service. Each database test also gets its own schema.

```powershell
docker compose --profile test run --build --rm api-test
docker compose --profile test stop db-test
```

Run Python and frontend checks from the project root:

```powershell
Push-Location apps/api
uv sync --locked
uv run --no-sync ruff check .
uv run --no-sync ruff format --check .
uv run --no-sync pytest -q
Pop-Location
Push-Location apps/web
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
Pop-Location
```

Set `TEST_DATABASE_URL` to an isolated Postgres database and run `uv run --no-sync pytest -q --require-postgres` to require the integration suite on a native install. Plain pytest skips those tests when the variable is unset.

The browser scripts use Playwright. Run `npm.cmd install --no-save --no-package-lock playwright` and `npx.cmd playwright install chromium` from the root, or set `PLAYWRIGHT_MODULE` to an existing installation and `CHROME_PATH` to a Chrome binary.

- `node demo-before/verify.cjs` checks the initial version in two independent contexts. Start the initial server first.
- `node tests/browser.cjs --fixtures` checks list, creation, detail, and validation at 360 px with fixture responses. Start Next.js with `npm.cmd run dev -- --hostname 127.0.0.1` in `apps/web` or run the Compose stack.
- `node tests/browser.cjs` checks the corrected API in two independent contexts, including the version conflict and reception download. Start and seed the Compose stack first. The script creates a new fictitious order and leaves order #1042 ready for the recording.

## Approved design verification

The production Next.js build and ESLint passed on Windows. Chromium exercised the compiled order list, intake form, field validation and service record at 360 px with API fixtures. The workbench image, start and completion actions, and completed report link were checked at 360 and 1440 px. The PDF text and pagination test passed with the English report labels.

The redesign session could not reach the Docker Engine named pipe. The two-profile PostgreSQL workflow and live PDF download still need a run against the rebuilt containers. The previous Docker run reported by the owner had 12 passing API tests.

## Initial implementation verification record

Work began on December 5, 2026 at 07:39 São Paulo time. The initial two-profile check ran before implementing shared persistence. The mobile and PDF reviews ran at approximately 07:51 São Paulo time. The walkthrough timings are cue points for a future recording.

The template dependencies were installed from the local npm and uv caches. Python used the bundled ReportLab, Pillow, and pypdf runtime. The Next.js production build and lint passed. Pytest reported 8 passed and 4 skipped without Postgres. The gitleaks hook was installed locally. `pre-commit install-hooks` could not fetch its dependencies over the restricted network.

`docker compose --profile test config --quiet` accepted the Compose file. `docker compose up --build -d --wait` could not connect to the Docker Engine named pipe. `docker desktop start --timeout 20` timed out. The native migration command also timed out connecting to Postgres on port 5432. The corrected workflow and Postgres integration suite require a running engine or a reachable Postgres instance.

| ID | Observed result |
| --- | --- |
| A1 | Pending. The empty database, repeat seed, and numbering tests require Postgres. |
| A2 | Automated partial. FastAPI identifies the blank issue. Chromium showed the field error and retained input with fixture responses. Real creation and detail navigation remain pending. |
| A3 | Automated partial. Two independent Chromium contexts reproduced the initial divergence. The corrected two-profile run is pending. |
| A4 | Automated partial. FastAPI returned 422 for the incomplete test. State rejection and unchanged saved fields require Postgres. |
| A5 | Pending. The competing transactions test requires Postgres. |
| A6 | Automated partial. JPEG and PNG passed validation. Invalid bytes returned 415 and an oversized image returned 413. Persistence, replacement, and reception retrieval require Postgres. |
| A7 | Automated and visual partial. Text extraction verified the order number, print test, accents, and São Paulo time. Both rendered pages were inspected. HTTP gating and reception download remain pending. |
| A8 | Pending. Restart, volume retention, and rejection after completion require the Compose stack. |
| A9 | Automated and visually checked with fixtures. Chromium traversed the three screens at 360 px, with controls and validation messages accessible without horizontal scrolling. |

## License

[MIT](LICENSE).
