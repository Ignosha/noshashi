import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const output = '/tmp/noshashi-globe-validation', origin=process.env.NOSHASHI_TEST_ORIGIN||'http://localhost:4389';
await mkdir(output, { recursive: true });
const results = [];
const check = (name, ok) => { results.push({ name, passed: !!ok }); if (!ok) throw new Error(name); };
const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage'] });
try {
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let reads=0,direct=0,mode='fresh',seq=123456;
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(!url.href.startsWith(origin+'/')){if(/xrplcluster|s[12]\.ripple|xrpl\.ws|xrpl\.link|rpc\.ankr/.test(url.hostname))direct++;return r.abort();}
    if(url.pathname==='/api/ledger-summary'){
      reads++;const now=await page.evaluate(()=>Date.now());
      const body=mode==='unavailable'?{schema:'noshashi-ledger-summary-v1',network:'XRPL',status:'unavailable'}:
        {schema:'noshashi-ledger-summary-v1',network:'XRPL',status:'sampled',source:'Ankr XRPL',ledgerIndex:seq,transactionCount:21,closedAt:now-(mode==='stale'?90000:4000),sampledAt:now};
      return r.fulfill({status:mode==='unavailable'?503:200,contentType:'application/json',body:JSON.stringify(body)});
    }
    if(url.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'{}'});
    return r.continue();
  });
  await page.clock.install({time:new Date()});
  await page.goto(origin+'/intelligence/');
  await page.locator('[data-ledger-globe]').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelector('[data-globe-sequence]').textContent==='#123,456');
  check('Sample index, count, age and source visible',await page.locator('[data-globe-count]').textContent()==='21'&&(await page.locator('[data-globe-time]').textContent()).includes('Ankr XRPL')&&(await page.locator('[data-globe-age]').textContent()).includes('s ago'));
  check('One-source/cache limitation visible',(await page.locator('[data-globe-status]').textContent()).includes('one configured source')&&(await page.locator('[data-globe-status]').textContent()).includes('may be cached'));
  check('Rapid refresh disabled',await page.locator('[data-globe-refresh]').isDisabled()&&reads===1);
  const paths=page.locator('[data-globe-meridians] path').first();
  const first=await paths.getAttribute('d');await page.clock.runFor(200);
  check('Meridians animate',first!==await paths.getAttribute('d'));
  await page.locator('[data-globe-motion]').click();
  const stopped=await paths.getAttribute('d');await page.clock.runFor(200);
  check('Pause stops geometry and is accessible',stopped===await paths.getAttribute('d')&&await page.locator('[data-globe-motion]').getAttribute('aria-pressed')==='true');
  await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.querySelector('[data-globe-motion]').disabled);
  check('Reduced motion respected',await page.locator('[data-globe-motion]').isDisabled());
  seq++;await page.clock.fastForward(31000);
  await page.waitForFunction(()=>document.querySelector('[data-globe-sequence]').textContent==='#123,457');
  check('Advancing sample updates actual index',await page.locator('[data-globe-count]').textContent()==='21');
  mode='stale';await page.clock.fastForward(31000);
  await page.waitForFunction(()=>document.querySelector('[data-ledger-globe]').dataset.reading==='stale');
  check('Stale sample clears numerical claims',await page.locator('[data-globe-sequence]').textContent()==='Not read'&&await page.locator('[data-globe-count]').textContent()==='Unavailable');
  await page.screenshot({path:output+'/desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});mode='fresh';seq++;
  await page.goto(origin+'/pricing/');
  await page.waitForFunction(()=>document.querySelector('#tele-ledger').textContent==='123,458');
  check('Mobile pricing actual sample and source',await page.locator('#tele-source').textContent()==='Ankr XRPL · sampled');
  mode='unavailable';await page.clock.fastForward(31000);
  await page.waitForFunction(()=>document.querySelector('#tele-ledger').textContent==='—');
  check('Pricing outage clears live styling',!(await page.locator('#tele-ledger').getAttribute('class')).includes('live'));
  await page.screenshot({path:output+'/mobile.png',fullPage:true});
  check('No direct public ledger requests',direct===0);
  check('No browser runtime errors',errors.length===0);
}finally{
 await browser.close();
 await writeFile(output+'/results.json',JSON.stringify({scope:'Local synthetic ledger fixture, not live production evidence.',results},null,2));
}
console.log(results.length+' globe and pricing browser checks passed.');
