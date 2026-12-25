/** A review CSV from the existing browser evidence bundle. No new ledger calls,
 * no scores. Keep one row per observed field/check and an explicit error row.
 * Self-contained so the build can embed identical source in the browser. */
export function evidenceCsv(evidence) {
  const header = ["kind", "subject", "request", "ledger_index", "ledger_hash", "close_time", "status", "field", "value", "unit", "detail", "sources_sha256"];
  const rows = [header];
  for (const s of evidence.sources ?? []) {
    const r = s.reply ?? {};
    const prefix = [s.kind, s.subject, s.request, r.ledgerIndex ?? r.ledger?.index ?? r.ledger_index, r.ledger?.hash ?? r.ledger_hash, r.ledger?.close_time ?? r.close_time];
    const add = (status, field, value, unit = "", detail = "") => rows.push([...prefix, status, field, value, unit, detail, evidence.sources_sha256]);
    const observed = (field, value, unit = "", detail = "") => add(value === null || value === undefined ? "NOT_MEASURED" : "OBSERVED", field, value, unit, detail);
    if (s.error || !s.reply) { add("NOT_READ", "source", "", "", s.error ?? "Missing source reply"); continue; }
    if (s.kind === "issuer") {
      if (!r.checks?.length) add("NOT_MEASURED", "checks", "", "", "No issuer checks were returned");
      for (const c of r.checks ?? []) {
        const status = c.state === "NOT_APPLICABLE" ? "NOT_APPLICABLE" : c.state === "INSUFFICIENT_DATA" || typeof c.passed !== "boolean" ? "NOT_MEASURED" : c.passed ? "HOLDS" : "FINDING";
        add(status, c.id ?? c.label, "", "", c.detail);
      }
      observed("authority_digest", r.digest, "SHA-256", r.disclaimer);
    } else if (s.kind === "treasury") {
      for (const w of r.wallets ?? []) {
        if (!w.found) { add("NOT_FOUND", w.address, "", "", "No wallet at selected ledger"); continue; }
        for (const key of ["balance_xrp", "reserve_xrp", "available_xrp"]) observed(`${w.address}.${key}`, w[key], "XRP");
        observed(`${w.address}.keys_needed`, w.control?.readable ? w.control.keys_needed : null, "keys", w.control?.summary);
      }
      for (const b of r.books ?? []) {
        observed(`${b.currency}.${b.issuer}.funded_share`, b.sell?.funded_share, "ratio", "At most 100 observed offers per side, chosen band; no AMM depth added");
        observed(`${b.currency}.${b.issuer}.capacity_xrp`, b.sell?.capacity_xrp, "XRP", "At most 100 observed offers per side, chosen band; no AMM depth added");
      }
    } else if (s.kind === "book") {
      for (const side of ["bid", "ask"]) {
        observed(`${side}.quoted`, r.quoted?.[side], r.currency ?? "asset units", r.disclosures?.join(" "));
        observed(`${side}.fillable`, r.fillable?.[side], r.currency ?? "asset units", r.disclosures?.join(" "));
        observed(`${side}.fillable_ratio`, r.fillable_ratio?.[side], "ratio");
        observed(`${side}.offers_read`, r.offers_read?.[side], "offers");
      }
      observed("reference_mid", r.reference?.mid, "XRP per asset unit");
    } else add("NOT_MEASURED", "summary", "", "", "See original source in the JSON bundle");
  }
  const cell = value => {
    let text = String(value ?? "");
    // A text field supplied by an external node/HTTP error can otherwise
    // become a formula when opened by a spreadsheet. Numeric values stay numeric.
    if (typeof value !== "number" && (/^[\s\p{Cf}]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text))) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  return rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
