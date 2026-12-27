# Billing: Payment Links and invoices

Self-serve card checkout on the website is **off**. Buyers click
**Request Pro access** (or contact sales), and the owner sends them a Stripe
Payment Link or an invoice. Stripe takes the payment, the
`noshashi-stripe-webhook` Edge Function grants access, and Stripe pays out
to the bank account on its own schedule.

## The switch

| Setting | Effect |
|---|---|
| `SELF_SERVE_CHECKOUT` unset or anything but `true` (default) | `/api/create-checkout-session` opens no Stripe session for Pro, the Ledger Evidence Report, Verified Issuer or Issuer Watch. It answers 503 `checkout_paused` with a link to request access. `/api/stripe-status` reports `selfServeCheckout: false`. |
| `SELF_SERVE_CHECKOUT=true` in the Vercel project | Card checkout works as before. Also restore the Pro card's checkout form on `site/pricing/index.html` from git history. |

Not affected by the switch: pilot orders (`PILOT_ORDERS_LIVE`), the
Rippling and Stablecoin Desk card checkouts (their own flags), key claims
for subscriptions already paid, and the webhook.

Code: `api/_lib/checkout-switch.js`.

## Pro, by Payment Link (access is automatic)

Create the link once in the Stripe Dashboard, then send the same link to
every Pro buyer.

1. **Payment Links → New.** Choose the existing Pro price, $749 per month
   (`price_1U6U1eGSxPXLjUKIGnORqp43`), or the annual price
   (`price_1UHV60GSxPXLjUKIytehVDNd`).
2. Turn on **Let customers adjust quantity** (1 to 500). One unit is one seat.
3. If the form offers metadata, add `tier` = `desk`. If it does not, skip
   it: a purchase with no tier is granted Pro (`desk`) by default.
4. After payment, send customers to `https://www.noshashi.app/billing/success/`.
5. Create the link and copy it.

When the buyer pays, the webhook looks up a NOSHASHI account with the
email they paid with. If none exists it sends them an invite. It then
grants Pro (`desk`) for the seats they paid for. **Tell the buyer to pay
with the email address they want to sign in with.**

## Institutional and higher, by Payment Link (access is automatic)

Same steps as Pro, with the contract price and the matching metadata:

| Plan | Metadata `tier` |
|---|---|
| Institutional | `institution` |
| Enterprise | `enterprise` |
| Strategic | `strategic` |

These links **must** carry the `tier` metadata; without it the buyer is
granted Pro. If the Dashboard form has no metadata field, use the invoice
route below for these plans instead. A tier the webhook does not know
falls back to the free tier, so spell it exactly as above.

## By invoice (for buyers who need net terms)

Access is automatic here too, but it needs the buyer's account id.

1. Ask the buyer to create a free NOSHASHI account first.
2. Find their user id in Supabase: **Authentication → Users**, search by
   email, copy the UID.
3. In Stripe: **Customers → the customer → Create subscription**. Choose
   the price, set **Payment** to *Email invoice to the customer*, and
   pick the due date.
4. Under **Metadata**, add `account_id` = the UID and `tier` = the plan
   (table above).

The webhook grants the tier while the subscription is active and removes
it when it is not. An invoiced subscription is active from the day it is
created, before the invoice is paid; if the invoice goes overdue, Stripe
marks it past due and access is removed.

## Reports and alerts are not automatic by link

The Ledger Evidence Report, Verified Issuer and Issuer Watch need scope
(issuers, wallets, books) that a Payment Link cannot carry. While the
switch is off, invoice them in Stripe and produce the report by hand, or
turn the switch on.

## Before the first sale, check once in Stripe

- **Developers → Webhooks** has a live-mode endpoint pointing at the
  `noshashi-stripe-webhook` Edge Function, sending
  `checkout.session.completed`, `customer.subscription.created`,
  `customer.subscription.updated`, `customer.subscription.deleted`,
  `invoice.paid` and `invoice.payment_failed`.
- **Settings → Payouts** has the bank account added and an automatic
  payout schedule.
- A real end-to-end purchase has been made once (a friend, or your own
  second email) and the buyer's access turned on.
