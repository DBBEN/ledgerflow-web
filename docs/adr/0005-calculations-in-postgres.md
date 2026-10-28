# 0005. Authoritative tax calculation and posting in Postgres

- Status: Accepted
- Date: 2026-10-28

## Context
Users can call PostgREST RPCs directly with their own JWT. If the server trusted client-computed
tax and totals, a user could post amounts the engine never produced. Posting must be atomic.

## Decision
- `private.calculate_document()` (PL/pgSQL, `numeric` arithmetic) computes line and document tax
  and totals. `save_document` and `post_document` always call it; stored amounts come only from it.
- Posting rules are implemented in `private.build_entry_<type>()` functions called by
  `post_document()`.
- `src/lib/tax` mirrors the calculation in TypeScript with decimal.js for instant form previews.
- Golden fixtures (`tests/fixtures/tax/*.json`: inputs + expected outputs) are run by both Vitest
  (TS mirror) and pgTAP (SQL), so the two can't drift.

## Consequences
- The calculation exists in two languages; the fixtures are the contract between them.
- PL/pgSQL is harder to unit-test than TS; pgTAP coverage is required per document type and
  tax profile.

## Alternatives considered
- TS-only calculation in Server Actions with the service role: bypasses RLS for writes and
  splits atomicity across calls.
- SQL-only with a server round-trip for every preview: too slow while typing line items.
