// Browser-only presentation checks. Never submits an API check or paid action.
// Start the built preview first; optionally set CHROMIUM_PATH and PREVIEW_BASE.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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
      for (const route of ['/', '/console/', '/marketplace/', '/pricing/', '/developers/', '/docs/', '/research/', '/contact/', '/beta/']) {
        const response = await page.goto(base + route, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => document.fonts.ready);
        assert.equal(response.status(), 200, route);
        assert.equal(await page.getAttribute('html', 'data-theme'), theme, route + ' saved theme');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${route} overflow at ${width}`);
        assert.equal(await page.locator('body[data-fintech-refinement]').count(), 1);
        assert.deepEqual(errors, [], route + ' browser errors');
        if (route !== '/') {
          assert.equal(await page.locator('.lx-hero').count(), 0, 'homepage halo stays exclusive');
          assert.equal(await page.locator('script[src="/assets/halo-interaction.mjs"]').count(), 0, 'pointer halo is homepage only');
        }
        if (route === '/marketplace/') {
          for (const audience of ['Small teams & builders', 'Treasury teams', 'Exchanges & custodians', 'Trading & liquidity desks', 'Institutions & audit teams']) {
            assert.ok(await page.locator('#for-teams').innerText().then(text => text.includes(audience)));
          }
          const question = page.locator('.ft-faq summary').first();
          await question.focus(); await page.keyboard.press('Enter');
          assert.equal(await question.evaluate(el => el.parentElement.open), true, 'FAQ opens with the keyboard');
          await page.keyboard.press('Enter');
          assert.equal(await question.evaluate(el => el.parentElement.open), false);
          assert.equal(await page.locator('.ft-context-links a[href="/beta/"]').count(), 1);
        }
        if (route === '/beta/') {
          for (const href of ['/certificate/', '/delivered/', '/book-health/']) assert.equal(await page.locator(`.ft-beta-workflows a[href="${href}"]`).count(), 1);
          assert.equal(await page.locator('main form').count(), 0, 'beta uses existing feedback flow without new data collection');
        }
        if (route === '/pricing/') {
          const text = await page.locator('main').innerText();
          assert.doesNotMatch(text, /\$75,000|\$120,000|\$250,000|\$20,833/, 'enterprise contracts are not sold on the pricing page');
          assert.match(text, /\$749/);
          assert.match(text, /\$4,000/);
          assert.equal(await page.locator('.price > .tier').count(), 4);
          assert.equal(await page.locator('.tier-compare thead th').count(), 4);
          assert.equal(await page.locator('main a[href="/#pilot"]').count(), 1, 'the deposit review is offered beside the plans');
        }
        if (route === '/') {
          assert.equal(await page.locator('#feature-introduction').isVisible(), false, 'the product list starts folded');
          await page.evaluate(() => { location.hash = '#public'; });
          await page.locator('#public').waitFor({ state: 'visible' });
          assert.equal(new URL(page.url()).hash, '#public');
          assert.equal(await page.locator('#public').isVisible(), true);
          assert.equal(await page.locator('.lx-hero').evaluate(el => getComputedStyle(el).borderTopWidth), '0px', 'hero remains unboxed');
          assert.equal(await page.locator('.lx-headline').evaluate(el => getComputedStyle(el).textAlign), 'center');
          assert.equal(await page.locator('.lx-hero img').count(), 0, 'ripple visual is removed');
          const depositCta = page.getByRole('link', { name: 'Get a deposit reviewed' });
          assert.equal(await depositCta.evaluate(el => getComputedStyle(el).borderRadius), '999px', 'deposit CTA is pill-shaped');
          assert.equal(await depositCta.getAttribute('href'), '/design-partners/?workflow=continuity#apply');
          assert.equal(await page.evaluate(() => {
            const hero = document.querySelector('.lx-hero');
            return ['.rh-mast', '#explore'].every(selector => !!(hero.compareDocumentPosition(document.querySelector(selector)) & Node.DOCUMENT_POSITION_FOLLOWING));
          }), true, 'status and detailed content follow the hero');
          await page.locator('.lx-hero a[href="#lx-investigate"]').click();
          assert.equal(new URL(page.url()).hash, '#lx-investigate');
          assert.match(await page.locator('#pilot').innerText(), /first five small teams[\s\S]*\$1,250/);
          await page.locator('#how-it-works > summary').click();
          assert.equal(await page.locator('#explore a[href="/marketplace/"]').innerText(), 'Explore the APIs');
          assert.equal(await page.locator('.lx-machine').isVisible(), true, 'reading paths remain available on phones');
          assert.equal(await page.locator('.lx-machine image').count(), 0, 'hero illustration does not embed the emblem');
          for (const [index, href] of [[0, '/certificate/'], [1, '/book-health/'], [2, '/evidence-report/']]) {
            await page.locator(`[data-lx-layer="${index}"]`).focus();
            await page.keyboard.press('Enter');
            assert.equal(await page.getAttribute(`[data-lx-layer="${index}"]`, 'aria-pressed'), 'true');
            assert.equal(await page.locator('[data-lx-plane][data-active]').getAttribute('data-lx-plane'), String(index));
            assert.equal(await page.locator('[data-lx-layer-link]').getAttribute('href'), href);
          }
          await page.locator('#pilot a[href="/continuity/"]').click();
          assert.equal(new URL(page.url()).pathname, '/continuity/');
          const advanced = page.locator('.ct-advanced');
          assert.equal(await advanced.evaluate(el => el.open), false);
          assert.equal(await page.locator('#ct-sample-result').isVisible(), false);
          const ledgerSockets = [];
          page.on('websocket', socket => ledgerSockets.push(socket.url()));
          await page.getByRole('button', { name: 'Run sample deposit check' }).click();
          assert.equal(await page.locator('#ct-sample-status').innerText(), 'Mismatch: duplicate credit.');
          assert.equal(await page.locator('#ct-sample-delivered').innerText(), '25 EUR');
          assert.equal(await page.locator('#ct-sample-credited').innerText(), '50 EUR across 2 credits');
          assert.equal(await page.locator('#ct-sample-difference').innerText(), '+25 EUR');
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
          const evidencePromise = page.waitForEvent('download');
          await page.getByRole('button', { name: 'Export sample evidence' }).click();
          const evidence = await evidencePromise;
          assert.equal(evidence.suggestedFilename(), 'continuity-sample-evidence.json');
          const exported = JSON.parse(await readFile(await evidence.path(), 'utf8'));
          assert.equal(exported.simulated, true);
          assert.equal(exported.verdict, 'FAIL');
          assert.equal(exported.comparison.difference, '+25 EUR');
          assert.deepEqual(ledgerSockets, [], 'sample does not open a ledger connection');
          await advanced.locator('summary').click();
          await page.getByRole('button', { name: 'Try corrected sample' }).click();
          assert.equal(JSON.parse(await page.locator('#result').innerText()).verdict, 'PASS');
          assert.equal(await page.getByRole('button', { name: 'Export evidence', exact: true }).isEnabled(), true);
          assert.equal(await page.locator('#ct-sample-difference').innerText(), '+25 EUR', 'advanced inputs do not change the sample');
          assert.equal(await page.getByRole('link', { name: 'Try free tools' }).getAttribute('href'), '/#public');
          assert.equal(await page.getByRole('link', { name: 'Explore developer APIs' }).getAttribute('href'), '/marketplace/#for-teams');
          await page.goto(base + '/');
          await page.getByRole('link', { name: 'Get a deposit reviewed' }).click();
          assert.equal(new URL(page.url()).pathname + new URL(page.url()).hash, '/design-partners/#apply');
          assert.match(await page.locator('#p-problem').inputValue(), /deposit reconciliation/);
          assert.match(await page.locator('#apply').innerText(), /free for the first five small teams[\s\S]*\$1,250/);
          await page.goto(base + '/enterprise/');
          assert.match(await page.locator('main').innerText(), /Enterprise platform plan starts at \$120,000/);
          await page.getByRole('link', { name: 'Request an enterprise pilot' }).click();
          assert.equal(new URL(page.url()).pathname + new URL(page.url()).hash, '/design-partners/#apply');
          const form = page.locator('#partner-form');
          await form.getByRole('button', { name: 'Request a pilot' }).click();
          assert.match(await page.locator('#p-status').innerText(), /fill in all five fields/);
          if (width === 390 && theme === 'dark') {
            await page.route('**/api/contact', route => route.fulfill({ json: { ok: true } }));
            await form.getByLabel('Name', {exact:true}).fill('Preview Test');
            await form.getByLabel('Work email').fill('test@example.com');
            await form.getByLabel('Organization', {exact:true}).fill('Example QA');
            await form.getByLabel('Role', {exact:true}).fill('Payments');
            await form.getByLabel('What would you like to evaluate?').fill('Deposit reconciliation on public cases.');
            const pending = page.waitForRequest('**/api/contact');
            await form.getByRole('button', { name: 'Request a pilot' }).click();
            const payload = (await pending).postDataJSON();
            assert.equal(payload.topic, 'institutions');
            assert.equal(payload.subject, 'Enterprise pilot · Payments');
            await page.waitForFunction(() => document.querySelector('#p-status').dataset.tone === 'good');
          }
        }
        if (route === '/research/') {
          assert.equal(await page.locator('[data-reporting-citation]').count(), 1);
          assert.match(await page.locator('[data-reporting-citation]').innerText(), /CryptoSlate cited NOSHASHI/);
          assert.equal(await page.locator('[data-reporting-citation] a[href^="https://cryptoslate.com/"]').getAttribute('href'), 'https://cryptoslate.com/xrp-volume-surges-99-to-62m-yet-small-sellers-lose-out/');
        }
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
          await page.locator('#cx-mode-gui').click();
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
