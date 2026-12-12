export const STELLAR_USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
export const MAX_STELLAR_AMOUNT = 9223372036854775807n;
const MAX_UINT64 = 18446744073709551615n;

export function stellarAmountUnits(value) {
  if (typeof value !== "string" || !/^\d{1,12}(?:\.\d{1,7})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 10000000n + BigInt(fraction.padEnd(7, "0"));
}

export function isStellarUint64(value) {
  return typeof value === "string" && /^(0|[1-9]\d{0,19})$/.test(value) && BigInt(value) <= MAX_UINT64;
}
