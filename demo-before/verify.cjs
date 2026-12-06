// Pass the path to an installed Playwright package through PLAYWRIGHT_MODULE if needed.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

(async () => {
  const browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  );
  try {
    const technician = await (await browser.newContext()).newPage();
    const reception = await (await browser.newContext()).newPage();
    const url = "http://localhost:3001/#order-1042";
    await Promise.all([technician.goto(url), reception.goto(url)]);
    assert.equal(await reception.locator("#status").innerText(), "Open");
    await technician.getByRole("button", { name: "Start service" }).click();
    await technician.getByLabel("Work performed").fill("Replaced the feed roller");
    await technician.getByRole("button", { name: "Save progress" }).click();
    await Promise.all([technician.reload(), reception.reload()]);
    assert.equal(await technician.locator("#status").innerText(), "In progress");
    assert.equal(await technician.getByLabel("Work performed").inputValue(), "Replaced the feed roller");
    assert.equal(await reception.locator("#status").innerText(), "Open");
    console.log("Order #1042 after reload: technician sees In progress and the saved work; reception still sees Open.");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
