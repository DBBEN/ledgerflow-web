# 0008. Open-item tagging on journal lines for AR/AP

- Status: Accepted
- Date: 2026-10-28

## Context
Reports must come from the ledger, but AR/AP aging, customer statements and "balance due" are
per document. Computing them from documents would break that rule; computing them from allocations
alone duplicates the ledger.

## Decision
- Every AR/AP (and CWT receivable / EWT payable) line carries `contact_id` and
  `open_item_document_id`: the invoice, bill, credit note or payment whose balance it moves.
- Open balance of document D = `sum(debit - credit)` over control-account lines with
  `open_item_document_id = D`.
- Applying a credit note or an unapplied payment to an invoice posts a zero-net "application"
  entry (AR, open item = credit → AR, open item = invoice).
- `documents.balance_due` is a cache for list views, updated inside the same RPCs and verified
  against the ledger by tests and a nightly consistency check.

## Consequences
- Aging, statements and balances are ledger-derived and reconcile to the AR/AP control accounts.
- Extra zero-net entries in the GL; the GL report can filter `entry_kind = application`.

## Alternatives considered
- Aging from documents and allocations: violates "reports come from the ledger".
