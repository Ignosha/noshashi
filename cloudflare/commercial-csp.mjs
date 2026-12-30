/** Commercial site clients must not connect directly to community mainnet
 * nodes. Signed provider URLs always stay server-side. Educational testnet
 * connections stay subject to their own terms; not a way to read mainnet. */
const communityMainnet = /^(?:https?|wss?):\/\/(?:xrplcluster\.com|xrpl\.ws|xrpl\.link|s[12]\.ripple\.com|honeycluster\.io|horizon\.stellar\.org)(?::\d+)?\/?$/i;
export function commercialCsp(value) {
  return value.split(";").map(part => {
    const words = part.trim().split(/\s+/);
    if (words[0] !== "connect-src") return part.trim();
    return words.filter(word => !communityMainnet.test(word)).join(" ");
  }).join("; ");
}
