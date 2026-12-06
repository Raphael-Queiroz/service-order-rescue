const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = process.env.DEMO_URL || "http://localhost:3000";
const service = "Replaced the feed roller";
const result = "Five pages printed without a jam";
const customTechnician = "Camila Torres";

// Minimal valid 2x2 PNG image for bench photo upload verification.
const samplePng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNQVFX+X+nCYFni++v3TwAf+gYO8JZcrAAAAABJRU5ErkJggg==",
  "base64",
);

const fixtureOrder = {
  number: 1042,
  customer_name: "Horizon Stationery",
  equipment: "Laser printer",
  reported_issue: "The paper jams on the second page.",
  status: "in_progress",
  technician_name: "Rafael Nunes",
  work_performed: "",
  test_result: "",
  print_test_done: false,
  updated_at: "2026-12-05T12:00:00Z",
  created_at: "2026-12-05T11:00:00Z",
  started_at: "2026-12-05T12:00:00Z",
  completed_at: null,
  has_photo: false,
  version: 2,
};

async function fits(page, ...controls) {
  assert.equal(await page.evaluate(() => document.documentElement.clientWidth), 360);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  const primaryCount = await page.locator(".primary:visible").count();
  assert.ok(primaryCount <= 1, `Expected at most 1 visible .primary button, found ${primaryCount}`);
  for (const control of controls) {
    await control.scrollIntoViewIfNeeded();
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 360, "Control fits the 360 px viewport");
  }
}

async function setupFixtureRoutes(context) {
  let activeRole = null;
  await context.route(/\/api\/(?:auth|orders)(?:[/?]|$)/, async (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname;
    const method = route.request().method();

    if (endpoint === "/api/auth/me") {
      return route.fulfill({ json: { role: activeRole } });
    }
    if (endpoint === "/api/auth/login") {
      const body = JSON.parse(route.request().postData() || "{}");
      activeRole = body.role || null;
      return route.fulfill({ json: { role: activeRole } });
    }
    if (endpoint === "/api/auth/logout") {
      activeRole = null;
      return route.fulfill({ json: { role: null } });
    }
    if (endpoint.endsWith("/complete") || (endpoint === "/api/orders" && method === "POST")) {
      return route.fulfill({
        status: 422,
        json: {
          message: "Check the highlighted fields.",
          fields: endpoint.endsWith("/complete")
            ? { print_test_done: "Confirm that the verification test was completed." }
            : { reported_issue: "Describe the issue in up to 2,000 characters." },
        },
      });
    }
    return route.fulfill({
      headers: { "X-Total-Count": "1" },
      json: endpoint === "/api/orders" ? [fixtureOrder] : fixtureOrder,
    });
  });
}

async function verifyBeforeRoute(browser) {
  const techBefore = await (await browser.newContext({
    viewport: { width: 360, height: 800 },
  })).newPage();
  const receptionBefore = await (await browser.newContext({
    viewport: { width: 1440, height: 900 },
  })).newPage();

  try {
    await Promise.all([
      techBefore.goto(base + "/before#order-1042"),
      receptionBefore.goto(base + "/before#order-1042"),
    ]);
    const rescueLink = techBefore.getByRole("link", { name: /Open rescued app/ });
    const resetBtn = techBefore.getByRole("button", { name: "Reset local demo" });
    const startBtn = techBefore.getByRole("button", { name: "Start service" });
    await fits(techBefore, rescueLink, resetBtn, startBtn);

    assert.equal(await receptionBefore.locator("#status").innerText(), "Open");
    await startBtn.click();
    await techBefore.getByLabel("Work performed").fill(service);
    await techBefore.getByRole("button", { name: "Save progress" }).click();
    await techBefore.getByText("Progress saved in this browser only.").waitFor();

    await Promise.all([techBefore.reload(), receptionBefore.reload()]);
    assert.equal(await techBefore.locator("#status").innerText(), "In progress");
    assert.equal(await receptionBefore.locator("#status").innerText(), "Open");

    await resetBtn.click();
    assert.equal(await techBefore.locator("#status").innerText(), "Open");
  } finally {
    await Promise.all([techBefore.context().close(), receptionBefore.context().close()]);
  }
}

async function run(browser, useFixtures) {
  await verifyBeforeRoute(browser);

  const receptionContext = await browser.newContext({
    viewport: { width: 360, height: 800 },
    acceptDownloads: true,
  });
  const technicianContext = await browser.newContext({
    viewport: { width: 360, height: 800 },
  });

  if (useFixtures) {
    await setupFixtureRoutes(receptionContext);
    await setupFixtureRoutes(technicianContext);
  }

  const reception = await receptionContext.newPage();
  const technician = await technicianContext.newPage();

  // 1. Unauthenticated GET / must return HTTP 200 and render the 1-click role plate.
  const entryResponse = await reception.goto(base);
  assert.equal(entryResponse.status(), 200);
  const enterReception = reception.getByRole("button", { name: "Enter as Reception" });
  const enterTechnician = reception.getByRole("button", { name: "Enter as Technician" });
  await enterReception.waitFor();
  await fits(reception, enterReception, enterTechnician);

  // 2. Sign in as Reception and check 360 px header, list, and /orders/new validation.
  await enterReception.click();
  const row = reception.getByRole("link", { name: /#1042/ });
  await row.waitFor();
  const newOrderLink = reception.getByRole("main").getByRole("link", { name: "New order" });
  const switchRoleBtn = reception.getByRole("banner").getByRole("button", { name: "Switch role" });
  await fits(reception, switchRoleBtn, row, newOrderLink);

  if (process.env.SCREENSHOT_PATH) {
    await reception.screenshot({ path: process.env.SCREENSHOT_PATH + "-list.png", fullPage: true });
  }

  await newOrderLink.click();
  const customer = reception.getByLabel("Customer", { exact: true });
  const equipment = reception.getByLabel("Equipment identification");
  const issue = reception.getByLabel("Customer report");
  const create = reception.getByRole("button", { name: "Create order" });
  await customer.fill("Horizon Stationery");
  await equipment.fill("Laser printer");
  await issue.fill("   ");
  await create.click();
  const blankAlert = reception.getByRole("alert").filter({ hasText: "Check the highlighted fields." });
  await blankAlert.waitFor();
  assert.equal(await issue.getAttribute("aria-invalid"), "true", await blankAlert.innerText());
  assert.equal(await customer.inputValue(), "Horizon Stationery");
  await fits(reception, customer, equipment, issue, create, blankAlert);

  if (process.env.SCREENSHOT_PATH) {
    await reception.screenshot({ path: process.env.SCREENSHOT_PATH + "-new.png", fullPage: true });
  }

  // 3. Sign in as Technician in an isolated context and check /orders/new role guard.
  await technician.goto(base);
  await technician.getByRole("button", { name: "Enter as Technician" }).click();
  await technician.getByRole("link", { name: /#1042/ }).waitFor();
  assert.equal(
    await technician.getByRole("main").getByRole("link", { name: "New order" }).count(),
    0,
  );
  await fits(
    technician,
    technician.getByRole("banner").getByRole("button", { name: "Switch role" }),
    technician.getByRole("link", { name: /#1042/ }),
  );

  await technician.goto(base + "/orders/new");
  await technician.getByText("Only Reception can open new service orders.").waitFor();
  await fits(
    technician,
    technician.getByRole("link", { name: "Back to orders" }),
    technician.getByRole("button", { name: "Switch to Reception" }),
  );

  let orderUrl = base + "/orders/1042";
  if (!useFixtures) {
    await issue.fill("The paper jams on the second page.");
    await create.click();
    await reception.waitForURL(/\/orders\/\d+$/);
    orderUrl = reception.url();
    assert.ok(Number(orderUrl.split("/").at(-1)) > 1042);

    // Reception sees Open waiting notice with no Start service button.
    await reception.getByText("Open", { exact: true }).waitFor();
    await reception
      .getByText("This order is open and waiting for a technician to start bench work.")
      .waitFor();
    assert.equal(await reception.getByRole("button", { name: "Start service" }).count(), 0);

    // Technician opens the new order, edits the technician name, and starts service.
    await technician.goto(orderUrl);
    const techInput = technician.getByLabel("Technician");
    await techInput.waitFor();
    assert.equal(await techInput.inputValue(), "Rafael Nunes");
    await techInput.fill(customTechnician);
    const startButton = technician.getByRole("button", { name: "Start service" });
    await fits(technician, techInput, startButton);
    await startButton.click();
    await technician.getByText("In progress", { exact: true }).waitFor();
    await technician.getByRole("definition").filter({ hasText: customTechnician }).waitFor();

    // Reception reloads and sees In progress + custom technician name (read-only).
    await reception.reload();
    await reception.getByText("In progress", { exact: true }).waitFor();
    await reception.getByRole("definition").filter({ hasText: customTechnician }).waitFor();
  } else {
    await technician.goto(orderUrl);
  }

  // 4. Technician validation on Complete order (Verification test completed) at 360 px.
  const work = technician.getByLabel("Work performed");
  const testResult = technician.getByLabel("Test result");
  const checklist = technician.getByLabel("Verification test completed");
  const save = technician.getByRole("button", { name: "Save progress" });
  const complete = technician.getByRole("button", { name: "Complete order", exact: true });
  await work.fill(service);
  await complete.click();
  const testAlert = technician.getByRole("alert").filter({ hasText: "Check the highlighted fields." });
  await testAlert.waitFor();
  await technician.getByText("Confirm that the verification test was completed.").waitFor();
  assert.equal(await work.inputValue(), service);
  await fits(technician, work, testResult, checklist, save, complete, testAlert);
  console.log(
    "360 px layout, role guards, /before, and validation passed" +
      (useFixtures ? " using API fixtures." : " using the live API."),
  );

  if (process.env.SCREENSHOT_PATH) {
    await technician.screenshot({ path: process.env.SCREENSHOT_PATH + "-detail.png", fullPage: true });
  }

  if (!useFixtures) {
    // Open a second Technician tab holding the current version to verify 409 conflict handling.
    const staleTechnician = await technicianContext.newPage();
    await staleTechnician.goto(orderUrl);
    await staleTechnician.getByLabel("Work performed").waitFor();

    // Save progress and attach a photo in the primary Technician tab (advancing version).
    await save.click();
    await technician.getByText("Progress saved.").waitFor();

    await technician.locator("#photo").setInputFiles({
      name: "bench-check.png",
      mimeType: "image/png",
      buffer: samplePng,
    });
    await technician.getByRole("button", { name: "Save photo" }).click();
    await technician.getByText("Photo saved.").waitFor();
    await technician.locator(".preview-image").waitFor();

    // Stale Technician tab attempts an edit -> 409 conflict + Reload order recovery.
    await staleTechnician.getByLabel("Work performed").fill("Concurrent stale edit");
    await staleTechnician.getByRole("button", { name: "Save progress" }).click();
    await staleTechnician.getByText(/Someone else updated this order/).waitFor();
    const reloadBtn = staleTechnician.getByRole("button", { name: "Reload order" });
    await fits(staleTechnician, reloadBtn);
    await reloadBtn.click();
    await staleTechnician.waitForFunction(
      (expected) => {
        const el = document.querySelector("#work_performed");
        return Boolean(el && el.value === expected);
      },
      service,
    );
    await staleTechnician.close();

    // Technician completes the order after verification test.
    await checklist.check();
    await testResult.fill(result);
    await complete.click();
    await technician.getByText("Completed", { exact: true }).waitFor();
    await technician
      .getByText("Order completed. Final PDF report download is restricted to Reception.")
      .waitFor();
    await fits(
      technician,
      technician.getByRole("button", { name: "Switch to Reception to download" }),
    );

    // Reception reloads at desktop width, inspects completed report + photo, and downloads PDF.
    await reception.setViewportSize({ width: 1440, height: 900 });
    await reception.reload();
    await reception.getByText("Completed", { exact: true }).waitFor();
    await reception.getByRole("definition").filter({ hasText: result }).waitFor();
    await reception.locator(".preview-image").waitFor();

    const [download] = await Promise.all([
      reception.waitForEvent("download"),
      reception.getByRole("link", { name: "Download report (PDF)" }).click(),
    ]);
    assert.match(download.suggestedFilename(), /^service-order-\d+\.pdf$/);
    assert.equal(await download.failure(), null);
    const downloadedPath = process.env.PDF_DOWNLOAD_PATH || (await download.path());
    if (process.env.PDF_DOWNLOAD_PATH) {
      await download.saveAs(process.env.PDF_DOWNLOAD_PATH);
    }
    const pdfBytes = fs.readFileSync(downloadedPath);
    assert.equal(pdfBytes.subarray(0, 5).toString("ascii"), "%PDF-");
    console.log("Live two-role workflow (Reception + Technician, editable technician, photo, 409, PDF) passed.");
  }

  await Promise.all([receptionContext.close(), technicianContext.close()]);
}

(async () => {
  const browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  );
  try {
    await run(browser, process.argv.includes("--fixtures"));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
