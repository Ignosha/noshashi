// Browser checks exercise the real Console dispatcher; no financial responses are fabricated.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
try {
  const page = await browser.newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto((process.env.PREVIEW_BASE || 'http://127.0.0.1:4330')+'/console/');
  const input=page.locator('#cx-terminal-input'), output=page.locator('#cx-terminal-output');
  async function command(s){await input.fill(s);await input.press('Enter');}
  await page.locator('#cx-mode-terminal').click();
  await command('help'); assert.match(await output.innerText(),/not a system shell/);
  await command('tools'); assert.match(await output.innerText(),/rippling/);
  await command('open rippling'); await command('example');
  const original=await page.locator('#cx-f-account').inputValue(); assert.match(original,/^r/);
  await command('open preflight'); await command('open rippling');
  assert.equal(await page.locator('#cx-f-account').inputValue(),original,'Public inputs survive switching');
  await command('set account invalid'); await command('run');
  assert.match(await output.innerText(),/valid XRPL address/);
  const requests=[]; page.on('request',r=>{if(r.url().includes('/api/'))requests.push(r.url());});
  await command('curl https://example.com'); await command('set account seed private');
  await command('set account nsh_live_test_only_rejected');
  await command('<img src=x onerror=alert(1)>');
  assert.match(await output.innerText(),/Credential-like input rejected/);
  assert.equal(await output.locator('img').count(),0); assert.equal(requests.length,0,'Unsupported/credential commands cannot issue requests');
  assert.doesNotMatch(await output.innerText(),/set account seed private|nsh_live_test_only_rejected/);
  await command('clear'); assert.equal(await output.innerText(),'');
  await command('report'); assert.match(await output.innerText(),/No response recorded/);
  // Explicit transport-error fixture, never a fabricated financial finding.
  let release;
  const gate = new Promise(resolve => { release=resolve; });
  await page.route('**/api/v1/rippling?*', async route => {
    await gate;
    await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Test transport unavailable'})});
  });
  await command('open rippling'); await command('example');
  await command('run');
  const completed=page.waitForResponse(r=>r.url().includes('/api/v1/rippling?'));
  await command('open preflight');
  release(); await completed;
  await page.waitForFunction(()=>!document.getElementById('cx-run').disabled);
  assert.equal(await page.locator('#cx-out').isVisible(),false,'Late response must not appear under another tool');
  await command('open rippling'); await command('report');
  assert.match(await output.innerText(),/Test transport unavailable/,'Result belongs to requested workspace');
  await command('gui'); assert.equal(await page.locator('#cx-gui-panel').isVisible(),true);
  await page.locator('#cx-mode-gui').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#cx-mode-terminal').getAttribute('aria-selected'),'true');
  await page.locator('#cx-close-space').click();
  assert.equal(await page.locator('#cx-open-spaces [aria-current=true]').count(),1);
  assert.deepEqual(errors,[]);
  console.log('Console workstation: restricted commands, real tool inputs, validation, workspace state, keyboard tabs, safe text and no arbitrary requests passed.');
} finally {await browser.close();}
