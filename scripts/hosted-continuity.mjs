/** Adapt the operator script for the hosted rehearsal without altering the
 * downloadable, loopback evaluation package. Never use public RPC or a
 * local credit connector in the hosted artifact. Fail if source drifts. */
export function hostedContinuityScript(script) {
  const start=script.indexOf("  function lookup(url, hash) {");
  const end=script.indexOf("  box.value = pretty(sample);",start);
  const endpoint='  var endpoints = ["wss://s1.ripple.com", "wss://s2.ripple.com"];\n';
  const watch='  el("watch").onchange = function () { clearInterval(timer); if (el("watch").checked) { verify(); timer = setInterval(verify, 60000); } };';
  if(start<0||end<start||!script.includes(endpoint)||!script.includes(watch))throw new Error("Operator script changed; review hosted adaptation.");
  const gate=`  // Hosted paired verification requires two independently authorized ledger
  // providers. No data is sent by this availability check.
  function verify() {
    invalidate();
    out.textContent = "HOLD / UNKNOWN — Paired verification is unavailable until two independently authorized Mainnet sources are configured. No transaction hash or credit export was sent. Do not resend on this evidence alone. For separate single-source evidence, use the payment receipt; local supplied-record rehearsal is still available.";
  }

`;
  const result=(script.slice(0,start)+gate+script.slice(end)).replace(endpoint,"")
    .replace(watch,'  el("watch").disabled = true; el("connected").disabled = true;');
  if(/new WebSocket|\/credits\//.test(result))throw new Error("Hosted script still contains an external lookup.");
  return result;
}
