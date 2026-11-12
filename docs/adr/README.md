# Architecture Decision Records

Short records of significant decisions. Format: Context, Decision, Consequences, Alternatives considered.
Status is one of `Proposed`, `Accepted`, `Superseded by NNNN`. A superseded ADR is kept, not edited.

| ADR | Title | Status |
|---|---|---|
| [0001](0001-double-entry-ledger-enforced-in-db.md) | Double-entry ledger enforced in the database | Accepted |
| [0002](0002-multi-tenancy-rls-composite-keys.md) | Multi-tenancy: organization_id, RLS and composite foreign keys | Accepted |
| [0003](0003-documents-supertype.md) | One `documents` supertype for all transaction types | Accepted |
| [0004](0004-tax-profile-history.md) | Tax profile history as non-overlapping date ranges | Accepted |
| [0005](0005-calculations-in-postgres.md) | Authoritative tax calculation and posting in Postgres | Accepted |
| [0006](0006-immutability-reversal-and-edit.md) | Immutability: void and edit by reversal | Accepted |
| [0007](0007-document-numbering.md) | Document numbering with row-locked sequences, assigned on post | Accepted |
| [0008](0008-open-item-subledger-on-journal-lines.md) | Open-item tagging on journal lines for AR/AP | Accepted |
| [0009](0009-money-and-rounding.md) | Money types, decimal arithmetic and rounding | Accepted |
| [0010](0010-inventory-costing.md) | Inventory costing method (planned) | Accepted |
| [0011](0011-tax-rules-as-reference-data.md) | Tax rules, wording and templates as reference data | Accepted |
| [0012](0012-roles-and-permissions.md) | Roles as permission sets per organization | Accepted |
| [0013](0013-document-pdfs-and-email.md) | Document PDFs and email delivery | Accepted |
| [0014](0014-scheduled-jobs.md) | Scheduled jobs: one cron route, work in Postgres, an email outbox | Accepted |
| [0015](0015-multi-currency.md) | Multi-currency: documents in the contact's currency, books in the base currency | Accepted |
| [0016](0016-customer-portal-and-payments.md) | Customer portal by private link; pluggable payment gateways | Accepted; payments superseded by 0017 |
| [0017](0017-payment-methods-and-reported-payments.md) | Payment methods and customer-reported payments instead of a gateway | Accepted |

New ADR: copy the format, take the next number, add it to this table.
