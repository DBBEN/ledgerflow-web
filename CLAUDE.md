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
- The service role key is used only in `src/lib/supabase/admin.ts` (`server-only`), Edge Functions and seed scripts.
- If a tax rule is uncertain, add it to ARCHITECTURE.md §10 instead of guessing.
- Stop for review at the end of each phase, with a summary: built, left, doc updates, decisions needed.

## Conventions

- Feature code lives in `src/features/<module>/<feature>/` (`schemas.ts`, `actions.ts`, `queries.ts`, `components/`, `__tests__/`).
- Zod schemas in `schemas.ts` are shared by the form (React Hook Form) and the Server Action.
- Server Actions: parse with Zod → call one RPC → `revalidatePath`. Return `{ ok, data } | { ok: false, error }`.
- Server Components for reads; TanStack Query only for client-interactive data.
- Routes: `src/app/o/[orgSlug]/...`.
- SQL: snake_case, plural tables, verb RPC names (`post_document`), helpers in schema `private` with `set search_path = ''`.
- Each document type × tax profile needs posting tests (post, edit, void, delete draft) in pgTAP.

## Commands (available from Phase 1)

```bash
npm run dev              # Next.js dev server
npm run typecheck        # tsc --noEmit
npm run lint             # eslint
npm run test             # vitest
npm run test:e2e         # playwright
npx supabase start       # local stack (needs Docker Desktop)
npx supabase db reset    # re-apply migrations + seed.sql
npx supabase test db     # pgTAP tests in supabase/tests
npx supabase migration new <name>
npm run db:types         # supabase gen types typescript --local > src/lib/db.types.ts
```

## Seed data

`supabase/seed.sql` creates two demo orgs: one VAT-registered, one non-VAT, with demo users and
transactions covering every implemented document type.
