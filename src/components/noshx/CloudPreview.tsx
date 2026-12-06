import { useEffect, useId, useRef, useState } from "react";
import { explainCase, type CloudCase } from "../../../site/assets/noshx-cloud.mjs";

/** Deliberately independent of active cases, chats, providers and wallets. */
export function CloudPreview() {
  const id = useId();
  const token = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [example, setExample] = useState<CloudCase>("duplicate");
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState("");
  useEffect(() => () => request.current?.abort(), []);

  async function run() {
    if (request.current) return;
    const access = token.current?.value.trim() ?? "";
    if (token.current) token.current.value = "";
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setOutput("");
    const reply = await explainCase(example, "operator", access, { signal: controller.signal });
    if (controller.signal.aborted) return;
    request.current = null;
    setBusy(false);
    setOutput((reply.mode === "hosted" ? "Cloud preview: " :
      access ? "Cloud preview unavailable. Built-in explanation: " : "Built-in explanation: ") + reply.text);
  }

  return (
    <details className="noshx-cloud-preview border border-border px-3 py-2 text-xs">
      <summary>NOSHX · Cloud explanation preview</summary>
      <div className="mt-2 space-y-2">
        <p>Try a sample deposit. Neither the current review nor chat is sent. Live checks do not use or wait for this service.</p>
        <label htmlFor={id + "-case"}>Sample</label>{" "}
        <select className="border border-border bg-background text-foreground" id={id + "-case"} value={example} disabled={busy}
          onChange={event => { setExample(event.target.value as CloudCase); setOutput(""); }}>
          <option value="duplicate">Duplicate credit</option><option value="unknown">Credit unknown</option>
          <option value="once">Credited once</option><option value="mismatch">Mismatch</option>
          <option value="unmatched">No matching credit</option>
        </select>
        <div><label htmlFor={id}>Cloud preview token (optional)</label>{" "}
          <input className="border border-border bg-background text-foreground" id={id} ref={token} type="password" maxLength={128}
            autoComplete="off" placeholder="Never enter a wallet key" /></div>
        <button className="border border-border px-2 py-1" type="button" disabled={busy} onClick={() => { void run(); }}>
          {busy ? "Preparing…" : "Explain sample"}
        </button>
        <p role="status">{output}</p>
      </div>
    </details>
  );
}
