// Browser checks exercise the real Console dispatcher; no financial responses are fabricated.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.PREVIEW_BASE || 'http://127.0.0.1:4330';
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
try {
  const page = await browser.newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base + '/console/');
  assert.equal(await page.locator('#desk-welcome').isVisible(),true);
  assert.equal(new URL(page.url()).hash,'');

  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('radio',{name:'Ledger grid'}).check();
  await page.reload();
  assert.equal(await page.locator('#ledger-desktop').getAttribute('data-wallpaper'),'grid');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.locator('#desk-wallpaper-file').setInputFiles(new URL('../site/assets/ledger-mark-180.png',import.meta.url).pathname);
  await page.getByText('Wallpaper updated.',{exact:true}).waitFor();
  assert.equal(await page.locator('#ledger-desktop').getAttribute('data-wallpaper'),'custom');
  await page.getByRole('radio',{name:'Ledger seal'}).check();
  await page.getByRole('button',{name:'Close Settings'}).click();

  await page.getByRole('button',{name:'Browser',exact:true}).click();
  await page.getByRole('button',{name:'API reference',exact:true}).click();
  await page.waitForFunction(() => document.getElementById('desk-reader').textContent.trim().length > 50);
  const address = page.getByRole('textbox',{name:'Page address'});
  await address.fill('javascript:alert(1)');
  await address.press('Enter');
  assert.equal(await page.getByRole('link',{name:'Open full page'}).isVisible(),false);
  await address.fill('https://xrpl.org/');
  await address.press('Enter');
  assert.equal(await page.getByRole('link',{name:'Open full page'}).getAttribute('href'),'https://xrpl.org/');
  await page.getByRole('button',{name:'Maximize Browser'}).click();
  assert.equal(await page.getByRole('button',{name:'Restore Browser'}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Restore Browser'}).click();
  const position = await page.locator('#desk-browser').boundingBox();
  await page.mouse.move(position.x + 100,position.y + 20);
  await page.mouse.down();
  await page.mouse.move(position.x + 135,position.y + 35);
  await page.mouse.up();
  assert.ok((await page.locator('#desk-browser').boundingBox()).x > position.x);
  await page.getByRole('button',{name:'Close Browser'}).click();
  assert.equal(await page.locator('#desk-browser').isVisible(),false);

  // Stub the assistant service to test wiring and confirm it receives no API key.
  await page.route('**/api/support-chat', async route => {
    assert.equal(route.request().headers().authorization,undefined);
    await route.fulfill({json:{reply:'Test reference answer.',grounded:true,mode:'reference'}});
  });
  await page.getByRole('button',{name:'NOSH-X',exact:true}).click();
  await page.getByRole('button',{name:'What is a partial payment?',exact:true}).click();
  await page.getByText('Test reference answer.').waitFor();
  await page.getByRole('button',{name:'Close NOSH-X'}).click();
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
  await page.locator('#cx-mode-terminal').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#cx-mode-terminal').getAttribute('data-state'),'active');
  await page.getByRole('button',{name:'Minimize Terminal'}).click();
  assert.equal(await page.locator('#cx-mode-gui').getAttribute('data-state'),'active');
  assert.equal(await page.locator('#cx-mode-terminal').getAttribute('data-state'),'minimized');
  await page.locator('#cx-close-space').click();
  assert.equal(await page.locator('#cx-open-spaces [aria-current=true]').count(),1);
  await page.setViewportSize({width:390,height:844});
  await page.goto(base + '/console/');
  const dock = await page.getByRole('navigation',{name:'Desktop applications'}).boundingBox();
  assert.ok(dock.y + dock.height <= 844,'App dock fits in the first mobile viewport');
  await page.goto(base + '/console/#intent');
  await page.getByRole('heading',{name:'Did this payment match what we expected?'}).waitFor();
  await page.getByRole('button',{name:'Browser',exact:true}).click();
  assert.equal(await page.locator('#desk-tools').isVisible(),false);
  await page.getByRole('button',{name:'Close Browser'}).click();
  assert.equal(await page.locator('#desk-tools').isVisible(),true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log('Desktop, browser reader, wallpaper, NOSH-X and mobile deep links passed. Console workstation: restricted commands, real tool inputs, validation, workspace state, keyboard tabs, safe text and no arbitrary requests passed.');
} finally {await browser.close();}
