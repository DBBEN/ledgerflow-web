# 0011. Tax rules, wording and templates as reference data

- Status: Accepted
- Date: 2026-10-28

## Context
PH tax rules change (TRAIN, CREATE, EOPT) and other countries will follow. Hard-coded rates and
phrases would need code releases and would lose history.

## Decision
- Global reference tables keyed by `country_code`, with `valid_during daterange`:
  `tax_jurisdictions`, `tax_code_templates`, `document_wording_templates`, `coa_templates`,
  `coa_template_accounts`, and (Phase 4) `tax_report_definitions`.
- Seeded and changed only by migrations, so production and local are identical and changes are reviewed in git.
- At onboarding the org gets **copies** (tax codes, accounts) it can edit. Wording is resolved at
  render time from templates + `tax_profiles.invoice_wording_overrides`.
- Accounts for VAT, percentage tax and withholding are created only when the feature is on
  (`coa_template_accounts.requires_feature`), and added later if the profile changes.
- Code depends on stable keys (`system_key`, `kind`, `vat_treatment`), never on a rate or a phrase.

## Consequences
- A regulation change is a migration plus a changelog entry, with no app code change.
