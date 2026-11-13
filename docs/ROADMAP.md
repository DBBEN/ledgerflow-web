# LedgerFlow — Roadmap

Phases are completed one at a time, each ending with a review stop. Status: ⬜ not started ·
🟨 in progress / in review · ✅ done.

Every phase's exit criteria include: `typecheck`, `lint`, unit tests and pgTAP tests passing, at
least one Playwright test of the main flow, seed data updated for both demo orgs (VAT-registered
and non-VAT), and docs updated (ARCHITECTURE ERDs, SCHEMA_CHANGELOG, ADRs, this file).

| Phase | Scope | Status |
|---|---|---|
| 0 | Plan: architecture, ERD, posting rules, ADRs | ✅ approved 2026-10-28 |
| 1 | Foundation | ✅ approved 2026-10-28 |
| 2 | Sales | ✅ approved 2026-10-29 |
| 3 | Purchases | ✅ approved 2026-10-29 |
| 4 | Reports & Dashboard | ✅ approved 2026-10-29 |
| 5 | Banking | ✅ approved 2026-10-29 |
| 6 | Advanced | ✅ approved 2026-11-12 (follow-ups below built) |
| 7 | Inventory & manufacturing | ✅ approved 2026-11-13 |
| 8 | Point of sale | 🟨 built, in review |
| 9 | Public API | ⬜ planned |
| 10 | MCP server for AI assistants | ⬜ planned |
| 11 | Mobile (PWA, then native if needed) | ⬜ planned |
| 12 | Help center and guided setup | ⬜ planned |

## Phase 0 — Plan ✅
- [x] `docs/ARCHITECTURE.md` (folder structure, ERDs per section + planned modules, posting rules, RLS, open questions)
- [x] ADRs 0001–0012
- [x] `docs/SCHEMA_CHANGELOG.md`, `docs/ROADMAP.md`, `CLAUDE.md`
- [x] Product owner approved defaults for Q1, Q2, Q4, Q12, Q13, Q14 (2026-10-28); tax questions stay open for the accountant

## Phase 1 — Foundation ✅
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

## Phase 2 — Sales ✅
- [x] Customers (one contacts table: TIN + branch, VAT status, withholding agent and usual ATC, terms,
      credit limit, several addresses and contact persons), CSV import/export
- [x] Items (service / goods not tracked) with default income account and VAT code, CSV import/export
- [x] Tax engine: pure SQL function + TypeScript mirror, 12 golden fixtures run by both (VAT
      inclusive/exclusive, exempt, zero-rated, per-line rounding, discounts, withholding net of VAT,
      non-VAT, percentage tax accrual)
- [x] Quotes (draft → sent/numbered → accepted/declined → converted to invoice)
- [x] Invoices: post, edit by reversal (refused below the amount already settled), void, delete
      draft, opening-balance invoices, PDF with BIR wording from reference data, email with PDF
- [x] Payments received: partial, several invoices, creditable withholding with expected 2307,
      overpayment kept as credit, edit and void
- [x] Credit notes: linked to the invoice, applied to invoices, refunded; unapplied payments can be
      applied or refunded the same way
- [x] 2307 tracking (received): per customer and quarter, mark received with certificate number
- [x] AR aging (summary and detail, CSV) and customer statement, both from the ledger
- [x] Dashboard: receivables and overdue invoices; payment terms settings; invitation emails
- [x] Seed: customers, items, invoices, payments with CWT, a credit note, quotes in both demo orgs
- [x] Tests: pgTAP 13 files / 192 assertions (invoices, payments, credit notes, quotes under VAT,
      non-VAT + percentage tax and withholding; edit, void, delete draft), Vitest 54, Playwright 6
      (sales flow with PDF and Mailpit delivery) — all passing on the local Supabase stack

Not in Phase 2 (moved): percentage tax on the collection basis (Phase 4 report, Q19); statement
PDF/email and payment reminders (Phase 6); attachments and comments (Phase 3, with receipts);
document-level discounts; sales orders (Phase 6).

## Phase 3 — Purchases ✅
- [x] Vendors (same contacts table; usual ATC we withhold, VAT status), CSV import/export, vendor
      page with payables and statement
- [x] Purchase orders (draft → issued/numbered → converted to bill or closed; PDF)
- [x] Bills: input VAT only from VAT suppliers, EWT on the bill (default) or on payment (setting,
      fixed per bill), post, edit by reversal, void, delete draft, opening-balance bills
- [x] Expenses paid through cash, bank, e-wallet or credit card, vendor optional, EWT on the expense
- [x] Receipts and files attached to any purchase document (private Storage bucket, signed links)
- [x] Vendor payments: partial, several bills, EWT on payment, prepayments kept as open debits,
      edit and void
- [x] Vendor credits applied to bills and refunded; prepayments applied or refunded the same way
- [x] 2307 issued: per vendor and quarter from bills, expenses and payments; mark issued; 2307
      worksheet PDF for copying onto the official form (Q22 decided)
- [x] Non-VAT buyers: supplier VAT is cost, EWT base net of VAT (tax engine `supplier_vat_rate`,
      two new golden fixtures)
- [x] AP aging (summary and detail, CSV); dashboard payables tile
- [x] Seed: vendors, monthly bills/expenses with EWT, payments, a vendor credit, a prepayment,
      purchase orders, an issued 2307 (Bayani); non-VAT expenses and a VAT supplier bill (Lakbay)
- [x] Tests: pgTAP 16 files / 259 assertions (bills, expenses, POs, payments, credits, refunds,
      EWT on bill and on payment, non-VAT buyer, permissions, isolation), Vitest, Playwright
      purchase flow (bill → payment → 2307 PDF; expense with receipt upload)

Not in Phase 3 (moved): comments on documents (Phase 6); EWT reduction on vendor credits (Q23: edit the bill for now; extension path in ARCHITECTURE §7.2);
attachments on sales documents in the UI (the table and policies support it); recurring bills
(Phase 6).

## Phase 4 — Reports & Dashboard ✅
Must have (product owner, 2026-10-29): **Profit & Loss, Balance Sheet, Cash Flow Statement**, a
**Sales report** and an **Expenses report**. The rest below are add-ons.
- [x] Reports page grouped by business overview, sales, expenses, accountant and taxes; filters in
      the URL (period presets on the fiscal year, custom range, as-of date, basis, grouping,
      account, comparison); every report exports to CSV and PDF (`reports.financial.export`)
- [x] Profit and loss: accrual or cash basis, total or by month, compared with a year earlier;
      accounts drill down to their transactions
- [x] Balance sheet with current year earnings and prior years' retained earnings, compared with a
      year earlier
- [x] Cash flow statement (indirect), reconciling beginning to ending cash
- [x] Sales by customer, item (with quantities) or month; Expenses by category, vendor or month;
      accrual or cash basis
- [x] Add-ons: trial balance, general ledger, account transactions with running balance, journal
      report
- [x] Tax reports: VAT summary (2550Q), percentage tax (2551Q), EWT issued (1601-EQ / QAP), CWT
      received (SAWT), summary lists of sales and purchases (SLS/SLP); titles and columns from
      `tax_report_definitions` (⚠️ Q25)
- [x] Dashboard: cash-basis toggle on income vs expenses; VAT threshold warning for non-VAT
      organizations (Q18)
- [x] Global search (contacts, documents, items, accounts) in the header; "/" focuses it
- [x] Tests: pgTAP 17 files / 289 assertions (statements on both bases, fiscal year rollover, cash
      flow identity, sales/expenses, ledger detail, VAT, withholding, percentage tax, threshold,
      search, isolation), Vitest periods, Playwright reports flow and search

Not in Phase 4 (moved): purchases by item (purchases mostly post to accounts, not items; Phase 7
with inventory); BIR DAT files for SLS/SLP/QAP/SAWT (⚠️ Q25); scheduled or emailed reports
(Phase 6); custom report builder (parking lot).

## Phase 5 — Banking ✅
Not a live connection to banks: statements downloaded from online banking are imported and
checked against the books (product owner, 2026-10-29).
- [x] Bank, e-wallet, credit card and cash accounts with bank details; overview with book
      balance, lines to review and last reconciliation; account register with running balance
- [x] Transfers between money accounts (deposits, top-ups, credit card payments): post, edit by
      reversal, void
- [x] Statement import: CSV with column mapping (guessed first; split or signed amounts; date
      formats) and OFX/QFX; preview; duplicates skipped on re-import
- [x] Bank rules (text, direction, amount range, account) that suggest how to record a line
- [x] Review: match to one or more book transactions (suggested by amount and date), record as
      expense (with VAT), transfer or journal, exclude, undo
- [x] Reconciliation: start from the statement end date and balance, tick (matched lines
      pre-ticked), difference to zero, finish, undo latest; reconciled transactions can't be
      voided or edited until the reconciliation is undone
- [x] Seed: BDO details, a GCash wallet, transfers, two rules, the October statement imported
      (most lines matched, charges and interest to review), September reconciled
- [x] Tests: pgTAP 18 files / 326 assertions (transfers, import dedupe, rules, matching,
      categorizing, undo, reconciliation and its guard, permissions, isolation), Vitest statement
      parsing, Playwright import → record → transfer

Not in Phase 5 (moved): live bank feeds (not planned; no open banking APIs assumed); foreign-
currency accounts and transfers (Phase 6, multi-currency); auto-applying rules without review
(parking lot); bank deposit slips grouping several receipts (use a transfer from Undeposited
Funds).

### After the Phase 5 review (product owner feedback, 2026-10-29)
- [x] Sales and Expenses reports open **by item**, one row per transaction line: date,
      transaction #, type, customer or vendor, status, quantity, amount and total, with a subtotal
      per item (the customer / category / vendor / month totals remain)
- [x] **Sales receipts** under Sales for quick walk-in sales: paid on the spot into cash, bank or
      e-wallet, customer optional, VAT and percentage tax as on invoices, PDF marked paid
      (⚠️ Q28); counted in sales, VAT, SLS, percentage tax and the VAT threshold
- [x] Menu and pages follow the user's role: sections a role can't use are hidden and their
      pages return 404 (Staff: no Banking, Accountant or Settings; Read-only: no Settings;
      Accountant: no Users & roles or Payment terms)
- [x] Tests: pgTAP 19 files / 344 assertions (sales receipts for VAT and non-VAT organizations:
      post, edit, void, delete draft; item reports), Playwright walk-in receipt, the new report
      defaults and menus per role

## Phase 6 — Advanced ✅
Built 2026-10-29, one commit per item. Totals at the end: pgTAP 26 files / 458 assertions (Docker
and PGlite), Vitest 94 tests, Playwright 22 tests, all passing on the local stack.

- [x] Recurring invoices, bills and expenses: *Make recurring* on a document; every n weeks, months
      or years, until a date or a number of times; drafts, or posted (invoices also emailed); runs
      as the member who set it up; failures pause the schedule with the reason; *Use for future
      ones* updates the template. Daily job at `/api/cron` (Vercel Cron) with an email outbox
      ([ADR-0014](adr/0014-scheduled-jobs.md)). pgTAP 20 files / 366 assertions; Playwright: make
      recurring → run → posted invoice linked to its schedule.
- [x] Multi-currency: a currency per customer and vendor; exchange rates under Settings ›
      Currencies (latest on or before the date, overridable per document); invoices, credit
      notes, quotes, bills, vendor credits, POs, payments, applied credits and refunds in that
      currency, posted in pesos with realized exchange gains and losses; 2307 in pesos; aging in
      both currencies; PDFs show the peso total ([ADR-0015](adr/0015-multi-currency.md),
      ⚠️ Q29–Q31). pgTAP 21 files / 392 assertions; Playwright: dollar invoice → payment at another
      rate → realized gain. Not built: foreign-currency bank accounts, unrealized revaluation,
      statements in the contact's currency.
- [x] Budgets: Accountant › Budgets, a fiscal year of monthly amounts per income and expense
      account (started blank or from last year's actuals; same amount every month in one click);
      *Budget vs actual* report with differences and % of budget, CSV and PDF. pgTAP 22 files /
      403 assertions; Playwright: edit the plan → see it in the report.
- [x] Payment reminders: Settings › Payment reminders (on/off, up to 6 days before or after the
      due date), opt-out per customer, queued by the daily job and emailed with the invoice PDF
      (each once; a missed day catches up), *Send reminder* by hand on unpaid invoices. pgTAP 23
      files / 413 assertions; Playwright: settings + manual reminder delivered to Mailpit.
- [x] Customer portal and online payments: a private link per customer (created from the customer
      page, shown once, revocable) with open and paid invoices, PDFs and *Pay*; gateways behind one
      interface: PayMongo (GCash, Maya, cards, QR Ph) and a test gateway for development; paid
      events record the customer payment automatically, once ([ADR-0016](adr/0016-customer-portal-and-payments.md)).
      pgTAP 24 files / 429 assertions; Vitest PayMongo signature and amounts; Playwright: portal →
      pay → invoice paid. The PayMongo calls follow its API documentation but have not been run
      against PayMongo itself (needs test keys).
- [x] Sales orders: draft → confirmed (numbered, no ledger effect) → invoiced or closed (and
      reopened); quote → sales order → invoice with the lines, currency and reference carried over;
      PDF "SALES ORDER". pgTAP 25 files / 442 assertions; Playwright: confirm → convert to invoice.
      Not built: partial invoicing and back orders.
- [x] Approvals (maker-checker, Q13): Settings › Approvals picks the document types and an
      optional amount; posting by a member who can't approve sends the document for approval (no
      number, no ledger entry); Admins and Accountants approve (it posts) or reject with a reason,
      from the document or the Approvals page; the submitter can withdraw. pgTAP 26 files / 458
      assertions; Playwright: staff's large bill → accountant approves → numbered and posted.

Earlier phases moved these here; they are **not built** and wait for a decision at this review:
comments on documents (Phase 3 note); customer statement PDF/email (Phase 2 note); scheduled or
emailed reports (Phase 4 note); foreign-currency bank and e-wallet accounts, their statement import
and reconciliation, and transfers between currencies (Phase 5 note); unrealized FX revaluation
(optional in the plan). Also open from Phase 6: partial invoicing of sales orders, statements in a
customer's currency, multi-level approvals, more payment gateways (Xendit, Dragonpay).

### After the Phase 6 review (product owner feedback, 2026-11-12)
Phase 6 approved. The accountant questions (ARCHITECTURE §10) will be answered later; their
working assumptions stay in place until then.
- [x] **Payment methods instead of a gateway.** PayMongo is not needed. The portal's *Pay* shows
      the organization's accepted payment methods (QR code images, bank and e-wallet account
      names and numbers, instructions), and the customer can **report a payment** (amount,
      reference no., screenshot); staff confirm it, which records the customer payment, or
      decline it. Replaces Settings › Online payments with Settings › Payment methods.
- [x] **Header shortcuts:** a *+ New* menu next to search (quote, sales order, invoice, sales
      receipt, customer, expense, purchase order, bill, payment made, vendor, transfer, money
      account; items, BOMs and stock transfers once Phase 7 adds them), Settings moved there, and
      a notifications bell (overdue invoices, bills due, approvals waiting, reported payments,
      paused schedules).
- [x] **Money accounts at setup:** onboarding asks which accounts the business uses (banks such
      as BPI, e-wallets such as GCash, cash register, Undeposited Funds) and creates them.
      Built: `/o/[orgSlug]/setup/accounts` after onboarding, `setup_money_accounts`.
- [x] **Attachments on every document** (quotes, sales orders, invoices, sales receipts, credit
      notes, expenses, purchase orders, bills, vendor credits, payments, journals, transfers):
      at most 5 files of 10 MB each. Built: the Attachments card on every document page (images,
      PDF, Excel, Word, CSV), `private.check_attachment_limit`, attaching needs
      `attachments.files.manage`. Files are added after the first save (the card is on the
      document page, not the form).

## Phase 7 — Inventory & manufacturing ✅
Built 2026-11-12, one commit per part (items and processes, fleet, stock, production). Totals at
the end: pgTAP 32 files / 536 assertions (Docker and PGlite), Vitest 91 tests, Playwright 29
tests, all passing on the local stack with the seed.

The *Items* menu becomes **Inventory**, holding Items, Warehouses / locations, Stock (on hand,
adjustments, transfers), BOMs, Processes, Fleet and Production. Design: ARCHITECTURE §5.7,
ADR-0010 (weighted average by default, FIFO as an option), posting rules §8.4.
- [x] **Items upgrade:** image; what the item is for — *Sell*, *Purchase*, *Make* (any
      combination); sales and purchase information each with price, account, description and
      tax (purchase also a preferred vendor); income account = the default sales account, a
      sub-account of it (e.g. a product category) or one just for the item, created on the spot;
      *Track inventory* toggle; unit of measure from a standard list, with new units addable;
      for *Make* items the processes used (3D printing, CNC cutting, …, addable); *Show in POS*
      for sell items. Built: `/inventory/items` (full-page form), `save_item`.
- [x] **Warehouses and locations;** stock movements ledger (append-only); stock on hand and
      valuation by item and warehouse; inventory adjustments; transfers between warehouses
      (optionally by a delivery vehicle); bills and expenses of tracked items post to Inventory,
      invoices and sales receipts post COGS; weighted average or FIFO. Built: `/inventory/stock`,
      `/inventory/adjustments`, `/inventory/transfers`, `/inventory/warehouses`,
      Settings › Inventory; stock card per item. Backdated recosting: ⚠️ Q21.
- [x] **Processes** with a cost per hour, per unit of material, or a fixed cost per run.
      Built: `/inventory/processes`, also addable from the item form.
- [x] **BOMs** (materials and process steps) and **production orders** that consume materials,
      absorb process cost and add finished goods to stock. Built: `/inventory/boms`,
      `/inventory/production` (planned → completed, actual hours and units).
- [x] **Fleet:** delivery vehicles (plate, driver, capacity; used on transfers) and machines /
      equipment (status, the process they run, hourly rate). Built: `/inventory/fleet`.
- Later: lots and serial numbers, units-of-measure conversions, back orders.

Decided at the review (2026-11-13, product owner: "go with your recommendations"):
- Costing at posting stays (no recost job for now); Q21 stays open for the accountant.
- Production stays one step; multi-step work orders wait until requested.
- Applied Production Costs (5200) stays a contra expense under cost of sales, to be confirmed by
  the accountant.
- Staff keep creating sales categories from the item form.

The questions as asked:
- ⚠️ Q21 (ARCHITECTURE §10): stock is costed when a document posts; a backdated bill does not
  recost sales already made, and with FIFO a bill whose stock was sold can't be voided or edited
  first. Is that acceptable, or is a recost job needed?
- Production is one step (materials in, finished goods out on completion). Multi-step work orders
  with work in progress and production variances wait until requested.
- Applied Production Costs (5200) is credited with the process costs absorbed into stock; the
  real labor and machine costs are expensed as usual. The accountant should confirm this
  presentation (a contra expense under cost of sales).
- Staff may create income accounts (sales categories) from the item form; only accountants
  manage the rest of the chart. Keep, or limit to accountants?
- Not yet in the forms: choosing a warehouse per line (one warehouse per document for now), lots
  and serial numbers, and stock reorder points.

## Phase 8 — Point of sale 🟨 built, in review
Built 2026-11-13/14. Design: ARCHITECTURE §5.8. Totals at the end: pgTAP 33 files / 554 assertions
(Docker and PGlite), Vitest 91 tests, Playwright 31 tests, all passing on the local stack with the seed.
- [x] **Registers** (Settings › Point of sale): warehouse, cash drawer account, card account,
      receipt footer.
- [x] **Till** (`/pos`): tap, search or scan items (barcode or SKU), quantities, % off, stock on
      hand, VAT preview with the TS tax mirror; walk-in or a chosen customer.
- [x] **Payment**: cash with quick amounts and change, card, GCash / Maya / bank through the
      payment methods (QR shown on screen) with a reference number. Each sale posts as a sales
      receipt from the register's warehouse (stock and COGS follow), approvals skipped.
- [x] **Receipt** for 80 mm printers (`/print/pos/...`), from the tax profile and reference
      wording.
- [x] **Sessions**: open with a float, close with a cash count; over / short posts to 6250 Cash
      Over and Short; session list and summary by payment (`/pos/sessions`).
- [x] **Cashier role**: point of sale only; lands on the till; demo user cashier@ledgerflow.test.
- Not built: refunds and exchanges at the till (void the sales receipt in the back office), split
  payments, offline mode, cash drops / paid-outs during a session, BIR POS features (⚠️ Q22).

To decide at this review:
- ⚠️ Q22: BIR POS requirements and receipt wording; whether cashiers may give discounts.
- Bayani's demo prices exclude VAT (its "prices include VAT" default is off), so the till adds
  12%. Retail shops usually price VAT-inclusive: keep following the organization default, or add
  a per-register setting?
- Cashiers are hidden from the books in the menus and dashboard, but as members RLS still lets
  them read documents through the API (as Read-only members can). Tighten RLS for cashiers?

## Phase 9 — Public API ⬜ planned (product owner note, 2026-11-14)
So other software and AI can read and write entries. Not started; scope to confirm at planning.
- Versioned REST API (`/api/v1/...`) in front of the existing RPCs (`save_*_document`,
  `post_document`, `pos_sale`, report RPCs). Not Server Actions, and not raw PostgREST, so the
  schema can change without breaking callers.
- Auth: OAuth, or per-user scoped tokens (hashed, revocable, listed in Settings). Calls run as
  the user, so RLS and permissions apply. The service role is never used (hard rule).
- Idempotency keys on writes, pagination, rate limits, OpenAPI spec, webhooks (later).
- Audit actor records the token or client ("API", "AI via <client>").
- ⚠️ Open: token scopes; per-org on/off switch; rate limits and pricing.

## Phase 10 — MCP server for AI assistants ⬜ planned
A remote MCP server (HTTP + OAuth), a thin layer over the Phase 9 API. No desktop app needed;
works from Claude.ai, Claude Code and other clients.
- Narrow tools, no raw SQL: e.g. `list_unpaid_invoices`, `create_invoice_draft`,
  `record_payment`, `get_trial_balance`, `search_items`.
- AI writes land as **drafts or pending approval** by default; posting, voiding and payments need
  a human, unless the org sets an explicit AI posting limit.
- Every call audited with the AI client as actor; mistakes fixed by reversal (ADR-0006).
- ⚠️ Open: AI posting limits; which tools ship first; per-user vs per-org connection.

## Phase 11 — Mobile ⬜ planned
- Step 1, PWA: installable, phone and tablet layouts for the till, approvals, dashboard, receipt
  and photo attachments.
- Step 2, native (Expo / React Native) only if needed: offline selling, camera barcode scan,
  Bluetooth printers, push notifications. Uses the Phase 9 API and Supabase auth.
- ⚠️ Open: is offline selling required?

## Phase 12 — Help center and guided setup ⬜ planned (product owner note, 2026-11-14)
A wiki-style help center, and a first-run guide so new users know what to set up and in what
order. Could be pulled forward before Phase 9 if onboarding confusion is the bigger problem.
- **Help center** (`/help`, inside the app and readable without signing in): articles and
  step-by-step tutorials, searchable, grouped by module (Sales, Purchases, Banking, Inventory,
  Point of sale, Reports, Settings). Content as Markdown/MDX in the repo, versioned with the code.
  Each page says which role can do it. Screenshots are refreshed from the seed data.
- **In-context help**: a "?" link on each page and empty state to the matching article.
- **Setup guide** as an **onboarding modal with numbered steps** (product owner, 2026-11-14),
  in the order that avoids confusion, each step ticking itself off from real data:
  1. Organization profile and tax profile (VAT or non-VAT, TIN, address)
  2. Chart of accounts check, and money accounts (cash, bank, e-wallets)
  3. Users and roles (including the Cashier)
  4. Customers and suppliers
  5. Items, units and prices (then warehouses, opening stock and costing method if tracking stock)
  6. Opening balances, and bank import or feed
  7. Payment methods, numbering and document templates
  8. Point of sale registers (if selling at a counter)
  9. First invoice, first payment, first report
- **Ideal workflows** (short tutorials with a diagram each): quote to invoice to payment;
  bill to payment; month-end close (bank reconciliation, review, VAT and withholding reports);
  retail day at the till (open, sell, close, over/short); stock purchase to sale to cost of goods;
  production order from BOM to finished goods; correcting a mistake by void and reversal.
- **Onboarding modal behaviour:**
  - Opens automatically on first sign-in to a new organization; a progress bar and a step list
    (1 of 9) on the side; **Back / Next / Skip step** buttons.
  - Each step has a short explanation, the flowchart where useful, and a button that goes straight
    to the screen (e.g. "Add a bank account"). Closing the screen returns to the modal at the
    same step.
  - A step shows a tick when its data exists (checked from the database, not just clicked), so it
    stays correct if the user does the work elsewhere.
  - Can be minimised to a small "Setup 4/9" chip in the header, and reopened from there or
    from Help; "Don't show again" is per user. Steps need the right role (others see them
    greyed out with who can do it).
  - Step 1 asks the business type (service, trading, retail, manufacturer), which hides steps that
    do not apply (no stock or POS steps for a service business).
  - Mobile: full-screen sheet with the same steps.
- **How workflows are presented** (product owner, 2026-11-14): each ideal workflow is a
  **flowchart plus plain-language text**, shown at the start (first-run walkthrough, before the
  checklist) and again in the help center. Same source for both, so they never differ.
  - A flowchart per workflow (Mermaid in the Markdown, rendered in the app), with each box linking
    to the screen or article for that step, and the step you are on highlighted in the walkthrough.
  - Under each chart, short text per step: what to do, why it matters, who does it, and what
    posts to the books (so users learn the accounting, not only the clicks).
  - Common mistakes and "what if" branches (e.g. wrong amount: void and re-enter) as side notes.
  - The first-run walkthrough shows only the workflows that fit the business type chosen at
    sign-up; the rest are in Help.
- **Per-business-type starters** (service, trading, retail, manufacturer): which steps to skip
  or do first.
- Wording stays in reference data where it is tax wording; no tax rules in prose that could go
  stale (link to the rule or §10 instead).
- ⚠️ Open: public help site vs in-app only; languages (English and Filipino?); who maintains
  the articles; short videos.

## Future — Data migration and bulk import (product owner note, 2026-10-29; not scheduled)
Move a business onto LedgerFlow from Zoho Books, QuickBooks (Online or Desktop) or spreadsheets.
- **Bulk CSV import for every record type**, with a downloadable template, column mapping (as the
  bank statement import does), a preview, row-by-row errors and dedupe on re-import:
  chart of accounts, opening balances, customers and vendors (already importable), items (already
  importable), invoices, sales receipts, credit notes, bills, expenses, vendor credits, payments
  and their applications, manual journals. Documents import as drafts or posted, through the same
  RPCs as the screens, so tax, numbering, the lock date and the ledger rules all apply.
- **Migration from Zoho Books / QuickBooks**: read their standard exports (CSV/XLS) or their
  APIs with the user's consent (OAuth), map their accounts, tax codes and ATCs to LedgerFlow's,
  and keep their document numbers as references. Two approaches to choose between: full history
  (every transaction) or cut-over (opening balances at a date plus open invoices and bills, the
  usual and simpler path).
- **Attachments**: bring receipts and files along (from the export archive or the API) into the
  private attachments bucket, linked to their documents; plus a bulk upload that matches files to
  documents by number in the file name.
- A migration report: counts and totals per type, trial balance compared with the source's, and
  anything skipped.
- To decide: which source systems and versions first; full history or cut-over; whether
  migrated tax data needs to reconcile to filed BIR returns.

## Point of sale (POS) — product owner note, 2026-10-29 (scheduled as Phase 8 on 2026-11-12)
- A POS screen that turns the web app into a till: pick items (search or barcode), quantities and
  prices from the item list, take payment (cash with change, GCash/Maya, card) and print or send
  the receipt. Each sale posts as a **sales receipt** (built after Phase 5), so the ledger, VAT
  and reports need no changes.
- Role-based: a cashier role that can use the POS (and perhaps see its own sales) but not the
  books, through the existing permission model (`roles` / `role_permissions`), e.g. a new
  `pos.sales.create` permission; open/close a till session with a cash count.
- Needs inventory (Phase 7) for stock on hand; works without it for services and non-stock items.
- To decide with the product owner and accountant: BIR rules for POS/CRM machines and
  e-receipts (permit to use, Z-readings) — likely part of ⚠️ Q3.

## Deferred / parking lot
- Custom roles UI (schema supports it from Phase 1)
- Dimensions (projects, cost centers, tags)
- BIR e-invoicing (EIS) integration and CAS-related outputs (books of accounts printouts) — pending Q3
- Government VAT withholding, senior/PWD discounts — pending Q15/Q16
- Unrealized FX revaluation
- Audit log partitioning / archiving
