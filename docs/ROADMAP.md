# LedgerFlow — Roadmap

Phases are completed one at a time, each ending with a review stop. Status: ⬜ not started ·
🟨 in progress / in review · ✅ done.

Every phase's exit criteria include: `typecheck`, `lint`, unit tests and pgTAP tests passing, at
least one Playwright test of the main flow, seed data updated for both demo orgs (VAT-registered
and non-VAT), and docs updated (ARCHITECTURE ERDs, SCHEMA_CHANGELOG, ADRs, this file).

| Phase | Scope | Status |
|---|---|---|
| 0 | Plan: architecture, ERD, posting rules, ADRs | ✅ approved 2026-10-28 |
| 1 | Foundation | 🟨 in progress |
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

## Phase 1 — Foundation 🟨
- Next.js (App Router, TS strict) + Tailwind + shadcn/ui; ESLint, Prettier, Vitest, Playwright
- Supabase CLI local stack; migrations; generated types; pgTAP
- Auth: email/password, magic link, password reset
- `create_organization` RPC + onboarding wizard (org profile, tax profile, fiscal year, COA template)
- Membership, invitations, org switcher, roles/permissions (system roles), app shell, dark mode
- Settings: organization, tax profile (with history), numbering, payment terms, lock date, users
- Chart of accounts (PH template, VAT/withholding accounts only when enabled)
- Ledger tables + balance constraint trigger + immutability triggers
- Manual journals (post, void, edit by reversal), opening balances
- Audit log triggers + per-document history timeline
- Tests: RLS isolation for every table, balance trigger, lock date, numbering concurrency,
  manual journal posting; Playwright: sign up → onboard → post a manual journal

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
