// Run against the local site preview. No API checks or billing actions are submitted.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const base = process.env.PREVIEW_BASE || 'http://127.0.0.1:4330';
const names = ['ft-halo-wave', 'ft-shadow-wave'];
const motionState = page => page.evaluate(names => document.querySelector('.lx-hero').getAnimations({ subtree: true }).filter(a => names.includes(a.animationName)).map(a => ({ name: a.animationName, state: a.playState, time: a.currentTime, keys: [...new Set(a.effect.getKeyframes().flatMap(k => Object.keys(k)))].filter(k => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)) })), names);
try {
  for (const theme of ['dark', 'light']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference' });
    await context.addInitScript(value => localStorage.setItem('noshashi-theme', value), theme);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(10, 20);
    await page.waitForTimeout(100);
    let state = await motionState(page);
    assert.equal(state.length, 2);
    assert.ok(state.every(a => a.state === 'paused'), 'no idle movement');
    assert.ok(state.every(a => a.keys.every(k => ['transform', 'opacity'].includes(k))), 'only compositor-friendly properties animate');
    const before = await page.locator('.rh-title-text').boundingBox();
    const resting = await page.locator('.lx-hero').evaluate(el => getComputedStyle(el, '::before').transform);
    await page.mouse.move(800, 400);
    await page.waitForTimeout(1400);
    state = await motionState(page);
    assert.ok(state.every(a => a.state === 'running'), 'hover starts both layers');
    assert.notEqual(await page.locator('.lx-hero').evaluate(el => getComputedStyle(el, '::before').transform), resting);
    const after = await page.locator('.rh-title-text').boundingBox();
    for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(before[key] - after[key]) < 1, 'foreground stays still');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.mouse.move(10, 20);
    await page.waitForTimeout(100);
    const paused = await motionState(page);
    await page.waitForTimeout(400);
    state = await motionState(page);
    assert.ok(state.every((a, i) => a.state === 'paused' && Math.abs(a.time - paused[i].time) < 1), 'leaving freezes the current phase');
    await page.mouse.move(800, 400);
    await page.waitForTimeout(200);
    assert.ok((await motionState(page)).every((a, i) => a.time > paused[i].time), 're-entry resumes instead of restarting');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal((await motionState(page)).length, 0, 'reduced motion removes the animations');
    await page.locator('.lx-hero a[href="#explore"]').click();
    assert.equal(new URL(page.url()).hash, '#explore');
    assert.deepEqual(errors, []);
    await context.close();
  }
  const touch = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'no-preference' });
  const page = await touch.newPage();
  await page.goto(base);
  assert.equal((await motionState(page)).length, 0, 'touch devices retain the static halo');
  await touch.close();
  console.log('Hero motion checks passed: hover/play, leave/pause, smooth resume, transform/opacity-only keyframes, stable content, reduced motion, touch fallback and Explore navigation.');
} finally {
  await browser.close();
}
