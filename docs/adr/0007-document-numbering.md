# 0007. Document numbering with row-locked sequences, assigned on post

- Status: Accepted
- Date: 2026-10-28

## Context
Numbers like `INV-00001` must be unique, configurable per org and type (and maybe per branch),
safe under concurrency, and ideally gapless for invoices (BIR expects sequential serials).
Postgres sequences are not transactional and leave gaps on rollback.

## Decision
- `document_sequences (organization_id, branch_id, document_type, prefix, padding, next_value)`.
- `private.next_document_number()` runs `UPDATE ... SET next_value = next_value + 1 RETURNING`,
  which row-locks the sequence until the transaction ends: concurrent posts serialize, and a
  rollback gives the number back. No gaps from failed transactions.
- Numbers are assigned on first post. Drafts show "Draft" and don't consume numbers. Voided
  documents keep their number.
- `unique (organization_id, document_type, number)`. Admins may set the next number (audited),
  e.g. to continue an existing series.

## Consequences
- Posting of one document type in one org is serialized on one row; fine for SME volumes.
- Quotes get a number on "save and send".

## Alternatives considered
- Postgres `SEQUENCE`: gaps, no per-prefix control.
- `max(number) + 1`: race conditions.
