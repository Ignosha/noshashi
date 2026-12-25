import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/tools.js';
import { RIPPLE_EPOCH } from '../api/_lib/treasury.js';
import { evidenceCsv } from '../api/_lib/report-export.js';
import { bookSnapshotError } from '../supabase/functions/_shared/bookSnapshot.js';
import { findings, reportModel } from '../supabase/functions/_shared/evidenceReport.ts';

const issuer = 'rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B';
const first = 32570, latest = 82570, selected = first + 21599;
const fixture = JSON.parse(readFileSync(new URL('../src/lib/desk/__tests__/fixtures/book-usd-bitstamp-107312802.json', import.meta.url), 'utf8'));
const closeTime = i => Date.parse('2026-01-02T00:00:00Z') / 1000 - RIPPLE_EPOCH + (i - first) * 4;
const hash = i => i.toString(16).padStart(64, '0').toUpperCase();
function mock(change = r => r) {
  const fetch = vi.fn(async (_, opts) => {
    const {method, params: [p]} = JSON.parse(opts.body);
    const i = p.ledger_index === 'validated' ? latest : p.ledger_index;
    const h = { validated: true, ledger_index: i, ledger_hash: hash(i) };
    const r = method === 'ledger' ? { ...h, ledger: { close_time: closeTime(i) } } : { ...h, offers: p.taker_gets.currency === 'XRP' ? fixture.bids : fixture.asks };
    return new Response(JSON.stringify({ result: change(r, method, p) }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
let caller = 0;
async function route(extra = '') {
  const res = { headers: {}, setHeader(k,v){this.headers[k]=v}, status(n){this.code=n;return this}, json(v){this.body=v;return this} };
  await handler({method:'GET',url:`/api/book?currency=USD&issuer=${issuer}${extra}`,headers:{'x-real-ip':`test-${++caller}`}},res);
  return res;
}
afterEach(() => vi.unstubAllGlobals());

describe('Historical book evidence through the shared public API', () => {
  it('selects an exact UTC day and returns observed per-price funded levels', async () => {
    const fetch=mock();
    const r=await route('&at=2026-01-02&format=levels');
    expect(r.code).toBe(200);
    expect(r.body).toMatchObject({date:'2026-01-02',ledger_index:selected,ledger_hash:hash(selected),close_time:'2026-01-02T23:59:56.000Z',offers_read:{bids:fixture.bids.length,asks:fixture.asks.length}});
    expect(r.body.price_levels.bids.length).toBeGreaterThan(0);
    expect(r.body.price_levels.bids.every(l=>l.quantity<=l.listedQuantity)).toBe(true);
    expect(r.body.price_level_scope).toContain('not a complete order book');
    expect(fetch.mock.calls.map(([,o])=>JSON.parse(o.body)).filter(x=>x.method==='book_offers').map(x=>x.params[0].ledger_index)).toEqual([selected,selected]);
    expect(bookSnapshotError(r.body,'USD',issuer,'2026-01-02')).toBeNull();
    const replay=await route(`&ledger=${selected}&format=raw`);
    expect(replay.code).toBe(200);
    expect(replay.body).toMatchObject({ledger_index:selected,ledger_hash:hash(selected),bids:fixture.bids,asks:fixture.asks});
  });
  it.each(['&at=2026-02-30','&at=2026-01-02&ledger=54321','&ledger=1e8','&format=wrong'])('rejects ambiguous or invalid input before reading: %s',async q=>{
    const fetch=mock(); expect((await route(q)).code).toBe(400); expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects unavailable past data and future dates without substituting a later ledger',async()=>{
    const fetch=mock();
    expect((await route('&at=2025-12-31')).code).toBe(404);
    expect((await route('&at=2026-12-31')).code).toBe(400);
    expect(fetch.mock.calls.every(([,o])=>JSON.parse(o.body).method==='ledger')).toBe(true);
  });
  it.each([{ledger_index:selected+1},{ledger_hash:'B'.repeat(64)},{validated:false},{offers:null},{offers:[{TakerGets:'1000',TakerPays:{currency:'EUR',issuer,value:'1'}}]}])('rejects inconsistent snapshot %j (including raw output)', async fields=>{
    mock((r,m)=>m==='book_offers'?{...r,...fields}:r);
    const result=await route(`&ledger=${selected}&format=raw`);
    expect(result.code).toBe(502);
    expect(result.headers['Cache-Control']).toBe('no-store');
    expect(result.body.bids).toBeUndefined();
  });
});

describe('Existing report export',()=>{
  const goodBook={ledger_index:selected,ledger_hash:hash(selected),close_time:'2026-01-02T23:59:56.000Z',date:'2026-01-02',currency:'USD',issuer,quoted:{bid:10,ask:0},fillable:{bid:2,ask:0},fillable_ratio:{bid:.2,ask:null},offers_read:{bids:1,asks:0},reference:{mid:null}};
  it('rejects a mismatched or malformed period response, rather than calling it historical',()=>{
    expect(bookSnapshotError(goodBook,'USD',issuer,'2026-01-02')).toBeNull();
    for (const patch of [{date:null},{close_time:'2026-01-03T00:00:00Z'},{ledger_hash:undefined},{issuer:'wrong'},{fillable:{bid:20,ask:0}},{quoted:undefined}]) expect(bookSnapshotError({...goodBook,...patch},'USD',issuer,'2026-01-02')).not.toBeNull();
  });
  it('retains source identity, provenance, missing status, actual zero and the digest; protects spreadsheet cells',()=>{
    const csv=evidenceCsv({sources_sha256:'A'.repeat(64),sources:[{kind:'book',subject:`USD.${issuer}`,request:'/api/book',reply:goodBook},{kind:'issuer',subject:issuer,request:'/api/authority',error:' =HYPERLINK("bad")'}]});
    expect(csv).toContain('"ledger_hash"'); expect(csv).toContain(hash(selected)); expect(csv).toContain('"OBSERVED","ask.fillable","0"'); expect(csv).toContain('"NOT_MEASURED","ask.fillable_ratio",""'); expect(csv).toContain('"NOT_READ","source"'); expect(csv).toContain(`"' =HYPERLINK(""bad"" )`.replace('"" )','"")')); expect(csv).toContain('A'.repeat(64));
  });
  it('does not turn inapplicable checks or an empty set into clearance',()=>{
    const sources=[{kind:'issuer',subject:issuer,reply:{ledgerIndex:latest,checks:[{id:'N',label:'Not relevant',state:'NOT_APPLICABLE',passed:false}]}}];
    expect(findings(sources)[0]).toContain('not a clearance');
    const model=reportModel({reference:'X',tier:'standard',organization:null,scope:{issuers:[issuer],wallets:[],books:[]},periodEnd:'2026-01-02',generatedAt:'2026-01-03T00:00:00Z',sources,digest:'A'.repeat(64)});
    expect(JSON.stringify(model)).toContain('issuer controls, MPTs and history are read separately');
    expect(JSON.stringify(model)).toContain('Not applicable');
  });
});
