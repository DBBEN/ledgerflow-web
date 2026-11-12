# 0017. Payment methods and customer-reported payments instead of a gateway

- Status: Accepted (supersedes the payment part of ADR-0016)
- Date: 2026-11-12

## Context
ADR-0016 built online payments through a gateway (PayMongo). The product owner decided a gateway
is not needed: Philippine SMEs are mostly paid by bank transfer (InstaPay, PESONet), GCash, Maya
and QR Ph to their own accounts, and want customers to see where to send money and tell them
when they have, without gateway fees or merchant onboarding.

## Decision
- **Payment methods** (`payment_methods`, Settings › Payment methods): bank accounts, e-wallets, QR
  Ph codes and other ways to pay, with account name and number, instructions and a QR image
  (private storage, `<org>/payment-methods/...`). Each has the money account where payments by it
  are recorded. Inactive methods are hidden from customers.
- **The portal's Pay** shows an invoice's balance, the active methods (the QR image is streamed by
  the portal after the token check), and a form to **report a payment**: method, amount (up to
  the balance), date paid, reference number, note and an optional screenshot (image or PDF, up to
  10 MB, `<org>/payment-reports/...`). The report is a `payment_reports` row; the invoice shows
  "payment reported, being checked" until staff act.
- **Staff confirm or decline** (`sales.documents.post`) on the invoice, or from the list on
  Payments received. Confirming records the customer payment through `save_customer_payment`
  (the reported amount, the date paid, the method's deposit account, the reference; editable on
  confirmation), applied to the invoice, as the confirming member. Declining needs a reason.
- The portal keeps ADR-0016's rule: no anonymous database access; the server calls
  `service_role`-only functions that check the link token. Gateway code, `payment_intents` and
  `organization_settings.online_payments` are removed.

## Consequences
- No payment provider, keys or webhooks to configure; nothing is recorded until a person checks
  the money arrived.
- A gateway can come back later behind ADR-0016's interface if a business asks for card payments.

## Alternatives considered
- Keep PayMongo as an option: unused complexity for now.
- Show payment details only, staff recording payments as they arrive: customers asked to be able
  to say "I've paid" with proof, which saves staff a search through their bank statement.
