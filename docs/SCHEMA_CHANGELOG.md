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

## 20261028100600_journal_rpcs.sql
- What: `private.next_document_number()` (row-locked sequence, skips numbers already used),
  `private.reverse_entry()`, `private.post_journal_entry()`, `private.journal_permission()`; public
  RPCs `save_journal_document()` (create/update draft or posted journal and opening balance; saving a
  posted one reverses and re-posts), `post_document()`, `void_document()`, `delete_draft_document()`.
  Phase 1 supports document types `journal` and `opening_balance`.
- Why: Phase 1 manual journals and opening balances; ADR-0006 (edit by reversal), ADR-0007 (numbers on post).
- Data: none.
- ERD: §6.2 lifecycle (`posted` state).

## 20261028100500_onboarding_and_settings_rpcs.sql
- What: `create_organization()` (org, settings, head-office branch, system roles and permissions,
  Admin membership, first tax profile, chart of accounts, tax codes, one document sequence per type,
  payment terms — one transaction); `private.install_chart_of_accounts()`, `private.ensure_tax_setup()`
  (adds VAT / percentage tax / withholding accounts and codes when the feature applies, never removes);
  trigger to run it when withholding is switched on; `update_tax_profile()`, `change_tax_registration()`,
  `tax_profile_on()`, `set_lock_date()`, `create_invitation()`, `get_invitation()`, `accept_invitation()`
  (tokens stored as SHA-256 only).
- Why: Phase 1 onboarding, tax profile history (ADR-0004), invitations, lock date.
- Data: none (seed data creates the demo orgs through `create_organization`).
- ERD: §5.1, §5.6.

## 20261028100400_ledger.sql
- What: `accounts` (type derived from subtype by CHECK, `system_key` per org), `payment_terms`,
  `tax_profiles` (daterange + exclusion constraint, no client writes), `tax_codes` (sales and purchase
  accounts), `document_sequences`, `documents` and `document_lines` (Phase 1 columns),
  `journal_entries` and `journal_lines` (base and document-currency amounts). Triggers: deferred
  balance check, immutability of posted entries and lines, active-account check, lock date on entries
  and documents (drafts exempt), no deleting posted documents, organization guards (lock-date permission;
  base currency/country/books start fixed after posting), account guards, tax-code guards. View
  `account_balances` (security_invoker). RLS: members read; documents and ledger have no client write
  policies. Audit triggers (sequence increments are not audited).
- Why: ADR-0001, 0002, 0003, 0006, 0007; Phase 1 ledger, lock date, chart of accounts.
- Data: none.
- ERD: §5.2, §5.3 (documents / lines), §5.6 (tax codes), §5.0 build status.

## 20261028100300_audit_log.sql
- What: `audit_log` (old/new JSON, changed columns, actor), generic `private.audit_row()` trigger and
  `private.enable_audit()` helper, triggers on tenancy tables. Readable with `audit.log.view`, or for
  document history by any member; no client writes.
- Why: architecture rule 4 (audit).
- Data: none.
- ERD: §5.1.

## 20261028100200_tenancy.sql
- What: `profiles` (created by trigger on `auth.users`), `organizations`, `organization_settings`,
  `branches` (one head office), `roles`, `role_permissions`, `organization_members`,
  `organization_invitations`. RLS helpers `private.user_org_ids()`, `user_org_ids_with()`,
  `is_member()`, `has_permission()`, `require_permission()`; `sync_system_role_permissions()`;
  last-Admin guard. RLS policies for all of them.
- Why: ADR-0002 (tenancy), ADR-0012 (roles), Q1 (branches modeled).
- Data: none.
- ERD: §5.1.

## 20261028100100_reference_data.sql
- What: global tables `currencies`, `tax_jurisdictions`, `permissions`, `system_role_permissions`,
  `coa_templates`, `coa_template_accounts`, `tax_code_templates`, `document_wording_templates`,
  `document_type_defaults`; read-only to signed-in users.
- Why: ADR-0011 (rules as data).
- Data: currencies; PH jurisdiction (VAT threshold and default rates ⚠️); 25 permissions and the four
  system-role sets; PH standard SME chart of accounts (57 accounts; VAT / percentage tax / withholding /
  inventory accounts flagged by feature); PH tax codes VAT12, VAT0, VATEX, PT3 and a starter set of
  EWT/CWT ATCs ⚠️ Q8; invoice wording for VAT / non-VAT / exempt ⚠️ Q3; document number prefixes.
- ERD: §5.1, §5.6.

## 20261028100000_foundation.sql
- What: extensions `btree_gist`, `pg_trgm`; schema `private`; default privileges (nothing for `anon`,
  no PUBLIC execute on functions); enums `account_type`, `account_subtype`, `document_type` (including
  planned types), `document_status` (including `posted`), `item_type`, `registration_type`, `tax_kind`,
  `vat_treatment`, `entry_kind`, `member_status`; helpers `set_updated()` and `changed_columns()`.
- Why: conventions in ARCHITECTURE §4.
- Data: none.
- ERD: enum values referenced in §5.2–5.3.
