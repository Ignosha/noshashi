// Browser-only presentation checks. Never submits an API check or paid action.
// Start the built preview first; optionally set CHROMIUM_PATH and PREVIEW_BASE.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.PREVIEW_BASE || 'http://127.0.0.1:4330';
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
let checked = 0;
try {
  for (const theme of ['dark', 'light']) {
    for (const width of [320, 390, 768, 1024, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      await context.addInitScript(value => localStorage.setItem('noshashi-theme', value), theme);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      for (const route of ['/', '/console/', '/marketplace/', '/pricing/']) {
        const response = await page.goto(base + route, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => document.fonts.ready);
        assert.equal(response.status(), 200, route);
        assert.equal(await page.getAttribute('html', 'data-theme'), theme, route + ' saved theme');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${route} overflow at ${width}`);
        assert.equal(await page.locator('body[data-fintech-refinement]').count(), 1);
        assert.deepEqual(errors, [], route + ' browser errors');
        if (route === '/console/') {
          await page.locator('#themeToggle').click();
          assert.equal(await page.getAttribute('html', 'data-theme'), theme === 'light' ? 'dark' : 'light');
          await page.locator('#themeToggle').click();
          if (width < 768) {
            await page.locator('.nav-menu-btn').click();
            assert.equal(await page.locator('.nav-menu-btn').getAttribute('aria-expanded'), 'true');
            await page.locator('.nav-menu-btn').click();
          }
          await page.locator('.ft-console-intro summary').focus();
          await page.keyboard.press('Enter');
          assert.equal(await page.locator('.ft-console-intro').evaluate(el => el.open), true);
          await page.keyboard.press('Enter');
        }
        if (route === '/console/') {
          const folded = width <= 860;
          assert.equal(await page.getAttribute('#cx-fold', 'aria-expanded'), String(!folded));
          assert.ok(await page.locator('#cx-form').evaluate(el => el.getBoundingClientRect().top) < 850, 'controls visible before 850px');
          await page.locator('#cx-palette-open').click();
          assert.equal(await page.locator('#cx-palette').evaluate(el => el.open), true);
          await page.locator('#cx-palette-q').press('Escape');
          assert.equal(await page.locator('#cx-palette').evaluate(el => el.open), false);
          await page.locator('#cx-example').click();
          assert.ok(await page.locator('#cx-fields input').first().inputValue(), 'public example fills the form');
          await page.locator('#cx-fold').click();
          await page.reload({ waitUntil: 'domcontentloaded' });
          assert.equal(await page.getAttribute('#cx-fold', 'aria-expanded'), String(folded), 'workspace choice persists');
        }
        checked++;
      }
      await context.close();
    }
  }
  console.log(`${checked} page/theme/viewport checks passed; palette, public example and sidebar persistence passed.`);
} finally {
  await browser.close();
}
