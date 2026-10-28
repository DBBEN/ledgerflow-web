# LedgerFlow — Roadmap

Phases are completed one at a time, each ending with a review stop. Status: ⬜ not started ·
🟨 in progress / in review · ✅ done.

Every phase's exit criteria include: `typecheck`, `lint`, unit tests and pgTAP tests passing, at
least one Playwright test of the main flow, seed data updated for both demo orgs (VAT-registered
and non-VAT), and docs updated (ARCHITECTURE ERDs, SCHEMA_CHANGELOG, ADRs, this file).

| Phase | Scope | Status |
|---|---|---|
| 0 | Plan: architecture, ERD, posting rules, ADRs | ✅ approved 2026-10-28 |
| 1 | Foundation | 🟨 built, in review |
| 2 | Sales | ⬜ |
| 3 | Purchases | ⬜ |
| 4 | Reports & Dashboard | ⬜ |
| 5 | Banking | ⬜ |
| 6 | Advanced | ⬜ |
| 7+ | Inventory, BOM, manufacturing | ⬜ (design only) |

## Phase 0 — Plan ✅
- [x] `docs/ARCHITECTURE.md` (folder structure, ERDs per section + planned modules, posting rules, RLS, open questions)
- [x] ADRs 0001–0012
- [x] `docs/SCHEMA_CHANGELOG.md`, `docs/ROADMAP.md`, `CLAUDE.md`
- [x] Product owner approved defaults for Q1, Q2, Q4, Q12, Q13, Q14 (2026-10-28); tax questions stay open for the accountant

## Phase 1 — Foundation 🟨 built, in review
- [x] Next.js 16 (App Router, TS strict) + Tailwind 4 + shadcn/ui; ESLint, Prettier, Vitest, Playwright
- [x] Supabase CLI project, 7 migrations, generated types, pgTAP tests (9 files, 113 assertions)
- [x] Auth: email/password, magic link, password reset, sign out; session-refreshing proxy
- [x] `create_organization` RPC + onboarding (org, tax profile, fiscal year, PH chart of accounts)
- [x] Membership, invitations (copyable link), org switcher, system roles/permissions, app shell, dark mode
- [x] Settings: organization, tax (details, registration history, withholding toggle, tax codes), users,
      numbering, lock date, audit log
- [x] Chart of accounts with ledger balances; create, edit, archive; system accounts protected
- [x] Ledger tables, deferred balance trigger, immutability, lock date, composite tenant FKs
- [x] Manual journals (draft, post, edit by reversal, void, delete draft) and opening balances
- [x] Audit log triggers + per-document history timeline
- [x] Seed: Bayani Trading (VAT, withholding) and Lakbay Design (non-VAT, percentage tax)
- [x] Tests: RLS/tenant isolation, schema security, onboarding by tax profile, ledger invariants,
      manual journals, numbering, tax history, members/invitations, audit (pgTAP); Vitest 29 tests;
      Playwright smoke and main flow
- [x] Verified on the real local Supabase stack (2026-10-28): migrations + seed apply, `supabase test db`
      9 files / 113 tests pass (same as PGlite), official `supabase gen types` output typechecks,
      Playwright 4/4 pass

Deferred from Phase 1 to Phase 2: payment terms UI (table and defaults exist), invitation emails
(with the email provider), attachments and comments, custom roles UI, adding branches, logo upload.

## Phase 2 — Sales
- Contacts (customers), items (`service`, `non_inventory`), CSV import/export
- Tax engine (SQL + TS mirror, golden fixtures): VAT inclusive/exclusive, exempt, zero-rated,
  non-VAT, percentage tax, withholding
- Quotes → invoices, invoices (PDF, email via Resend), customer payments (partial, multi-invoice
  allocation, overpayment credit, CWT), credit notes (apply, refund), 2307 tracking (received)
- AR aging, customer statement
- Tests: posting rules per document × tax profile incl. edit, void, delete-draft

## Phase 3 — Purchases
- Vendors, purchase orders → bills, bills, expenses (receipt upload), vendor payments (EWT),
  vendor credits, vendor refunds, 2307 generation (issued)
- AP aging
- Tests: posting rules per document × tax profile incl. edit, void, delete-draft

## Phase 4 — Reports & Dashboard
- P&L, Balance Sheet, Cash Flow (indirect), Trial Balance, General Ledger, Account Transactions,
  Journal Report, Sales by Customer/Item, Purchases by Vendor; accrual and cash basis; CSV/PDF export
- Tax reports: VAT summary, input/output VAT, percentage tax, EWT/CWT summaries, SLS/SLP CSV
- Dashboard: receivables/payables, cash position, income vs expense, top expenses, overdue invoices
- Global search

## Phase 5 — Banking
- Bank, e-wallet, credit card, cash accounts; transfers
- CSV/OFX import with dedupe; bank rules; match and categorize; reconciliation

## Phase 6 — Advanced
- Recurring invoices/bills/expenses (pg_cron + Edge Functions)
- Multi-currency UI, exchange rates, realized FX (unrealized revaluation optional)
- Budgets; payment reminders; customer portal with pluggable payment gateway
- Sales orders, approvals (if confirmed)

## Phase 7+ — Inventory & BOM (future)
- Warehouses, UoM, stock movements ledger, costing (weighted average / FIFO), adjustments
- Lots/serials, assemblies/BOMs, later work orders

## Deferred / parking lot
- Custom roles UI (schema supports it from Phase 1)
- Dimensions (projects, cost centers, tags)
- BIR e-invoicing (EIS) integration and CAS-related outputs (books of accounts printouts) — pending Q3
- Government VAT withholding, senior/PWD discounts — pending Q15/Q16
- Unrealized FX revaluation
- Audit log partitioning / archiving
