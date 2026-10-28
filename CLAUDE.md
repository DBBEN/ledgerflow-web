# LedgerFlow — working agreement

Multi-tenant double-entry accounting web app for PH SMEs. Read `docs/ARCHITECTURE.md` first;
decisions are in `docs/adr/`, phase status in `docs/ROADMAP.md`.

## Hard rules

- **Any migration that changes the schema must update the ERD in ARCHITECTURE.md and SCHEMA_CHANGELOG.md in the same commit.**
- Schema changes only through SQL files in `supabase/migrations/` (`supabase migration new <name>`). Never change the DB through the dashboard.
- Every business table: `organization_id`, RLS enabled, `unique (id, organization_id)`, composite intra-tenant FKs.
- Ledger tables (`journal_entries`, `journal_lines`, `allocations`) are written only by `SECURITY DEFINER` RPCs. No client write policies.
- Posted entries are never updated or deleted: void/edit by reversal (ADR-0006).
- Reports read `journal_lines`, never document totals.
- Money: `numeric(19,4)` in SQL; `decimal.js` via `src/lib/money` in TS; strings over the wire. Never JS `number` arithmetic on money.
- Tax rates, wording and templates are reference data in migrations, never literals in app code.
- Atomic work (post, void, allocate, number) happens in one Postgres function call.
- The service role key is never used by the Next.js app in Phase 1. If needed later: only in a `server-only` module, Edge Functions and seed scripts. Never `NEXT_PUBLIC_`.
- If a tax rule is uncertain, add it to ARCHITECTURE.md §10 instead of guessing.
- Stop for review at the end of each phase, with a summary: built, left, doc updates, decisions needed.

## Conventions

- Feature code lives in `src/features/<module>/<feature>/` (`schemas.ts`, `actions.ts`, `queries.ts`, `components/`, `*.test.ts` next to the code).
- Zod schemas in `schemas.ts` are shared by the form (React Hook Form) and the Server Action.
- Server Actions: parse with Zod → call one RPC → `revalidatePath`. Return `{ ok, data } | { ok: false, error }`.
- Server Components for reads; TanStack Query only for client-interactive data.
- Routes: `src/app/o/[orgSlug]/...`.
- SQL: snake_case, plural tables, verb RPC names (`post_document`), helpers in schema `private` with `set search_path = ''`.
- Each document type × tax profile needs posting tests (post, edit, void, delete draft) in pgTAP.
- pgTAP files start with `begin; \ir _helpers.psql` and end with `select * from finish(); rollback;`. Use only pgTAP functions the PGlite shim supports (`plan`, `ok`, `is`, `isnt`, `throws_ok(sql, code, null, desc)`, `lives_ok`, `finish`) or extend `scripts/pglite/pgtap-shim.sql`.
- Raise database errors with the `LF00x` codes (ARCHITECTURE §6.5); map new ones in `src/lib/errors.ts`.
- Updates through RLS return no rows instead of an error when the user lacks permission: select the updated ids and treat an empty result as "no permission".
- Next.js 16: middleware is `src/proxy.ts`; `params`/`searchParams`/`cookies()` are async; read `node_modules/next/dist/docs/` before using an unfamiliar API.
- RPC args typed `number` for numerics get decimal strings via `numericArg()`; nullable args via `nullableArg()` (`src/lib/supabase/rpc-args.ts`).

## Commands (available from Phase 1)

```bash
npm run dev              # Next.js dev server
npm run typecheck        # next typegen && tsc --noEmit
npm run lint             # eslint
npm run test             # vitest
npm run test:e2e         # playwright (main flow needs the local Supabase stack + seed)
npm run db:test:pglite   # migrations + pgTAP tests on PGlite, no Docker needed
npm run db:types:pglite  # same-shape types from PGlite (fallback when Docker isn't running; prefer db:types)
npx supabase start       # local stack (needs Docker Desktop)
npx supabase db reset    # re-apply migrations + seed.sql
npx supabase test db     # pgTAP tests in supabase/tests
npx supabase migration new <name>
npm run db:types         # supabase gen types typescript --local > src/lib/db.types.ts
npm run fixtures:sql     # regenerate supabase/tests/010_tax_fixtures.sql from tests/fixtures/tax/cases.json
```

Local email: with `MAILPIT_URL=http://127.0.0.1:54324` (see `.env.example`) invoices and invitations
land in the Supabase CLI's inbox at that address; Playwright reads it through Mailpit's API.

## Tax engine

- `private.calculate_lines` (SQL) and `src/lib/tax/calculate.ts` (TS) share one JSON contract. Change
  both together, add a case to `tests/fixtures/tax/cases.json`, then `npm run fixtures:sql`.
- Never compute tax or totals anywhere else; forms preview with the TS mirror, the database decides.

## Seed data

`supabase/seed.sql` creates two demo orgs, Bayani Trading (VAT-registered, withholding on) and Lakbay
Design (non-VAT, percentage tax), with demo users and transactions covering every implemented
document type. Demo logins and the shared local password are listed at the top of that file.
After any migration change run `npx supabase db reset`, `npm run db:test` and `npm run db:types` (or the `:pglite` variants without Docker).
