const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = process.env.DEMO_URL || "http://localhost:3000";
const service = "Rolete de alimentação substituído";
const result = "Cinco páginas impressas sem travamento";
const fictitious = {
  number: 1042, customer_name: "Papelaria Horizonte", equipment: "Impressora laser",
  reported_issue: "O papel trava na segunda página", status: "in_progress",
  technician_name: "Rafael Nunes", work_performed: "", test_result: "", print_test_done: false,
  updated_at: "2026-12-05T12:00:00Z", created_at: "2026-12-05T11:00:00Z",
  started_at: "2026-12-05T12:00:00Z", completed_at: null, has_photo: false, version: 2,
};

async function fits(page, ...controls) {
  assert.equal(await page.evaluate(() => document.documentElement.clientWidth), 360);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  for (const control of controls) {
    await control.scrollIntoViewIfNeeded();
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 360, "Control fits the viewport");
  }
}

async function run(browser, useFixtures) {
  const technician = await (await browser.newContext({
    viewport: { width: 360, height: 800 },
  })).newPage();
  const reception = await (await browser.newContext({ acceptDownloads: true })).newPage();

  if (useFixtures) {
    await technician.route(/\/api\/orders(?:[/?]|$)/, async (route) => {
      const endpoint = new URL(route.request().url()).pathname;
      const method = route.request().method();
      if (endpoint.endsWith("/complete") || method === "POST") {
        return route.fulfill({
          status: 422,
          json: {
            message: "Check the highlighted fields.",
            fields: endpoint.endsWith("/complete")
              ? { print_test_done: "Confirm that the print test was completed." }
              : { reported_issue: "Describe the issue in up to 2,000 characters." },
          },
        });
      }
      return route.fulfill({ json: endpoint === "/api/orders" ? [fictitious] : fictitious });
    });
  }

  await technician.goto(base);
  const row = technician.getByRole("link", { name: /#1042/ });
  await row.waitFor();
  await fits(technician, row, technician.getByRole("main").getByRole("link", { name: "New order" }));

  if (process.env.SCREENSHOT_PATH) {
    await technician.screenshot({ path: process.env.SCREENSHOT_PATH + "-list.png", fullPage: true });
  }

  await technician.getByRole("main").getByRole("link", { name: "New order" }).click();
  const customer = technician.getByLabel("Customer", { exact: true });
  const equipment = technician.getByLabel("Equipment identification");
  const issue = technician.getByLabel("Customer report");
  const create = technician.getByRole("button", { name: "Create order" });
  await customer.fill("Papelaria Horizonte");
  await equipment.fill("Impressora laser");
  await issue.fill("   ");
  await create.click();
  const blankAlert = technician.getByRole("alert").filter({ hasText: "Check the highlighted fields." });
  await blankAlert.waitFor();
  assert.equal(await issue.getAttribute("aria-invalid"), "true", await blankAlert.innerText());
  assert.equal(await customer.inputValue(), "Papelaria Horizonte");
  await fits(technician, customer, equipment, issue, create, blankAlert);
  if (process.env.SCREENSHOT_PATH) {
    await technician.screenshot({ path: process.env.SCREENSHOT_PATH + "-new.png", fullPage: true });
  }

  if (useFixtures) {
    await technician.getByRole("link", { name: "Service orders" }).last().click();
    await row.click();
  } else {
    await issue.fill("O papel trava na segunda página");
    await create.click();
    await technician.waitForURL(/\/orders\/\d+$/);
    assert.ok(Number(technician.url().split("/").at(-1)) > 1042);
    await reception.goto(technician.url());
    await reception.getByText("Open", { exact: true }).waitFor();
    await technician.getByRole("button", { name: "Start service" }).click();
    await technician.getByText("In progress", { exact: true }).waitFor();
    await reception.reload();
    await reception.getByText("In progress", { exact: true }).waitFor();
  }

  const work = technician.getByLabel("Work performed");
  const testResult = technician.getByLabel("Test result");
  const checklist = technician.getByLabel("Print test completed");
  const save = technician.getByRole("button", { name: "Save progress" });
  const complete = technician.getByRole("button", { name: "Complete order", exact: true });
  await work.fill(service);
  await complete.click();
  const testAlert = technician.getByRole("alert").filter({ hasText: "Check the highlighted fields." });
  await testAlert.waitFor();
  assert.equal(await work.inputValue(), service);
  await fits(technician, work, testResult, checklist, save, complete, testAlert);
  console.log("A9: list, creation, detail and validation fit at 360 px" +
    (useFixtures ? " using API fixtures." : " using the live API."));

  if (process.env.SCREENSHOT_PATH) {
    await technician.screenshot({ path: process.env.SCREENSHOT_PATH + "-detail.png", fullPage: true });
  }

  if (!useFixtures) {
    await save.click();
    await technician.getByText("Progress saved.").waitFor();
    await reception.getByLabel("Work performed").fill("Tentativa concorrente");
    await reception.getByRole("button", { name: "Save progress" }).click();
    await reception.getByText(/Someone else updated this order/).waitFor();
    await reception.reload();
    assert.equal(await reception.getByLabel("Work performed").inputValue(), service);
    await checklist.check();
    await testResult.fill(result);
    await complete.click();
    await technician.getByText("Completed", { exact: true }).waitFor();
    await reception.reload();
    await reception.getByRole("definition").filter({ hasText: result }).waitFor();
    const [download] = await Promise.all([
      reception.waitForEvent("download"),
      reception.getByRole("link", { name: /Download report/ }).click(),
    ]);
    assert.match(download.suggestedFilename(), /^OS-\d+\.pdf$/);
    if (process.env.PDF_DOWNLOAD_PATH) await download.saveAs(process.env.PDF_DOWNLOAD_PATH);
    assert.equal(await download.failure(), null);
    console.log("A2, A3 (fixed), A5 and A7 (download): live two-context workflow passed.");
  }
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
})().catch((error) => { console.error(error); process.exitCode = 1; });
