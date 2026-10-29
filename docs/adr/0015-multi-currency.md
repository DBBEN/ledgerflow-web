# 0015. Multi-currency: documents in the contact's currency, books in the base currency

- Status: Accepted
- Date: 2026-10-29

## Context
Philippine SMEs bill foreign clients (exports of services, BPO work) and buy from foreign
suppliers in dollars and other currencies, but keep their books, file their taxes and report in
pesos. The ledger was built with room for this from Phase 1 (`journal_lines.fc_debit/fc_credit`,
`documents.currency_code/exchange_rate`), but every document so far was in the base currency.

## Decision
- **A contact has one currency** (`contacts.currency_code`, fixed once it has posted documents).
  Its quotes, invoices, credit notes, purchase orders, bills, vendor credits, payments and refunds
  are in that currency. Expenses and sales receipts follow their (optional) contact.
- **Rates:** `exchange_rates` per organization, currency and date (base currency per 1 unit,
  `numeric(19,10)`). A document takes the latest rate on or before its date unless one is entered
  on it; with neither, it can't be saved. Recorded by members with `settings.currencies.manage`
  (Admin, Accountant).
- **Posting:** every line's base amount is `round(fc × rate, 2)`; the control line (AR, AP, or the
  money account of a receipt or expense) is the sum of the others, so each entry balances in the
  base currency and, in `fc_*`, in the entry's own currency. `fc_*` always means "in the entry's
  currency"; exchange-difference lines carry no fc amount.
- **Open items in the document currency.** `open_balance` sums `fc_*`, so balances due, statuses and
  the payment forms are in the invoice's currency. Payments, credits and refunds must be in the
  same currency as what they settle.
- **Realized gains and losses:** settling an open item takes its base value at its own rate (or,
  on the settlement that clears it, all the base left, so no centavos linger); the money moves at
  the payment's rate. The difference goes to `fx_gain_loss` (4900) and is kept per allocation
  (`allocations.fx_gain_loss`). Credits applied across rates and refunds work the same way.
- **Taxes in pesos:** VAT and withholding are computed in the document currency by the same tax
  engine and posted converted; 2307 certificate lines are converted at the document's (bill) or
  payment's rate. Tax reports read the ledger, so they are in pesos.
- **Reports** stay in the base currency (they read `journal_lines`); aging adds the document
  currency and balance beside the peso figures.

## Consequences
- Peso documents are unchanged: their rate is 1, so base and fc are equal and no exchange lines
  appear (all earlier pgTAP tests pass unchanged).
- Changing the rate (or currency) of a posted document is refused while payments or credits
  settle it; remove them, edit, then apply again.
- Not built: money accounts in a foreign currency (a USD bank account, its statement import and
  reconciliation in dollars), unrealized revaluation of open items at period end, and customer
  or vendor statements in their currency. Their design fits this model: an FC money account would
  only accept entries in its currency, and revaluation would be an `fx_revaluation` entry.

## Alternatives considered
- Storing document totals in both currencies on every document: duplicates what the ledger
  already holds and drifts on edits.
- Settling at the payment rate (no realized difference): leaves residual base balances on paid
  items and misstates AR/AP.
