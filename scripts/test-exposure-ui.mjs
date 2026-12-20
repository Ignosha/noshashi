import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(4000);
    await page.goto("http://127.0.0.1:1430/continuity/");
    await page.context().setOffline(true);
    await page.getByRole("button", { name: "Exposure Watch" }).click();
    const main = page.getByRole("main");
    const body = await main.innerText();
    for (const term of ["Live liquidity unknown", "RLUSD", "75,176.26", "USDC", "52,805.88", "EUROP", "1.2", "109096048"]) {
      assert.ok(body.includes(term), term);
    }
    assert.ok(await main.evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.getByRole("button", { name: "Transaction Preflight" }).click();
    assert.match(await main.innerText(), /No transaction selected/);
    await page.close();
  }
} finally {
  await browser.close();
}
