# 0009. Money types, decimal arithmetic and rounding

- Status: Accepted
- Date: 2026-10-28

## Decision
- Postgres: amounts `numeric(19,4)`, quantities `numeric(19,6)`, rates `numeric(9,6)` as fractions,
  exchange rates `numeric(19,10)` (base currency per 1 unit of foreign currency).
- Posted amounts (document lines, journal lines) are rounded to the currency's `minor_units`
  (2 for PHP), half-up. The extra precision holds unit prices and intermediate values.
- TypeScript: amounts cross the wire as **strings** (views/RPCs cast numeric to text) and are
  wrapped in `decimal.js` through a `Money` helper in `src/lib/money`. JS `number` is never used
  for money; a lint rule flags arithmetic operators on money fields.
- Zod validates money as decimal strings (`/^-?\d+(\.\d{1,4})?$/`) and converts to `Money`.
- VAT rounded per line (pending Q6 in ARCHITECTURE.md).

## Consequences
- No float drift; totals in UI, PDF and ledger match to the centavo.
