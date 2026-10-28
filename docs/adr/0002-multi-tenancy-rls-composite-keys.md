# 0002. Multi-tenancy: organization_id, RLS and composite foreign keys

- Status: Accepted
- Date: 2026-10-28

## Context
Users can belong to several organizations and switch between them. Tenant leakage is the most
serious failure an accounting SaaS can have.

## Decision
- Shared schema; every business table has `organization_id` and RLS enabled.
- Policies use set-returning helpers `private.user_org_ids()` and `private.user_org_ids_with(perm)`
  (`STABLE SECURITY DEFINER`, `search_path = ''`) in the form `organization_id in (select ...)`,
  so they are evaluated once per statement, not once per row.
- Every table has `unique (id, organization_id)` and intra-tenant foreign keys are composite, so
  a row can't point at another tenant's row even from a `SECURITY DEFINER` function with a bug.
- The active org is in the URL (`/o/[orgSlug]`), not in the JWT. Switching orgs needs no token refresh.
- A pgTAP test asserts RLS is enabled on every `public` table, and per-table tests check that a
  member of org A can't read or write org B's rows.

## Consequences
- Slightly wider indexes and FKs; all composite FK columns need indexes.
- No custom JWT claims; membership changes take effect immediately.

## Alternatives considered
- Schema-per-tenant: expensive migrations, poor fit for Supabase.
- Active org in JWT custom claims: stale until refresh; breaks multi-tab use.
