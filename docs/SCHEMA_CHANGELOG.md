# Schema changelog

One entry per migration in `supabase/migrations/`, newest first. Each entry says **what** changed
and **why**, and links the ADR or roadmap item if there is one. The ERDs in `ARCHITECTURE.md`
are updated in the same commit.

Entry format:

```markdown
## <timestamp>_<name>.sql
- What: tables/columns/functions/policies added, changed, removed
- Why: reason, ADR or phase item
- Data: backfill or seed changes, if any
- ERD: sections of ARCHITECTURE.md updated
```

---

_No migrations yet (Phase 0 is documentation only)._

Planned first migrations for Phase 1, in order:

1. `extensions` — `pgcrypto`, `btree_gist`, `pg_trgm`; `private` schema.
2. `reference_data` — currencies, tax jurisdictions, permissions, COA / tax code / wording templates (PH).
3. `tenancy` — profiles, organizations, organization_settings, branches, roles, role_permissions, members, invitations; RLS helpers.
4. `audit` — `audit_log`, generic audit trigger.
5. `ledger` — accounts, documents, document_lines, journal_entries, journal_lines; balance, immutability and lock-date triggers.
6. `numbering` — document_sequences, `next_document_number()`.
7. `tax_profiles` — tax_profiles with exclusion constraint, tax_codes.
8. `onboarding` — `create_organization()` RPC.
9. `manual_journals` — `post_document()` / `void_document()` for `journal` and `opening_balance`.
