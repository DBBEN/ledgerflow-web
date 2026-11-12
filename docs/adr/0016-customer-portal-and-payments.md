# 0016. Customer portal by private link; pluggable payment gateways

- Status: Accepted; the payment gateway part is superseded by [0017](0017-payment-methods-and-reported-payments.md) (2026-11-12)
- Date: 2026-10-29

## Context
Customers should see what they owe, download invoices and pay online without an account in
LedgerFlow. Philippine SMEs are paid through GCash, Maya, cards and QR Ph, usually through a local
gateway (PayMongo, Xendit, Dragonpay); some will want another provider later. The database
denies `anon` everything (a pgTAP test enforces it) and every write goes through RPCs that check
a member's permission.

## Decision
- **A private link per customer.** `customer_portal_links` stores the SHA-256 of a random token
  (as invitations do); the link is shown once when created; creating a new one or turning it off
  revokes the old one. Anyone with the link sees that customer's posted invoices and credits.
- **No anonymous database access.** Portal pages, the portal PDF route and payment webhooks run on
  the Next.js server and call `portal_*` / payment functions granted to `service_role` only,
  through the `server-only` admin client. Each function checks the token (or the call comes from a
  verified webhook), so the secret in the URL is the only key, and `anon` still executes nothing.
- **Gateways behind one interface** (`src/lib/payments`): `createCheckout` (a hosted checkout for
  an amount) and `parseWebhook` (verify and read the outcome). Built: **PayMongo** (Checkout
  Sessions; GCash, Maya, cards, QR Ph; PHP; HMAC-verified webhook) and a **test gateway** (a
  checkout page inside the portal, for development and end-to-end tests; off in production unless
  `PAYMENTS_TEST_MODE=1`). A provider is available when its environment variables are set.
- **Payment intents.** Paying creates a `payment_intents` row for the invoice's open balance and
  currency, then the gateway checkout. The paid event (`record_gateway_payment`) records a customer
  payment through `save_customer_payment` into the account chosen in Settings › Online payments,
  acting as the member who saved those settings (as recurring schedules do, ADR-0014). Repeated
  events change nothing; an amount that differs from the intent, or a payment the books refuse
  (closed period, missing exchange rate), is kept as "paid, not recorded" with the reason, for
  someone to record by hand.
- Gateway fees are not booked here: payments go to Undeposited Funds (suggested) and the payout,
  net of fees, is matched when the bank statement is reviewed (the fee is recorded then).

## Consequences
- Adding Xendit, Dragonpay or Stripe is one file implementing the interface plus env variables.
- The service role is now used by three server-only entry points (cron, portal, webhooks), each
  calling only functions granted to `service_role` that check their own secret.
- A leaked link exposes one customer's invoices until it is replaced or turned off; links carry no
  rights to change anything except starting a payment.

## Alternatives considered
- Customer accounts (Supabase Auth users for customers): more friction for a small business's
  clients and a second kind of user in every RLS policy.
- `anon`-callable RPCs with the token: workable, but breaks the "anon executes nothing" rule the
  schema tests enforce, for no gain since pages render on the server anyway.
