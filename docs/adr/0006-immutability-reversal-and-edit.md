# 0006. Immutability: void and edit by reversal

- Status: Accepted (Q2 answered: edit by reversal)
- Date: 2026-10-28

## Context
Posted transactions must never be hard-deleted or changed. Users still expect to fix mistakes in a
posted invoice, as they can in most SME accounting apps.

## Decision
- Journal entries and lines are immutable (triggers), except `reversed_by_entry_id` being set once.
- **Void:** post a reversal entry (`entry_kind = reversal`) dated on the document date; document
  status becomes `void`; number kept. Allocations must be removed first.
- **Edit of a posted document:** allowed when old and new dates are after the lock date and no
  allocation would be over-applied. The RPC posts a reversal of the current entry and a new
  original entry, then updates `documents.current_entry_id`. The document row itself is mutable
  (its history is in `audit_log`).
- **Draft:** no ledger effect; hard-deletable (audited).
- Reports hide reversed pairs created by edits by default; "show edit history" reveals them.

## Consequences
- Complete trail of every change in the ledger and audit log.
- GL volume grows with edits; acceptable at SME scale.

## Alternatives considered
- Forbid edits (void + recreate only): stricter, worse UX, a new number each time.
- Replace lines in place: violates immutability.
