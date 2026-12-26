import { expect, it } from 'vitest';
import { buildAcademy } from '../scripts/build-academy.mjs';

it('builds Academy learning paths and existing in-app entry points', async () => {
  const pages = new Map();
  await buildAcademy((path, html) => pages.set(path, html));
  const page = pages.get('academy/index.html');
  expect(page).toContain('aria-labelledby="training-paths"');
  for (const link of ['?map=1', '?case=invoice', '?practice=1', '?review=due']) {
    expect(page).toContain('href="/academy/app/' + link + '"');
  }
  expect(page).toContain('/academy/app/?lesson=a14"');
  for (const tool of ['certificate', 'delivered', 'continuity', 'domain-proof', 'evidence-report']) {
    expect(page).toContain('href="/' + tool + '/"');
  }
  expect(page).toContain('Review published Academy downloads');
  // The payment's answer is in the page itself, so it reads without script.
  expect(page).toContain('Only 3,959 LRC arrived.');
  expect(page).toContain('src="/assets/academy-page.js"');
});
