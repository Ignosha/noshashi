/*
 * The owner's switch for self-serve card checkout on the website.
 *
 * Off unless SELF_SERVE_CHECKOUT is exactly "true". While it is off, the
 * website opens no Stripe Checkout session for Pro, the Ledger Evidence
 * Report, Verified Issuer or Issuer Watch. Buyers request access instead
 * and are sent a Stripe Payment Link or invoice (docs/BILLING.md).
 *
 * Unaffected: pilot orders (invoice-based, behind PILOT_ORDERS_LIVE), the
 * Rippling and Stablecoin Desk card checkouts (behind their own flags),
 * key claims for subscriptions already paid, and the Stripe webhook, which
 * still provisions a purchase made through a Payment Link.
 *
 * To turn checkout back on: set SELF_SERVE_CHECKOUT=true in the Vercel
 * project's environment and redeploy.
 */

export const REQUEST_ACCESS_URL = "https://www.noshashi.app/contact/?topic=institutions";

export const CHECKOUT_PAUSED_MESSAGE =
  "Card checkout on this site is paused. " +
  `Request access at ${REQUEST_ACCESS_URL} and you will be sent a secure Stripe payment link or invoice.`;

export function selfServeCheckoutEnabled(env = process.env) {
  return env.SELF_SERVE_CHECKOUT === "true";
}
