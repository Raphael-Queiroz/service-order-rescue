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
    const url = "http://localhost:3001/#os-1042";
    await Promise.all([technician.goto(url), reception.goto(url)]);
    assert.equal(await reception.locator("#status").innerText(), "Aberta");
    await technician.getByRole("button", { name: "Iniciar atendimento" }).click();
    await technician.getByLabel("Serviço executado").fill("Rolete de alimentação substituído");
    await technician.getByRole("button", { name: "Salvar andamento" }).click();
    await Promise.all([technician.reload(), reception.reload()]);
    assert.equal(await technician.locator("#status").innerText(), "Em atendimento");
    assert.equal(await technician.getByLabel("Serviço executado").inputValue(), "Rolete de alimentação substituído");
    assert.equal(await reception.locator("#status").innerText(), "Aberta");
    console.log("A3 (initial): technician sees the saved work after reload; reception still sees the open order.");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
