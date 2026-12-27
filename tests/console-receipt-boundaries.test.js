import { readFileSync } from "node:fs";
import { createHash, webcrypto } from "node:crypto";
import { runInNewContext, Script } from "node:vm";
import { describe, it, expect } from "vitest";

const source = readFileSync("site/assets/console.js", "utf8");
const start = source.indexOf("  function canonical(value)");
const end = source.indexOf("  /* ── NOSH-X", start);
const fetchStart = source.indexOf("  function consoleApiFetch(");
const fetchEnd = source.indexOf("  function run(e)", fetchStart);
const digest = text => createHash("sha256").update(text).digest("hex");
const receipt = text => ({algorithm:"SHA-256",digest:digest(text)});

function harness({ crypto = webcrypto, fetch = () => Promise.reject(Error("unexpected fetch")) } = {}) {
  function el(tag, cls, text) {
    return { tag, textContent: text || "", children: [], attrs: {}, value: "",
      setAttribute(k,v) { this.attrs[k]=v; }, removeAttribute(k) { delete this.attrs[k]; },
      appendChild(node) { this.children.push(node); return node; },
      addEventListener(k, fn) { this[k] = fn; } };
  }
  const win = {crypto, location:{origin:"https://preview.noshashi.app"}};
  const ctx = {window:win,crypto,URL,TextEncoder,Uint8Array,fetch,el,Promise};
  if (start < 0 || end < 0 || fetchStart < 0 || fetchEnd < 0) throw Error("Console functions missing");
  new Script(source);
  runInNewContext(source.slice(start,end) + "\n" + source.slice(fetchStart,fetchEnd), ctx);
  return { ...ctx, el };
}

describe("browser console receipt and credential boundary", () => {
  it("matches complete canonical content, rejects changed content and prototype-key injection",async () => {
    const ctx = harness();
    const original = {amount:5,receipt:receipt('{"amount":5}')};
    expect(await ctx.verifyReceipt(original)).toBe(true);
    expect(await ctx.verifyReceipt({...original,amount:6})).toBe(false);
    const injected = JSON.parse(JSON.stringify(original).replace(/}$/,',"__proto__":{"changed":true}}'));
    expect(await ctx.verifyReceipt(injected)).toBe(false);
    injected.receipt=receipt('{"__proto__":{"changed":true},"amount":5}');
    expect(await ctx.verifyReceipt(injected)).toBe(true);
  });
  it("rejects malformed digests and distinguishes unavailable hashing from mismatch",async () => {
    const original = {amount:5,receipt:receipt('{"amount":5}')};
    expect(await harness().verifyReceipt({...original,receipt:{algorithm:"SHA-256",digest:"garbage"}})).toBe(false);
    expect(await harness({crypto:null}).verifyReceipt(original)).toBe(null);
    expect(await harness({crypto:{subtle:{digest:()=>Promise.reject(Error("unavailable"))}}}).verifyReceipt(original)).toBe(null);
  });
  it("labels a matching self-computed digest as consistency, not proof of origin",async () => {
    const expected = digest('{"amount":5}');
    const bytes = Uint8Array.from(Buffer.from(expected,"hex")).buffer;
    const ctx=harness({crypto:{subtle:{digest:()=>Promise.resolve(bytes)}}});
    const root=ctx.el("div");
    ctx.renderVerify(root);
    const ta=root.children[1], button=root.children[2].children[0], status=root.children[3];
    ta.value=JSON.stringify({amount:5,receipt:receipt('{"amount":5}')});
    button.click();
    await new Promise(resolve=>setImmediate(resolve));
    expect(status.textContent).toContain("does not establish who issued it");
    expect(status.textContent).toContain("separately trusted digest");
    expect(source).not.toContain("Genuine and unaltered");
  });
  it("never displays a stale matching result after a newer invalid input",async () => {
    let unblock;
    const expected = digest('{"amount":5}');
    const bytes = Uint8Array.from(Buffer.from(expected,"hex")).buffer;
    const ctx=harness({crypto:{subtle:{digest:()=>new Promise(resolve=>{unblock=resolve;})}}});
    const root=ctx.el("div"); ctx.renderVerify(root);
    const ta=root.children[1], button=root.children[2].children[0], status=root.children[3];
    ta.value=JSON.stringify({amount:5,receipt:receipt('{"amount":5}')}); button.click();
    ta.value="!"; button.click(); unblock(bytes);
    await new Promise(resolve=>setImmediate(resolve));
    expect(status.textContent).toBe("That is not valid JSON.");
  });
  it("restricts paid key requests to same-origin API paths and disallows following redirects",async () => {
    const calls=[];
    const ctx=harness({fetch:(url,init)=>{calls.push({url,init});return Promise.resolve({ok:true});}});
    const init={headers:{Authorization:"Bearer synthetic-test-only"}};
    await ctx.consoleApiFetch("/api/v1/rippling",init);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://preview.noshashi.app/api/v1/rippling");
    expect(calls[0].init.redirect).toBe("error");
    expect(calls[0].init.mode).toBe("same-origin");
    expect(calls[0].init.headers.Authorization).toBe("Bearer synthetic-test-only");
    for (const path of ["https://outside.invalid/api/test","//outside.invalid/api/test","/other","/api/../outside"]) {
      await expect(ctx.consoleApiFetch(path,init)).rejects.toThrow();
    }
    expect(calls).toHaveLength(1);
  });
});
