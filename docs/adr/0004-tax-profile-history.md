# 0004. Tax profile history as non-overlapping date ranges

- Status: Accepted
- Date: 2026-10-28

## Context
A business can change registration (e.g. become VAT-registered mid-year). Each document must use
the profile in effect on its date, including backdated documents.

## Decision
- `tax_profiles` rows with `effective_during daterange` and an exclusion constraint
  `EXCLUDE USING gist (organization_id WITH =, branch_scope WITH =, effective_during WITH &&)`
  (needs `btree_gist`; `branch_scope` is the branch id or a fixed "all branches" value).
  The current profile has an open upper bound.
- Changing registration = closing the current range and inserting a new row, via an RPC that
  refuses to start a range on or before the lock date and warns if posted documents exist after
  the new start date (they keep their stored tax until edited).
- Documents store `tax_profile_id`, and lines store a snapshot of treatment and rate. Posted
  documents are never silently recalculated.

## Consequences
- History is explicit and queryable for audits.
- Re-dating a draft re-resolves the profile; the UI shows when the profile changes.

## Alternatives considered
- Single profile row + audit log: can't reliably answer "what applied on date X".
- Temporal-tables extension: not available on Supabase.
