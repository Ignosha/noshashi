import { useState } from "react";
import { verifyControlArchiveFiles, type ControlName } from "@/lib/desk/control-archive.mjs";

const CONTROL_LABELS: Record<ControlName, string> = {
  requireDestinationTag: "Destination requires a tag",
  destinationDepositAuth: "Destination uses deposit authorization",
  issuerGlobalFreeze: "Issuer global freeze",
  issuerRequireAuth: "Issuer requires authorization",
  issuerAllowClawback: "Issuer can claw back tokens",
  trustLineAuthorized: "Trust line authorized by issuer",
  trustLineFrozen: "Trust line frozen by issuer",
  issuerDeepFrozen: "Trust line deep-frozen by issuer",
  holderDeepFrozen: "Trust line deep-frozen by holder",
};

export function ControlArchiveReview() {
  const [archive, setArchive] = useState<File>();
  const [key, setKey] = useState<File>();
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof verifyControlArchiveFiles>>>();

  return (
    <details className="rounded border border-border p-3 text-xs">
      <summary className="cursor-pointer">Verify an XRPL control archive</summary>
      <p className="my-2 text-muted-foreground">
        Files stay on this device. Use a public key obtained separately from a trusted source.
        This check covers archived evidence signatures. Case approval is separate.
      </p>
      <div className="grid gap-2">
        <label>Evidence archive <input type="file" accept=".json" disabled={running}
          onChange={(event) => { setArchive(event.target.files?.[0]); setResult(undefined); }} /></label>
        <label>Trusted Ed25519 public key <input type="file" accept=".pem" disabled={running}
          onChange={(event) => { setKey(event.target.files?.[0]); setResult(undefined); }} /></label>
        <button type="button" className="w-fit rounded border border-border px-2 py-1 disabled:opacity-50"
          disabled={running || !archive || !key}
          onClick={async () => {
            if (!archive || !key) return;
            setRunning(true);
            setResult(undefined);
            try { setResult(await verifyControlArchiveFiles(archive, key)); }
            finally { setRunning(false); }
          }}>
          {running ? "Checking signatures…" : "Verify archive"}
        </button>
      </div>
      <div role="status" className="mt-2 break-all">
        {result === null && "Archive unverified. Check the files, trusted key, and browser Ed25519 support."}
        {result && <>
          <p>Archive signatures verified against the supplied key</p>
          <p>Transaction {result.transactionHash} · Ledger {result.ledgerIndex}</p>
          <p>Signer fingerprint {result.keyId}</p>
          <p className="mt-2">Settings recorded at that ledger. They may have changed since.</p>
          <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
            {(Object.keys(CONTROL_LABELS) as ControlName[]).map((name) => (
              <div key={name} className="contents">
                <dt>{CONTROL_LABELS[name]}</dt>
                <dd>{result.controls[name] === null ? "Not recorded" : result.controls[name] ? "Yes" : "No"}</dd>
              </div>
            ))}
          </dl>
        </>}
      </div>
    </details>
  );
}
