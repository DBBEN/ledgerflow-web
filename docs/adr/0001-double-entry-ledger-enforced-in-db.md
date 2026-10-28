# 0001. Double-entry ledger enforced in the database

- Status: Accepted
- Date: 2026-10-28

## Context
Every financial document must post balanced journal entries, and reports must come from the ledger.
If balance were only checked in TypeScript, any bug, direct SQL, or future Edge Function could write
an unbalanced entry and silently corrupt every report.

## Decision
- `journal_entries` (header) and `journal_lines` (one side per line: `debit` or `credit`, both `>= 0`,
  exactly one non-zero, enforced by `CHECK`).
- A `DEFERRABLE INITIALLY DEFERRED` constraint trigger on `journal_lines` checks, at commit, that
  each touched entry has at least two lines and `sum(debit) = sum(credit)` (base currency) and
  `sum(fc_debit) = sum(fc_credit)` (document currency).
- Clients have no INSERT/UPDATE/DELETE policies on ledger tables. Only `SECURITY DEFINER` RPCs write them.
- Every entry references a source `document_id` (manual journals are documents too).

## Consequences
- Unbalanced entries are impossible by construction; pgTAP tests cover it.
- Deferred checking lets RPCs insert lines one at a time.
- Bulk imports must also go through RPCs, which still hit the trigger.

## Alternatives considered
- Single signed `amount` column: harder to read and to constrain.
- App-level checks only: rejected (rule 1 of the brief).
