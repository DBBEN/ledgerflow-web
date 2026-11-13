# LedgerFlow — Architecture

> Living document. **Every migration that changes the schema must update the ERDs in this file
> and `docs/SCHEMA_CHANGELOG.md` in the same commit.**
>
> Status: **Phase 0 approved 2026-10-28** (data-model questions Q1, Q2, Q4, Q12, Q13, Q14 decided as the
> defaults below). Phases 1–6 approved; Phase 7 (inventory and manufacturing) is next — see §5.0 for which
> tables exist. Items marked
> ⚠️ are assumptions that need confirmation (see [§10 Open questions](#10-open-questions--assumptions-needing-confirmation)).

## Contents

1. [Goals and principles](#1-goals-and-principles)
2. [System overview](#2-system-overview)
3. [Folder structure and module boundaries](#3-folder-structure-and-module-boundaries)
4. [Data model conventions](#4-data-model-conventions)
5. [ERD](#5-erd)
6. [Ledger mechanics](#6-ledger-mechanics)
7. [Tax engine](#7-tax-engine)
8. [Posting rules](#8-posting-rules)
9. [RLS strategy and permission model](#9-rls-strategy-and-permission-model)
10. [Open questions / assumptions needing confirmation](#10-open-questions--assumptions-needing-confirmation)

---

## 1. Goals and principles

LedgerFlow is a multi-tenant, double-entry accounting web app for Philippine SMEs, designed so other
countries can be added through reference data instead of code changes.

| Principle | What it means in practice |
|---|---|
| Ledger is the source of truth | Every financial document posts a balanced `journal_entry`. Reports, balances and aging read `journal_lines`, never document totals. |
| The database enforces invariants | Balance, period lock, immutability, tenant isolation and numbering are enforced by Postgres (constraints, triggers, RLS), so a bug in app code can't corrupt the books. |
| Atomic business operations | Posting, voiding, payment allocation and number assignment are single Postgres functions (RPC), each one transaction. |
| Append-only history | Posted entries are never updated or deleted. Corrections are reversals. Every change is written to `audit_log` by triggers. |
| Rules are data | Tax rates, invoice wording, chart-of-accounts templates and report layouts live in reference tables seeded by migrations, keyed by country. |
| Built to extend | One generic `documents` supertype links to downstream effects (journal entries now, stock movements later), so inventory and manufacturing slot in without changing sales/purchase tables. |

## 2. System overview

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js client components<br/>(RHF + Zod, TanStack Query)"]
  end
  subgraph Vercel["Next.js server (Node runtime)"]
    RSC["Server Components<br/>(reads)"]
    SA["Server Actions<br/>(writes: validate with Zod, call RPC)"]
    PDF["Route handlers<br/>PDF render (@react-pdf) and email (Resend)"]
  end
  subgraph Supabase
    AUTH["Auth<br/>(email+password, magic link)"]
    PG[("Postgres<br/>RLS on every table<br/>RPC: post / void / allocate")]
    ST["Storage<br/>(attachments, receipts, logos)"]
  end
  CRON["Vercel Cron<br/>(daily)"]
  UI --> RSC
  UI --> SA
  RSC -->|"user JWT"| PG
  SA -->|"user JWT"| PG
  PDF -->|"user JWT"| PG
  PDF --> ST
  UI -->|"signed upload URL"| ST
  SA --> AUTH
  CRON -->|"GET /api/cron + secret"| JOB["/api/cron<br/>(recurring docs, reminders, email outbox)"]
  JOB -->|"service role (server only)"| PG
```

- **All database access from Next.js uses the signed-in user's JWT** (`@supabase/ssr`), so RLS applies
  to every query. The exceptions are the server-only entry points without a signed-in user: the
  scheduled job (`/api/cron`, [ADR-0014](adr/0014-scheduled-jobs.md)) and the customer portal
  (`/portal/[token]`, [ADR-0016](adr/0016-customer-portal-and-payments.md),
  [ADR-0017](adr/0017-payment-methods-and-reported-payments.md)). They use the service role through
  the `server-only` module `src/lib/supabase/admin.ts` and call only functions granted to
  `service_role`, each checking its own secret (cron secret, link token). The key is never bundled
  for the client, and `anon` executes nothing.
- **Next.js 16 specifics:** `src/proxy.ts` (Next 16's name for middleware) refreshes the Supabase
  session and redirects signed-out visitors; pages and actions verify the user again with
  `getClaims()`. `cacheComponents` is **off**: every page is per-user and per-organization, so pages
  render dynamically and Server Actions call `revalidatePath`.
- **Reads:** Server Components query Postgres directly (views and RPCs for reports). TanStack Query is
  used only for client-side interactive data (search-as-you-type, line-item pickers, dashboards that refresh).
- **Writes:** a Server Action parses input with the shared Zod schema, then calls one RPC. The RPC
  re-validates and does the work in one transaction. The client never makes several calls that must
  succeed together.
- **The active organization is in the URL** (`/o/[orgSlug]/...`), which makes switching orgs, deep links
  and multiple tabs on different orgs work. RLS still checks membership on every row.

## 3. Folder structure and module boundaries

```text
ledgerflow-web/
├─ CLAUDE.md
├─ docs/
│  ├─ ARCHITECTURE.md        # this file
│  ├─ ROADMAP.md
│  ├─ SCHEMA_CHANGELOG.md
│  └─ adr/                   # NNNN-title.md
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/            # timestamped SQL, the only way the schema changes
│  ├─ seed.sql               # demo data: 2 orgs (VAT + non-VAT), users, transactions
│  ├─ tests/                 # pgTAP: RLS, balance trigger, posting rules, lock date
│  └─ (no Edge Functions: scheduled work runs from /api/cron, ADR-0014)
├─ src/
│  ├─ app/
│  │  ├─ (auth)/             # login, signup, forgot-password, invite/[token]
│  │  ├─ auth/               # callback (magic link / confirm / reset), update-password
│  │  ├─ onboarding/         # create org + tax profile
│  │  ├─ o/[orgSlug]/        # authenticated app shell, one segment per module
│  │  │  ├─ dashboard/  accountant/  settings/   (Phase 1)
│  │  │  └─ sales/  purchases/  banking/  items/  reports/   (later phases)
│  │  └─ api/                # route handlers: pdf, exports, cron (scheduled job)
│  ├─ features/<module>/     # colocated feature code (see below)
│  ├─ components/
│  │  ├─ ui/                 # shadcn/ui primitives (generated)
│  │  ├─ app-shell/          # sidebar, org switcher, user menu, mobile nav
│  │  └─ shared/             # app-wide composites: Money, PageHeader, ConfirmButton, StatusBadge, ...
│  ├─ lib/
│  │  ├─ supabase/           # server.ts, client.ts, proxy.ts (session refresh), rpc-args.ts
│  │  ├─ money/              # decimal.js wrappers, currency formatting, rounding policy
│  │  ├─ tax/                # TS mirror of the tax calculation (Phase 2)
│  │  ├─ auth.ts, org-context.ts, permissions.ts, errors.ts, action.ts
│  │  └─ db.types.ts         # generated: supabase gen types (or the PGlite generator)
│  └─ proxy.ts               # Next 16 proxy (formerly middleware): session refresh, auth redirect
├─ scripts/pglite/           # run migrations + pgTAP tests and generate types without Docker
├─ e2e/                      # Playwright specs
└─ tests/fixtures/           # golden fixtures shared by Vitest + pgTAP (tax, posting) — Phase 2
```

**Feature module layout** (`src/features/<module>/`, e.g. `sales/invoices`):

```text
features/sales/invoices/
├─ schemas.ts        # Zod schemas: shared by the form (client) and the action (server)
├─ actions.ts        # 'use server' — parse → call RPC → revalidate
├─ queries.ts        # server-side reads (RSC), typed by db.types.ts
├─ components/       # InvoiceForm, InvoiceTable, InvoiceStatusBadge, ...
├─ pdf/              # @react-pdf template, reads wording from DB config
└─ *.test.ts         # Vitest, next to the code it tests
```

**Module boundaries**

| Module | Owns | May depend on |
|---|---|---|
| `core` (tenancy, auth, settings, roles) | organizations, members, roles, sequences, audit | — |
| `ledger` (accountant) | accounts, journal entries/lines, manual journals, lock date, opening balances | core |
| `tax` | tax profiles, tax codes, wording/templates, withholding certificates | core, ledger |
| `contacts`, `items` | customers/vendors, items | core, tax |
| `sales`, `purchases` | documents of their types, allocations | core, ledger, tax, contacts, items |
| `banking` | bank accounts, imports, matching, reconciliation | core, ledger, sales, purchases |
| `reports` | read-only views/RPCs over the ledger | ledger (+ contacts/items for grouping) |
| `inventory`, `manufacturing` (planned) | stock movements, warehouses, BOMs | core, ledger, items, documents |

Rules: features never import another feature's `components/` internals; shared UI goes to
`components/shared`. Cross-module writes happen only through RPCs (e.g. sales calls
`post_document`, never inserts into `journal_lines`).

## 4. Data model conventions

| Topic | Convention |
|---|---|
| Keys | `id uuid primary key default gen_random_uuid()` on every table. |
| Tenancy | Every business table has `organization_id uuid not null`. Every table also has `unique (id, organization_id)`, and **intra-tenant foreign keys are composite** (`(x_id, organization_id) references x(id, organization_id)`), so a row can never reference another tenant's row, even through a buggy function. |
| Global reference data | Tables with no `organization_id` (currencies, tax jurisdictions, templates, permissions) are readable by any authenticated user and writable only by migrations. |
| Money | `numeric(19,4)`. Quantities `numeric(19,6)`. Tax rates `numeric(9,6)` stored as a fraction (`0.12`). Exchange rates `numeric(19,10)`, expressed as *base currency per 1 unit of document currency*. Display rounding follows `currencies.minor_units`. See [ADR-0009](adr/0009-money-and-rounding.md). |
| Dates | Accounting dates are `date` (the org's local calendar, default `Asia/Manila`). Timestamps are `timestamptz`. |
| Enums | Postgres enums for closed sets that the code branches on (`account_type`, `document_type`, `item_type`). Lookup tables for sets users configure (payment terms, tax codes). |
| Timestamps / actors | `created_at`, `created_by`, `updated_at`, `updated_by` on mutable tables (set by trigger from `auth.uid()`). |
| Deletion | Posted financial rows: never deleted (reverse/void). Drafts: hard-deletable. Master data (accounts, contacts, items): archived with `is_active = false`; hard delete only if unreferenced (FK `on delete restrict`). |
| Schemas | `public`: tables + RPCs exposed through PostgREST. `private`: helper functions (RLS helpers, trigger functions) not exposed through the API. |
| Naming | snake_case, plural table names, `<table>_<cols>_idx`, `<table>_<rule>_chk`. RPCs are verbs: `post_document`, `void_document`, `allocate_payment`. |

## 5. ERD

Entities are split by section. A table drawn in more than one section is the same table; only
key columns are repeated. `organization_id` is present on every org-scoped table even where it is
omitted from a diagram for space. The diagrams show the **target model**; §5.0 lists what exists.

### 5.0 Build status

| Status | Tables |
|---|---|
| ✅ Built (Phase 1) | Reference: `currencies`, `tax_jurisdictions`, `permissions`, `system_role_permissions`, `coa_templates`, `coa_template_accounts`, `tax_code_templates`, `document_wording_templates`, `document_type_defaults`. Tenancy: `profiles`, `organizations`, `organization_settings`, `branches`, `roles`, `role_permissions`, `organization_members`, `organization_invitations`, `audit_log`. Ledger/tax: `accounts`, `payment_terms`, `tax_profiles`, `tax_codes`, `document_sequences`, `documents`, `document_lines`, `journal_entries`, `journal_lines`; view `account_balances`. |
| ✅ Built (Phase 2) | `contacts`, `contact_persons`, `contact_addresses`, `items`, `document_relations`, `allocations`, `withholding_certificates` and `withholding_certificate_lines` (received side), `email_messages`; the sales columns of `documents` / `document_lines`; `journal_lines.contact_id` and `open_item_document_id`. Functions `calculate_lines`, `ar_aging`, `customer_statement`, and for the dashboard `cash_balance`, `dashboard_monthly`, `expenses_by_account`. |
| ✅ Built (Phase 3) | `attachments` (on documents; private Storage bucket `attachments`); `contacts.default_purchase_withholding_code_id`; `documents.withholding_on_payment`; `document_lines.withholding_base`; the issued side of `withholding_certificates` (`issued_date`) and document-based `withholding_certificate_lines` (`document_id`). Functions `save_purchase_document`, `save_vendor_payment`, `set_purchase_order_status`, `convert_purchase_order_to_bill`, `ap_aging`, `vendor_statement`; `apply_credit`, `remove_allocation`, `refund_credit` serve both AR and AP. |
| ✅ Built (Phase 4) | Reference: `tax_report_definitions`. No business tables. Report functions (all `security invoker`, reading `journal_lines`): `profit_and_loss` (accrual or cash basis), `account_balances_at`, `account_summary`, `cash_flow`, `sales_by`, `expenses_by`, `ledger_lines`, `vat_summary`, `vat_by_contact`, `withholding_summary`, `percentage_tax_summary`, `vat_threshold_status`, `global_search`. |
| ✅ Built (Phase 5) | `bank_accounts`, `bank_statement_imports`, `bank_transactions`, `bank_transaction_matches`, `bank_rules`, `bank_reconciliations`, `bank_reconciliation_lines`; `documents.transfer_account_id`. RPCs `save_bank_account`, `save_transfer`, `import_bank_transactions`, `save_bank_rule`, `delete_bank_rule`, `match_bank_transaction`, `categorize_bank_transaction`, `exclude_bank_transaction`, `undo_bank_transaction`, `start_reconciliation`, `set_reconciliation_lines`, `complete_reconciliation`, `undo_reconciliation`; reads `bank_accounts_overview`, `bank_register`, `bank_match_candidates`, `reconciliation_lines`. |
| ✅ Built (Phase 6) | `recurring_schedules`, `documents.recurring_schedule_id`, `email_outbox`. RPCs `save_recurring_schedule`, `set_recurring_schedule_status`, `delete_recurring_schedule`, `run_recurring_schedules`; service role only: `run_due_recurring_schedules`, `claim_outbox_emails`, `complete_outbox_email`. |
| ✅ Built (Phase 6) | Multi-currency: `exchange_rates`, `allocations.fx_gain_loss`; contacts' currency editable until they have documents. Functions `exchange_rate_on`; `ar_aging` / `ap_aging` add `currency_code`, `total_fc`, `balance_fc` (ADR-0015). |
| ✅ Built (Phase 6) | Budgets: `budgets`, `budget_lines` (§5.2). RPCs `save_budget`, `delete_budget`; reads `account_monthly_actuals`, `budget_vs_actual`. |
| ✅ Built (Phase 6) | Payment reminders: `organization_settings.payment_reminders`, `contacts.send_reminders`, `payment_reminders`; service role only `queue_payment_reminders`. |
| ✅ Built (Phase 6) | Customer portal: `customer_portal_links`; RPCs `create_portal_link`, `revoke_portal_link`; service role only `portal_summary`, `portal_document`. Payment methods (follow-up, ADR-0017): `payment_methods`, `payment_reports`; RPCs `save_payment_method`, `delete_payment_method`, `confirm_payment_report`, `decline_payment_report`; service role only `portal_payment_method_qr`, `portal_report_payment`, `portal_organization`. (The gateway's `payment_intents` was removed.) |
| ✅ Built (Phase 6) | Sales orders: no new tables (`document_type = sales_order`). RPCs `set_sales_order_status`, `convert_quote_to_sales_order`, `convert_sales_order_to_invoice`; `save_sales_document` and `post_document` take sales orders. |
| ✅ Built (Phase 6) | Approvals: `organization_settings.approvals`; `documents.submitted_at/_by`, `approved_at/_by`, `approval_note`; status `pending_approval` used. RPCs `approve_document`, `reject_document`, `withdraw_approval_request`. |
| ✅ Built (Phase 7) | Items upgrade (§5.7): `items.can_sell/can_purchase/can_make/show_in_pos/purchase_description/preferred_vendor_id/image_path`, `item_type = inventory` allowed; `standard_units`, `units_of_measure`, `processes`, `item_processes`. RPCs `save_item`, `save_process`, `add_unit_of_measure`, `create_income_account`. |
| ✅ Built (Phase 7) | Fleet: `fleet_assets` (vehicles and machines). RPC `save_fleet_asset`. |
| ✅ Built (Phase 7) | Stock: `warehouses`, `stock_movements`, `cost_layers`, `cost_layer_consumptions`; `document_lines.warehouse_id/to_warehouse_id/stock_direction`, `documents.vehicle_id`, `organization_settings.costing_method/allow_negative_stock`. RPCs `save_warehouse`, `save_stock_document`, `save_inventory_settings`; read `stock_on_hand`; trigger `documents_apply_stock`. |
| ✅ Built (Phase 8) | Point of sale (§5.8): `pos_registers`, `pos_sessions`; `documents.pos_session_id/pos_tendered/pos_change`; `items.barcode`; system role `cashier`. RPCs `save_pos_register`, `open_pos_session`, `pos_sale`, `close_pos_session`; read `pos_session_summary`. |
| ✅ Built (Phase 7) | Production: `boms`, `bom_components`, `bom_operations`; `documents.bom_id`, `document_lines.process_id/machine_id`; production orders are `assembly_order` documents (MO-). RPCs `save_bom`, `save_production_order`, `complete_production_order`; trigger `documents_apply_production`. |
| ⬜ Later | `comments`; attachments on contacts, items and bank transactions (with their phases); foreign-currency money accounts and unrealized revaluation; §5.7 (Phase 7+). |

### 5.1 Core / Tenancy

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "has"
  AUTH_USERS ||--o{ ORGANIZATION_MEMBERS : "belongs via"
  ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : "has"
  ORGANIZATIONS ||--o{ ORGANIZATION_INVITATIONS : "has"
  ORGANIZATIONS ||--o{ ROLES : "defines"
  ORGANIZATIONS ||--o{ BRANCHES : "has"
  ROLES ||--o{ ORGANIZATION_MEMBERS : "assigned to"
  ROLES ||--o{ ROLE_PERMISSIONS : "grants"
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : "granted by"
  PERMISSIONS ||--o{ SYSTEM_ROLE_PERMISSIONS : "in system role"
  DOCUMENT_TYPE_DEFAULTS ||--o{ DOCUMENT_SEQUENCES : "default prefix for"
  ORGANIZATIONS ||--o{ DOCUMENT_SEQUENCES : "numbers with"
  BRANCHES ||--o{ DOCUMENT_SEQUENCES : "may scope"
  ORGANIZATIONS ||--o{ PAYMENT_TERMS : "has"
  CURRENCIES ||--o{ ORGANIZATIONS : "base currency"
  CURRENCIES ||--o{ EXCHANGE_RATES : "quoted in"
  ORGANIZATIONS ||--o{ EXCHANGE_RATES : "keeps"
  ORGANIZATIONS ||--o{ AUDIT_LOG : "records"
  ORGANIZATIONS ||--o{ ATTACHMENTS : "stores"
  ORGANIZATIONS ||--o{ COMMENTS : "stores"
  ORGANIZATIONS ||--o{ ORGANIZATION_SETTINGS : "configures"

  AUTH_USERS {
    uuid id PK "Supabase auth.users"
    text email
  }
  PROFILES {
    uuid id PK "= auth.users.id"
    text email "copied at sign-up, for member lists"
    text full_name
    text avatar_path
    uuid last_organization_id "for default redirect"
  }
  ORGANIZATIONS {
    uuid id PK
    text slug UK "used in URL"
    text name "display name"
    text country_code FK "default PH"
    text base_currency FK "default PHP"
    smallint fiscal_year_start_month "1-12"
    text timezone "default Asia/Manila"
    date books_start_date "opening balances dated the day before"
    date lock_date "nullable; no postings on or before"
    text logo_path
    uuid created_by FK
  }
  ORGANIZATION_SETTINGS {
    uuid organization_id PK, FK
    boolean prices_include_tax_default
    boolean withholding_enabled
    text ewt_recognition "on_bill | on_payment"
    text rounding_mode "per_line | per_document"
    jsonb invoice_template "branding, colors, footer"
    jsonb payment_reminders "{enabled, days: offsets from the due date}"
    jsonb approvals "{enabled, document_types, min_amount}"
  }
  BRANCHES {
    uuid id PK
    uuid organization_id FK
    text branch_code "BIR branch code, e.g. 000"
    text name
    jsonb registered_address
    boolean is_head_office
  }
  ORGANIZATION_MEMBERS {
    uuid id PK
    uuid organization_id FK
    uuid user_id FK
    uuid role_id FK
    text status "active | suspended"
    timestamptz joined_at
  }
  ORGANIZATION_INVITATIONS {
    uuid id PK
    uuid organization_id FK
    text email
    uuid role_id FK
    text token_hash UK "sha256 of the link token"
    uuid invited_by FK
    timestamptz expires_at
    timestamptz accepted_at
    uuid accepted_by FK
    timestamptz revoked_at
  }
  ROLES {
    uuid id PK
    uuid organization_id FK
    text name
    text system_key "admin | accountant | staff | read_only | null for custom"
  }
  PERMISSIONS {
    text key PK "e.g. accountant.journals.post"
    text module
    text description
  }
  ROLE_PERMISSIONS {
    uuid role_id PK, FK
    uuid organization_id FK
    text permission_key PK, FK
  }
  SYSTEM_ROLE_PERMISSIONS {
    text system_key PK "admin | accountant | staff | read_only"
    text permission_key PK, FK
  }
  DOCUMENT_TYPE_DEFAULTS {
    document_type document_type PK
    text prefix "INV-, JV-, ..."
    smallint padding
    text label
  }
  DOCUMENT_SEQUENCES {
    uuid id PK
    uuid organization_id FK
    uuid branch_id FK "nullable"
    text document_type
    text prefix "e.g. INV-"
    integer padding "e.g. 5"
    bigint next_value
  }
  PAYMENT_TERMS {
    uuid id PK
    uuid organization_id FK
    text name "Net 30"
    text kind "due_on_receipt | net_days | end_of_month"
    integer days
    boolean is_default
  }
  CURRENCIES {
    text code PK "ISO 4217"
    text name
    smallint minor_units
    text symbol
  }
  EXCHANGE_RATES {
    uuid id PK
    uuid organization_id FK
    text currency_code FK "UK with organization and date; never the base currency"
    date rate_date
    numeric rate "base per 1 foreign"
    text source "e.g. BSP reference rate"
  }
  AUDIT_LOG {
    bigint id PK
    uuid organization_id FK
    text table_name
    uuid record_id
    text action "insert | update | delete"
    uuid actor_id
    timestamptz occurred_at
    jsonb old_data
    jsonb new_data
    text[] changed_columns
  }
  ATTACHMENTS {
    uuid id PK
    uuid organization_id FK
    uuid document_id FK "built for documents; other owners added with their phases"
    text storage_path "{org_id}/{document_id}/{random}-{file}"
    text file_name
    text content_type "jpeg | png | webp | heic | pdf"
    integer size_bytes "max 10 MB"
  }
  COMMENTS {
    uuid id PK
    uuid organization_id FK
    text entity_type
    uuid entity_id
    uuid author_id FK
    text body
  }
```

> `BRANCHES`: decided (Q1). Every org gets a head-office branch (code `000`); the branch selector stays hidden until a second branch exists.

### 5.2 Ledger

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ ACCOUNTS : "chart of accounts"
  ACCOUNTS ||--o{ ACCOUNTS : "parent of"
  ORGANIZATIONS ||--o{ DOCUMENTS : "issues"
  DOCUMENTS ||--o{ JOURNAL_ENTRIES : "posts"
  JOURNAL_ENTRIES ||--|{ JOURNAL_LINES : "contains (>=2, balanced)"
  JOURNAL_ENTRIES |o--o| JOURNAL_ENTRIES : "reverses"
  ACCOUNTS ||--o{ JOURNAL_LINES : "debited / credited"
  CONTACTS |o--o{ JOURNAL_LINES : "subledger party"
  DOCUMENTS |o--o{ JOURNAL_LINES : "open item settled"
  TAX_CODES |o--o{ JOURNAL_LINES : "tax tag for reports"
  ORGANIZATIONS ||--o{ BUDGETS : "plans"
  BUDGETS ||--o{ BUDGET_LINES : "amount per account and month"
  ACCOUNTS ||--o{ BUDGET_LINES : "income / expense"

  ACCOUNTS {
    uuid id PK
    uuid organization_id FK
    text code UK "unique per org"
    text name
    account_type account_type "asset | liability | equity | income | expense"
    account_subtype account_subtype "bank, accounts_receivable, cogs, ..."
    uuid parent_id FK
    text system_key "unique per org: accounts_receivable, output_vat, ..."
    text currency_code "nullable; bank accounts in foreign currency"
    boolean is_active
    boolean allow_manual_posting "false for AR/AP control accounts"
  }
  DOCUMENTS {
    uuid id PK
    document_type document_type
    text number
    date document_date
    document_status status "draft | posted | open | partially_paid | paid | void | ..."
  }
  JOURNAL_ENTRIES {
    uuid id PK
    uuid organization_id FK
    uuid document_id FK "every entry has a source document"
    entry_kind entry_kind "original | reversal | application | fx_revaluation"
    date entry_date
    text currency_code "document currency"
    numeric exchange_rate
    uuid reverses_entry_id FK "set on reversal entries"
    uuid reversed_by_entry_id FK "set once, on the original"
    text memo
    timestamptz posted_at
    uuid posted_by FK
  }
  JOURNAL_LINES {
    uuid id PK
    uuid organization_id FK
    uuid journal_entry_id FK
    smallint line_no
    uuid account_id FK
    numeric debit "base currency, >= 0"
    numeric credit "base currency, >= 0"
    numeric fc_debit "entry currency (= debit when base); 0 on exchange-difference lines"
    numeric fc_credit "entry currency"
    uuid contact_id FK "AR/AP/withholding subledger"
    uuid open_item_document_id FK "invoice/bill/credit this line settles"
    uuid tax_code_id FK
    uuid document_line_id FK "nullable: source line"
    uuid branch_id FK "nullable: future dimension"
    text description
  }
  CONTACTS {
    uuid id PK
  }
  TAX_CODES {
    uuid id PK
  }
  BUDGETS {
    uuid id PK
    uuid organization_id FK
    text name UK "per organization"
    date fiscal_year_start "first day; 12 months"
    text notes
  }
  BUDGET_LINES {
    uuid id PK
    uuid organization_id FK
    uuid budget_id FK
    uuid account_id FK "income or expense"
    date period_start "first of a month in the fiscal year; UK with budget and account"
    numeric amount "income: credits − debits; expense: debits − credits"
  }
```

Notes:
- `journal_entries` has no `status`. A row exists only once posted; drafts live on the source
  document. Void = a reversal entry (`entry_kind = reversal`) plus `reversed_by_entry_id` on the
  original — the only column that may ever change on a posted entry.
- Manual journals, opening balances and transfers are also `documents` (types `journal`,
  `opening_balance`, `transfer`), so every entry has numbering, attachments, comments and a timeline.
- `open_item_document_id` makes AR/AP aging and "balance due" ledger-derived
  ([ADR-0008](adr/0008-open-item-subledger-on-journal-lines.md)).

### 5.3 Sales

Sales and purchases share one document model ([ADR-0003](adr/0003-documents-supertype.md)):
`documents` (header) + `document_lines` (lines) for every type, with `document_type` deciding
behaviour. Payments, credit notes and refunds settle documents through `allocations`.

```mermaid
erDiagram
  CONTACTS ||--o{ CONTACT_PERSONS : "has"
  CONTACTS ||--o{ CONTACT_ADDRESSES : "has"
  CONTACTS ||--o{ DOCUMENTS : "party to"
  PAYMENT_TERMS |o--o{ CONTACTS : "default terms"
  PAYMENT_TERMS |o--o{ DOCUMENTS : "terms"
  TAX_PROFILES ||--o{ DOCUMENTS : "in effect on date"
  DOCUMENTS ||--o{ DOCUMENT_LINES : "has"
  ITEMS |o--o{ DOCUMENT_LINES : "sold as"
  ACCOUNTS ||--o{ DOCUMENT_LINES : "income / expense account"
  TAX_CODES |o--o{ DOCUMENT_LINES : "VAT / pct tax"
  TAX_CODES |o--o{ DOCUMENT_LINES : "withholding"
  DOCUMENTS ||--o{ DOCUMENT_RELATIONS : "converted from"
  DOCUMENTS ||--o{ DOCUMENT_RELATIONS : "converted to"
  DOCUMENTS ||--o{ ALLOCATIONS : "source: payment / credit"
  DOCUMENTS ||--o{ ALLOCATIONS : "target: invoice / bill"
  ALLOCATIONS |o--o| JOURNAL_ENTRIES : "application / FX entry"
  DOCUMENTS ||--o{ EMAIL_MESSAGES : "sent as"
  DOCUMENTS ||--o{ EMAIL_OUTBOX : "waiting to be sent"
  DOCUMENTS ||--o{ PAYMENT_REMINDERS : "reminded"
  EMAIL_OUTBOX |o--o| PAYMENT_REMINDERS : "sent as"
  CONTACTS ||--o{ CUSTOMER_PORTAL_LINKS : "portal link (one active)"
  ORGANIZATIONS ||--o{ PAYMENT_METHODS : "accepts"
  PAYMENT_METHODS }o--|| ACCOUNTS : "recorded in (money account)"
  DOCUMENTS ||--o{ PAYMENT_REPORTS : "payment reported by the customer"
  PAYMENT_METHODS |o--o{ PAYMENT_REPORTS : "paid by"
  PAYMENT_REPORTS |o--o| DOCUMENTS : "confirmed as customer payment"
  DOCUMENTS ||--o{ JOURNAL_ENTRIES : "posts"

  CONTACTS {
    uuid id PK
    uuid organization_id FK
    boolean is_customer
    boolean is_vendor
    text entity_type "individual | corporation (picks the ATC)"
    text display_name
    text company_name
    text tin
    text tin_branch_code
    text vat_status "vat_registered | non_vat | exempt | unknown"
    text currency_code
    uuid payment_terms_id FK
    numeric credit_limit
    boolean is_withholding_agent "customer withholds from us"
    boolean send_reminders "payment reminders (Phase 6)"
    uuid default_sales_withholding_code_id FK
    uuid default_purchase_withholding_code_id FK "Phase 3"
    text email
    text phone
    text website
    text notes
    boolean is_active
  }
  CONTACT_PERSONS {
    uuid id PK
    uuid contact_id FK
    text name
    text email
    text phone
    text position
    boolean is_primary
  }
  CONTACT_ADDRESSES {
    uuid id PK
    uuid contact_id FK
    text kind "billing | shipping"
    text line1
    text city
    text province
    text postal_code
    boolean is_default "one per kind"
  }
  ITEMS {
    uuid id PK
    uuid organization_id FK
    item_type item_type "service | non_inventory | inventory (tracked, Phase 7)"
    text sku UK
    text name
    text unit "code from standard_units or units_of_measure"
    text image_path "attachments bucket, {org}/items/"
    boolean can_sell "Phase 7"
    boolean can_purchase "Phase 7"
    boolean can_make "Phase 7"
    boolean show_in_pos "Phase 7, sell items only"
    text description "on sales documents"
    numeric sales_price
    uuid sales_account_id FK "income; null = default Sales"
    uuid sales_tax_code_id FK "default VAT code"
    text purchase_description "Phase 7"
    numeric purchase_price
    uuid purchase_account_id FK "null for tracked items"
    uuid purchase_tax_code_id FK
    uuid preferred_vendor_id FK "Phase 7"
    uuid inventory_account_id FK "tracked items"
    uuid cogs_account_id FK "tracked items"
    boolean is_active
  }
  DOCUMENTS {
    uuid id PK
    uuid organization_id FK
    document_type document_type "quote, sales_order, invoice, sales_receipt, credit_note, customer_payment, customer_refund, ..."
    document_status status "draft, posted, open, partially_paid, paid, void, accepted, ..."
    text number "assigned on first post"
    text reference "PO no., OR no."
    date document_date
    date due_date
    date expiry_date "quotes"
    uuid contact_id FK
    uuid branch_id FK
    uuid tax_profile_id FK "resolved from date"
    text currency_code
    numeric exchange_rate
    boolean prices_include_tax
    uuid payment_terms_id FK
    uuid cash_account_id FK "payments, refunds, expenses"
    text payment_method
    numeric subtotal
    numeric discount_total
    numeric vatable_amount
    numeric vat_exempt_amount
    numeric zero_rated_amount
    numeric tax_total
    numeric withholding_total "expected CWT (invoice) or withheld (payment)"
    numeric percentage_tax_total "non-VAT accrual"
    numeric total
    numeric balance_due "cache; open item from the ledger"
    uuid recurring_schedule_id FK "the schedule that created it"
    timestamptz submitted_at "sent for approval"
    uuid submitted_by FK
    timestamptz approved_at
    uuid approved_by FK
    text approval_note "why it was rejected"
    jsonb contact_snapshot "customer name, TIN, address when posted"
    text notes
    text terms_text
    timestamptz sent_at
    boolean is_opening "opening invoice"
    uuid current_entry_id FK "latest original entry"
  }
  DOCUMENT_LINES {
    uuid id PK
    uuid document_id FK
    smallint line_no
    uuid item_id FK
    text description
    numeric quantity
    numeric unit_price
    numeric discount_rate
    numeric line_amount "as entered, after discount"
    uuid account_id FK
    numeric debit "journal-type documents only"
    numeric credit "journal-type documents only"
    uuid tax_code_id FK
    text vat_treatment "snapshot"
    numeric tax_rate "snapshot"
    numeric net_amount "excl. tax, after discount"
    numeric tax_amount
    numeric gross_amount
    uuid withholding_code_id FK
    numeric withholding_rate "snapshot"
    numeric withholding_amount "base = net_amount"
    uuid warehouse_id FK "planned"
  }
  DOCUMENT_RELATIONS {
    uuid id PK
    uuid from_document_id FK
    uuid to_document_id FK
    text relation "converted_to | credit_for | copied_from | recurring_instance"
  }
  ALLOCATIONS {
    uuid id PK
    uuid organization_id FK
    uuid source_document_id FK "payment, credit note, vendor credit"
    uuid target_document_id FK "invoice, bill, refund"
    date allocation_date
    numeric amount "settled, incl. withholding"
    numeric withholding_amount "sales-side CWT, or EWT on payment"
    uuid withholding_code_id FK
    numeric fx_gain_loss "base currency, Phase 6"
    uuid journal_entry_id FK "payment entry or one application entry"
    timestamptz reversed_at
  }
  EMAIL_MESSAGES {
    uuid id PK
    uuid organization_id FK
    uuid document_id FK
    text_array to_addresses
    text subject
    text provider "resend | mailpit | log | none"
    text provider_message_id
    text status "sent | failed | logged"
    text error
    uuid sent_by FK "null when sent by the scheduled job"
  }
  EMAIL_OUTBOX {
    uuid id PK
    uuid organization_id FK
    uuid document_id FK
    text kind "document | reminder"
    text_array to_addresses
    text status "pending | processing | done | failed"
    integer attempts
  }
  PAYMENT_REMINDERS {
    uuid id PK
    uuid organization_id FK
    uuid document_id FK "the invoice"
    integer offset_days "days from the due date; UK with the invoice"
    uuid outbox_id FK
    timestamptz queued_at
  }
  CUSTOMER_PORTAL_LINKS {
    uuid id PK
    uuid organization_id FK
    uuid contact_id FK
    text token_hash UK "sha256 of the link token"
    timestamptz revoked_at
    timestamptz last_viewed_at
  }
  PAYMENT_METHODS {
    uuid id PK
    uuid organization_id FK
    text kind "bank | e_wallet | qr | other"
    text name "BPI Savings, GCash, ..."
    text account_name
    text account_number
    text instructions
    text qr_path "private storage: org/payment-methods/..."
    uuid deposit_account_id FK "money account"
    boolean is_active
  }
  PAYMENT_REPORTS {
    uuid id PK
    uuid organization_id FK
    uuid document_id FK "invoice"
    uuid payment_method_id FK
    numeric amount "up to the balance"
    date paid_on
    text reference
    text proof_path "private storage: org/payment-reports/..."
    text status "pending | confirmed | declined"
    uuid payment_document_id FK "customer payment recorded"
    text decline_reason
  }
  TAX_PROFILES {
    uuid id PK
  }
  TAX_CODES {
    uuid id PK
  }
  ACCOUNTS {
    uuid id PK
  }
  JOURNAL_ENTRIES {
    uuid id PK
  }
  PAYMENT_TERMS {
    uuid id PK
  }
```

`document_type` enum (all phases, so the enum never has to be restructured):
`quote`, `sales_order`, `invoice`, `credit_note`, `customer_payment`, `customer_refund`,
`sales_receipt` (added after Phase 5), `purchase_order`, `bill`, `vendor_credit`, `vendor_payment`, `vendor_refund`, `expense`,
`journal`, `opening_balance`, `transfer`, `bank_deposit`, and planned `inventory_adjustment`,
`transfer_order`, `assembly_order`, `work_order`. Non-posting types (`quote`, `sales_order`,
`purchase_order`) never create journal entries.

### 5.4 Purchases

Same tables as Sales, seen from the vendor side. Purchase-specific behaviour is in the posting
rules and tax engine, not in separate tables. AP open items mirror AR: a bill's open balance is a
credit on AP; vendor credits and prepayments are debits. Receipts are `attachments` in the private
`attachments` Storage bucket, under `{organization_id}/{document_id}/`; Storage policies check the
organization in the path, the table's RLS checks membership and `attachments.files.manage` (admin,
accountant and staff; not read-only). Every document page (sales, purchases, payments, journals,
transfers) has the Attachments card: at most 5 files per document (trigger
`private.check_attachment_limit`, LF005, which locks the document row so parallel uploads can't
both be the fifth) and 10 MB each (the bucket limit); images, PDF, Excel, Word and CSV.

```mermaid
erDiagram
  CONTACTS ||--o{ DOCUMENTS : "vendor on"
  DOCUMENTS ||--o{ DOCUMENT_LINES : "has"
  DOCUMENTS ||--o{ DOCUMENT_RELATIONS : "PO converted to bill"
  DOCUMENTS ||--o{ ALLOCATIONS : "vendor payment / vendor credit settles bill"
  DOCUMENTS ||--o{ ATTACHMENTS : "receipt images"
  WITHHOLDING_CERTIFICATES ||--o{ WITHHOLDING_CERTIFICATE_LINES : "per ATC"
  DOCUMENTS ||--o{ WITHHOLDING_CERTIFICATE_LINES : "EWT on bill / expense (2307 issued)"
  ALLOCATIONS ||--o{ WITHHOLDING_CERTIFICATE_LINES : "EWT on payment"
  RECURRING_SCHEDULES ||--o{ DOCUMENTS : "created"
  CONTACTS |o--o{ RECURRING_SCHEDULES : "customer / vendor"
  ACCOUNTS ||--o{ DOCUMENTS : "paid-through account (expense, payment)"

  CONTACTS {
    uuid id PK
    boolean is_vendor
    text vat_status "drives input VAT eligibility"
    text tin
    uuid default_purchase_withholding_code_id FK "usual ATC we withhold"
  }
  DOCUMENTS {
    uuid id PK
    document_type document_type "purchase_order, bill, vendor_credit, vendor_payment, vendor_refund, expense"
    uuid contact_id FK "optional on expenses"
    uuid cash_account_id FK "paid through: cash, bank, e-wallet, credit card"
    numeric withholding_total "EWT"
    boolean withholding_on_payment "fixed when the bill is posted (Q4)"
  }
  DOCUMENT_LINES {
    uuid id PK
    uuid account_id FK "expense or asset"
    text vat_treatment "vatable | exempt | zero_rated | non_vat_supplier | none"
    numeric tax_amount "input VAT, 0 if not claimable"
    numeric withholding_base "VAT excluded (Q7)"
    numeric withholding_amount "EWT"
  }
  DOCUMENT_RELATIONS {
    uuid id PK
  }
  ALLOCATIONS {
    uuid id PK
  }
  ATTACHMENTS {
    uuid id PK
    uuid document_id FK "any document; at most 5"
  }
  WITHHOLDING_CERTIFICATES {
    uuid id PK
    text direction "issued (to vendors) | received (from customers)"
    text status "expected | issued | received"
    date issued_date
  }
  WITHHOLDING_CERTIFICATE_LINES {
    uuid id PK
    uuid document_id FK "EWT on a bill or expense"
    uuid allocation_id FK "EWT on a payment"
    numeric income_payment
    numeric tax_withheld
  }
  ACCOUNTS {
    uuid id PK
  }
  RECURRING_SCHEDULES {
    uuid id PK
    uuid organization_id FK
    text name
    document_type document_type "invoice | bill | expense"
    uuid contact_id FK
    jsonb template "header + lines as the save RPC takes them, copied from a document"
    text frequency "weekly | monthly | yearly"
    integer interval_count "every n periods"
    date start_date
    date end_date "or"
    integer max_occurrences
    integer next_index "n-th date = start + n x interval"
    date next_run_date "null when ended"
    integer occurrences
    boolean auto_post
    boolean auto_send "invoices, posted only"
    text status "active | paused | ended"
    uuid run_as FK "member the runs act as"
    text last_error "set when a run fails (schedule paused)"
  }
```

### 5.5 Banking

Banking tables are keyed by the ledger account (`accounts.id`) of a cash, bank, e-wallet or
credit-card account (or Undeposited Funds); `bank_accounts` only adds bank details. All of them
are written by `SECURITY DEFINER` RPCs; members read them through RLS. Rules are in §6.8.

```mermaid
erDiagram
  ACCOUNTS ||--o| BANK_ACCOUNTS : "bank details"
  ACCOUNTS ||--o{ BANK_STATEMENT_IMPORTS : "imported into"
  BANK_STATEMENT_IMPORTS ||--o{ BANK_TRANSACTIONS : "contains"
  ACCOUNTS ||--o{ BANK_TRANSACTIONS : "statement lines of"
  BANK_TRANSACTIONS ||--o{ BANK_TRANSACTION_MATCHES : "matched by"
  JOURNAL_LINES ||--o| BANK_TRANSACTION_MATCHES : "matches"
  BANK_TRANSACTIONS |o--o| DOCUMENTS : "recorded as (expense, transfer, journal)"
  BANK_RULES |o--o{ BANK_TRANSACTIONS : "suggests"
  ACCOUNTS |o--o{ BANK_RULES : "limited to / records to"
  ACCOUNTS ||--o{ BANK_RECONCILIATIONS : "reconciled by"
  BANK_RECONCILIATIONS ||--o{ BANK_RECONCILIATION_LINES : "ticks"
  JOURNAL_LINES ||--o| BANK_RECONCILIATION_LINES : "cleared as"
  DOCUMENTS }o--o| ACCOUNTS : "transfer: cash_account_id (from), transfer_account_id (to)"

  BANK_ACCOUNTS {
    uuid id PK
    uuid organization_id FK
    uuid account_id FK, UK "cash / bank / e_wallet / credit_card"
    text institution "BDO, BPI, GCash, Maya, ..."
    text account_number_last4
  }
  BANK_STATEMENT_IMPORTS {
    uuid id PK
    uuid account_id FK
    text file_name
    text format "csv | ofx"
    integer rows_imported
    integer rows_skipped_duplicate
  }
  BANK_TRANSACTIONS {
    uuid id PK
    uuid account_id FK
    uuid import_id FK
    date txn_date
    text description
    text reference
    numeric amount "signed: + money in, - money out"
    text dedupe_hash "UK with account_id"
    text status "unreviewed | matched | categorized | excluded"
    uuid document_id FK "set when categorized"
    uuid rule_id FK "suggestion"
  }
  BANK_TRANSACTION_MATCHES {
    uuid id PK
    uuid bank_transaction_id FK
    uuid journal_line_id FK, UK
  }
  BANK_RULES {
    uuid id PK
    uuid account_id FK "null: every account"
    text name
    integer priority
    text match_text "description contains, case-insensitive"
    text direction "in | out | any"
    numeric amount_min
    numeric amount_max
    uuid category_account_id FK
    uuid contact_id FK
    uuid tax_code_id FK
    boolean is_active
  }
  BANK_RECONCILIATIONS {
    uuid id PK
    uuid account_id FK
    date statement_end_date
    numeric opening_balance "last completed ending balance"
    numeric statement_ending_balance "debit - credit"
    numeric cleared_balance
    text status "in_progress | completed | undone"
    timestamptz completed_at
  }
  BANK_RECONCILIATION_LINES {
    uuid id PK
    uuid reconciliation_id FK
    uuid journal_line_id FK, UK
  }
  ACCOUNTS {
    uuid id PK
  }
  JOURNAL_LINES {
    uuid id PK
  }
  DOCUMENTS {
    uuid id PK
  }
```

### 5.6 Tax

Global reference tables (no `organization_id`, seeded per country by migrations) feed the
org-level copies created at onboarding. See [ADR-0004](adr/0004-tax-profile-history.md) and
[ADR-0011](adr/0011-tax-rules-as-reference-data.md).

```mermaid
erDiagram
  TAX_JURISDICTIONS ||--o{ TAX_CODE_TEMPLATES : "defines"
  TAX_JURISDICTIONS ||--o{ DOCUMENT_WORDING_TEMPLATES : "requires wording"
  TAX_JURISDICTIONS ||--o{ TAX_REPORT_DEFINITIONS : "reports"
  TAX_JURISDICTIONS ||--o{ COA_TEMPLATES : "offers"
  COA_TEMPLATES ||--o{ COA_TEMPLATE_ACCOUNTS : "contains"
  ORGANIZATIONS ||--o{ TAX_PROFILES : "history of registrations"
  BRANCHES |o--o{ TAX_PROFILES : "optional branch scope"
  ORGANIZATIONS ||--o{ TAX_CODES : "uses"
  TAX_CODE_TEMPLATES |o--o{ TAX_CODES : "copied from"
  ACCOUNTS ||--o{ TAX_CODES : "posts to"
  TAX_PROFILES ||--o{ DOCUMENTS : "applies to"
  CONTACTS ||--o{ WITHHOLDING_CERTIFICATES : "issued by / to"
  WITHHOLDING_CERTIFICATES ||--o{ WITHHOLDING_CERTIFICATE_LINES : "contains"
  ALLOCATIONS |o--o{ WITHHOLDING_CERTIFICATE_LINES : "sales CWT from payment"
  DOCUMENTS |o--o{ WITHHOLDING_CERTIFICATE_LINES : "purchase EWT from bill / payment"
  TAX_CODES ||--o{ WITHHOLDING_CERTIFICATE_LINES : "ATC"

  TAX_JURISDICTIONS {
    text country_code PK "PH"
    text name
    text default_currency
    jsonb rules "thresholds, filing frequencies, rounding"
  }
  TAX_CODE_TEMPLATES {
    uuid id PK
    text country_code FK
    text kind "vat | percentage | withholding"
    text code "VAT12, VAT0, VATEX, PT3, WC160, WI010, ..."
    text atc_code "BIR ATC, withholding only"
    text description
    numeric rate
    text direction "sales | purchase | both"
    text vat_treatment "vatable | exempt | zero_rated"
    text payee_type "individual | corporation"
    text sales_account_key "output_vat, cwt_receivable, ..."
    text purchase_account_key "input_vat, ewt_payable, ..."
    daterange valid_during
  }
  DOCUMENT_WORDING_TEMPLATES {
    uuid id PK
    text country_code FK
    text registration_type "vat_registered | non_vat | exempt"
    text document_type
    text placement "title | header | footer"
    text content "template with {{placeholders}}"
    daterange valid_during
  }
  TAX_REPORT_DEFINITIONS {
    uuid id PK
    text country_code FK
    text key UK "vat_summary | percentage_tax | withholding_issued | withholding_received | sls | slp"
    text name
    text form_code "2550Q, 2551Q, 1601-EQ / QAP, SAWT, SLS, SLP"
    text description
    jsonb columns "[{key, label}] for the table and CSV"
    smallint sort_order
  }
  COA_TEMPLATES {
    uuid id PK
    text country_code FK
    text name "PH Standard SME"
  }
  COA_TEMPLATE_ACCOUNTS {
    uuid id PK
    uuid coa_template_id FK
    text code
    text name
    text account_type
    text account_subtype
    text system_key
    text requires_feature "null | vat | percentage_tax | withholding | inventory"
  }
  TAX_PROFILES {
    uuid id PK
    uuid organization_id FK
    uuid branch_id FK "nullable"
    daterange effective_during "EXCLUDE no overlap per org/branch"
    text country_code
    text tin
    text branch_code
    text registered_name
    text business_style
    jsonb registered_address
    text registration_type "vat_registered | non_vat | exempt"
    numeric vat_rate "default 0.12"
    boolean percentage_tax_enabled
    numeric percentage_tax_rate
    text percentage_tax_basis "accrual | collection"
    text cas_permit_no "BIR CAS / ATP reference"
    jsonb invoice_wording_overrides
  }
  TAX_CODES {
    uuid id PK
    uuid organization_id FK
    uuid template_id FK
    text kind
    text code UK
    text atc_code
    text description
    numeric rate
    text direction
    text vat_treatment
    text payee_type "individual | corporation (withholding)"
    uuid sales_account_id FK "Output VAT, CWT receivable, ..."
    uuid purchase_account_id FK "Input VAT, EWT payable, ..."
    boolean is_active
  }
  WITHHOLDING_CERTIFICATES {
    uuid id PK
    uuid organization_id FK
    text direction "received | issued"
    text form_code "2307"
    uuid contact_id FK
    date period_from "calendar quarter"
    date period_to
    text status "expected | received"
    text certificate_no
    date received_date
    text notes
    uuid attachment_id FK "Phase 3"
  }
  WITHHOLDING_CERTIFICATE_LINES {
    uuid id PK
    uuid certificate_id FK
    uuid tax_code_id FK "ATC"
    uuid allocation_id FK "the payment allocation that withheld"
    numeric income_payment
    numeric tax_withheld
  }
  ORGANIZATIONS {
    uuid id PK
  }
  BRANCHES {
    uuid id PK
  }
  ACCOUNTS {
    uuid id PK
  }
  DOCUMENTS {
    uuid id PK
  }
  CONTACTS {
    uuid id PK
  }
  ALLOCATIONS {
    uuid id PK
  }
```

### 5.7 Inventory and manufacturing (Phase 7)

The **Inventory** menu holds Items, Processes and (as Phase 7 lands) warehouses, stock, BOMs,
production and fleet. Built so far:

- **Items** say what they are for (`can_sell`, `can_purchase`, `can_make`, any combination) and
  carry sales and purchase details separately; `item_type = inventory` means *Track inventory*:
  `save_item` sets the item's Inventory and COGS accounts and drops its purchase expense account.
  Images live in the private attachments bucket under `{org}/items/`. One RPC, `save_item`, saves
  the item and its processes; `create_income_account` adds a sales category (an income account
  under another, e.g. 4000 Sales › Printed parts) from the item form; `add_unit_of_measure` adds a
  unit next to the global `standard_units`.
- **Processes** cost production per hour (`rate × hours`), per unit of material (`rate × units`,
  e.g. grams of filament) or a fixed amount per run. *Make* items list the processes they use
  (`item_processes`); the BOM says how much of each.
- **Accounts** added to every chart: 1200 Inventory, 5100 Inventory Adjustments, 5200 Applied
  Production Costs (a contra expense credited with the process costs absorbed into stock).
- **Fleet** (`fleet_assets`): delivery vehicles (plate, driver, capacity), chosen on stock
  transfers, and machines (the process they run, an hourly rate that production uses instead of
  the process rate when the step runs on that machine). Status active / maintenance / retired;
  `save_fleet_asset` keeps each kind to its own fields.
- **Warehouses** (`warehouses`), with locations inside them (`parent_id`). Every organization has
  one default warehouse (created with the organization); lines without a warehouse use it. Sales
  and purchase forms show *Ship from* / *Receive into* when there is more than one; the choice is
  stored on each line (`document_lines.warehouse_id`).
- **Stock movements** (`stock_movements`) are append-only: signed quantity and cost in the base
  currency, the document, its line and the journal entry that values the movement. Stock on hand
  and value are sums (`stock_on_hand`, `private.stock_level`). `private.reverse_entry` reverses
  the movements of the entry it reverses, so editing (reversal + re-post) and voiding move stock
  back exactly as the ledger goes back.
- **Costing** (`organization_settings.costing_method`): weighted average (default) or FIFO
  (`cost_layers` per inbound movement, `cost_layer_consumptions` per outbound movement). Fixed
  once stock has moved. `allow_negative_stock` (default off) refuses selling more than is on hand.
- **Posting** (§8.4): a trigger on `documents.current_entry_id` calls
  `private.apply_document_stock` for the document's new entry. Bills and expenses bring tracked
  items in at the line's net cost (`save_purchase_document` points such lines at the item's
  Inventory account); invoices and sales receipts take them out at stock cost and add Dr COGS /
  Cr Inventory to the same entry; credit notes bring them back at the current average; vendor
  credits take them out at stock cost and post the difference to the amount credited to COGS.
- **Inventory adjustments** (`document_type = inventory_adjustment`, ADJ-) and **transfer orders**
  (`transfer_order`, TO-, optionally with a delivery vehicle in `documents.vehicle_id`) post when
  saved through `save_stock_document`; editing reverses and re-posts; `void_document` voids them.
  Adjustments post Inventory against the adjustment account (default 5100 Inventory
  Adjustments); a transfer's entry debits and credits Inventory with the value moved, so it is
  in the ledger without changing balances.
- **BOMs** (`boms`, `bom_components`, `bom_operations`) belong to a made, tracked item: the
  materials and process steps for `output_quantity` units, a step optionally on a machine. One
  BOM per item is the default.
- **Production orders** (`document_type = assembly_order`, numbered MO-, `documents.bom_id`) are
  saved through `save_production_order`: the finished item (line `stock_direction = in`), the
  materials (`out`) and the process steps (`process_id`, `machine_id`, quantity, rate,
  `line_amount`), scaled from the BOM or sent as actuals. A *planned* order is a draft (no number,
  nothing posted); completing it (`complete_production_order`, or saving with `p_complete`) posts
  through trigger `documents_apply_production`: materials out at stock cost, process cost to
  5200 Applied Production Costs, the finished item in at their sum. A step's rate is the
  machine's hourly rate for per-hour processes when the machine has one (`private.step_rate`);
  fixed-cost steps count once per order. Editing reverses and re-posts; `void_document` voids.
- Permissions: `inventory.stock.manage` and `inventory.production.manage` (admin, accountant,
  staff), `inventory.fleet.manage` (admin, accountant). The costing settings need
  `accountant.accounts.manage`.

```mermaid
erDiagram
  ITEMS ||--o{ ITEM_PROCESSES : "made with"
  PROCESSES ||--o{ ITEM_PROCESSES : "used by"
  CONTACTS |o--o{ ITEMS : "preferred vendor"
  ORGANIZATIONS ||--o{ UNITS_OF_MEASURE : "adds"
  PROCESSES |o--o{ FLEET_ASSETS : "machine runs"
  WAREHOUSES |o--o{ WAREHOUSES : "locations inside"
  ITEMS ||--o{ STOCK_MOVEMENTS : "moves"
  WAREHOUSES ||--o{ STOCK_MOVEMENTS : "at"
  DOCUMENTS ||--o{ STOCK_MOVEMENTS : "source document"
  DOCUMENT_LINES |o--o{ STOCK_MOVEMENTS : "source line"
  JOURNAL_ENTRIES ||--o{ STOCK_MOVEMENTS : "valued in"
  STOCK_MOVEMENTS |o--o| STOCK_MOVEMENTS : "reverses"
  STOCK_MOVEMENTS ||--o| COST_LAYERS : "inbound creates (FIFO)"
  COST_LAYERS ||--o{ COST_LAYER_CONSUMPTIONS : "consumed by"
  STOCK_MOVEMENTS ||--o{ COST_LAYER_CONSUMPTIONS : "outbound consumes"
  WAREHOUSES |o--o{ DOCUMENT_LINES : "from / to"
  FLEET_ASSETS |o--o{ DOCUMENTS : "transfer vehicle"
  ITEMS ||--o{ BOMS : "made with"
  BOMS ||--|{ BOM_COMPONENTS : "materials"
  ITEMS ||--o{ BOM_COMPONENTS : "material"
  BOMS ||--o{ BOM_OPERATIONS : "steps"
  PROCESSES ||--o{ BOM_OPERATIONS : "process"
  FLEET_ASSETS |o--o{ BOM_OPERATIONS : "machine"
  BOMS |o--o{ DOCUMENTS : "production order uses"
  PROCESSES |o--o{ DOCUMENT_LINES : "production step"

  PROCESSES {
    uuid id PK
    uuid organization_id FK
    text name UK "per organization, case-insensitive"
    process_cost_basis cost_basis "per_hour | per_unit | fixed"
    numeric rate
    text unit "material unit, per_unit only"
    boolean is_active
  }
  ITEM_PROCESSES {
    uuid item_id PK, FK
    uuid process_id PK, FK
    uuid organization_id FK
  }
  WAREHOUSES {
    uuid id PK
    uuid organization_id FK
    text code UK "per organization"
    text name
    text address
    uuid parent_id FK "location inside a warehouse"
    boolean is_default "one per organization"
    boolean is_active
  }
  STOCK_MOVEMENTS {
    uuid id PK "append-only"
    uuid organization_id FK
    uuid item_id FK
    uuid warehouse_id FK
    uuid document_id FK
    uuid document_line_id FK "set null when an edit replaces the line"
    uuid journal_entry_id FK
    date movement_date
    text kind "purchase, purchase_return, sale, sale_return, adjustment, transfer, production, reversal"
    numeric quantity "signed"
    numeric total_cost "base currency, same sign"
    uuid reverses_movement_id FK
  }
  COST_LAYERS {
    uuid id PK "FIFO only"
    uuid movement_id FK
    uuid item_id FK
    uuid warehouse_id FK
    date layer_date
    numeric quantity
    numeric remaining
    numeric unit_cost
  }
  COST_LAYER_CONSUMPTIONS {
    uuid id PK
    uuid cost_layer_id FK
    uuid movement_id FK "outbound"
    numeric quantity
    numeric cost
  }
  BOMS {
    uuid id PK
    uuid organization_id FK
    uuid item_id FK "made, tracked item"
    text name UK "per item"
    numeric output_quantity "units one run makes"
    boolean is_default "one per item"
    boolean is_active
  }
  BOM_COMPONENTS {
    uuid id PK
    uuid bom_id FK
    smallint line_no
    uuid item_id FK "tracked material"
    numeric quantity "per run"
  }
  BOM_OPERATIONS {
    uuid id PK
    uuid bom_id FK
    smallint line_no
    uuid process_id FK
    uuid machine_id FK "optional"
    numeric quantity "hours or material units per run"
  }
  FLEET_ASSETS {
    uuid id PK
    uuid organization_id FK
    fleet_kind kind "vehicle | machine"
    text name UK "per organization and kind"
    fleet_status status "active | maintenance | retired"
    text plate_number "vehicles"
    text driver_name "vehicles"
    text capacity "vehicles"
    uuid process_id FK "machines"
    numeric hourly_rate "machines; null = process rate"
  }
  STANDARD_UNITS {
    text code PK "global reference: pc, box, kg, g, m, L, hr, ..."
    text name
    text category
  }
  UNITS_OF_MEASURE {
    uuid id PK
    uuid organization_id FK
    text code UK "per organization"
    text name
  }
```

#### Not built yet (later)

Lots and serial numbers (`lots`, `serial_numbers` on movements), units-of-measure conversions
(`item_uoms`, `uom_conversions`: buy in boxes, sell in pieces), multi-step work orders with work in
progress and production variances (`work_order` documents, `work_order_operations`), back orders,
and recosting of later sales when a document is backdated (§10, Q21). `stock_movements` already
has room for lot and serial links; none of these changes the tables above.

### 5.8 Point of sale (Phase 8)

A till inside the web app. Each sale is a **sales receipt**, so the ledger, VAT, stock (Phase 7)
and reports need nothing new.

- **Registers** (`pos_registers`, Settings › Point of sale): the warehouse the till sells from,
  the cash drawer (a cash-subtype money account), an optional account for card payments, and a
  receipt footer. Payment options at the till: cash, card (when the register has a card
  account), and the organization's active **payment methods** (§6.13: GCash, Maya, bank), paid
  into their deposit accounts; a method's QR code shows on the payment screen.
- **Sessions** (`pos_sessions`): `open_pos_session` with the counted float (one open session per
  register); only the cashier who opened it, or a member with `pos.registers.manage`, sells on it
  or closes it. `close_pos_session` compares the count with the expected cash (float + cash
  sales not voided, `private.pos_expected_cash`); a difference posts a journal Dr/Cr the drawer
  against 6250 Cash Over and Short (`cash_over_short`), linked as `over_short_document_id`.
- **A sale** is one call, `pos_sale(session, sale)`: items must be active, sold and *Show in
  POS*, with a selling price (and a sales VAT code in a VAT organization). Lines take the item's
  price, income account and VAT code, the register's warehouse, and an optional discount. The
  receipt is dated the organization's today, walk-in or for a chosen customer, prices
  include VAT per the organization's default, and it posts at once through
  `private.post_sales_document` with approvals skipped (`ledgerflow.approving`, as `approve_document`
  does). Cash must cover the total; `documents.pos_tendered` / `pos_change` keep the cash
  received and change. Voiding a till sale is the usual sales receipt void (needs
  `sales.documents.void`).
- **Receipt**: `/print/pos/[orgSlug]/[documentId]`, outside the app shell, sized for 80 mm
  printers; seller details and wording come from the tax profile and reference data, as on PDFs.
- **Cashier** (system role `cashier`, permission `pos.sales.create` only): the menu shows only
  Point of sale, the dashboard sends them to the till, and the notifications bell stays empty.
  Admin, Accountant and Staff can sell too; Admin and Accountant manage registers
  (`pos.registers.manage`). Items have a `barcode` (scanned at the till; SKU also matches).
- Out of scope until confirmed (§10, Q3, Q22): BIR permit-to-use, Z/X readings, e-receipts.

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ POS_REGISTERS : "has"
  WAREHOUSES ||--o{ POS_REGISTERS : "sells from"
  ACCOUNTS ||--o{ POS_REGISTERS : "cash drawer / cards"
  POS_REGISTERS ||--o{ POS_SESSIONS : "opened as"
  POS_SESSIONS ||--o{ DOCUMENTS : "sales receipts"
  POS_SESSIONS |o--o| DOCUMENTS : "over / short journal"

  POS_REGISTERS {
    uuid id PK
    uuid organization_id FK
    text name UK "per organization"
    uuid warehouse_id FK
    uuid cash_account_id FK "cash subtype"
    uuid card_account_id FK "optional"
    text receipt_footer
    boolean is_active
  }
  POS_SESSIONS {
    uuid id PK
    uuid organization_id FK
    uuid register_id FK "one open per register"
    text status "open | closed"
    uuid opened_by
    numeric opening_float
    numeric expected_cash
    numeric counted_cash
    numeric difference
    uuid over_short_document_id FK
  }
  DOCUMENTS {
    uuid pos_session_id FK "Phase 8"
    numeric pos_tendered
    numeric pos_change
  }
```

## 6. Ledger mechanics

### 6.1 Invariants enforced in the database

| Invariant | Mechanism |
|---|---|
| Debits = credits per entry | `CONSTRAINT TRIGGER journal_lines_balanced AFTER INSERT OR UPDATE OR DELETE ON journal_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW` calls `private.assert_entry_balanced(entry_id)`: `sum(debit) = sum(credit)`, at least 2 lines, also `sum(fc_debit) = sum(fc_credit)`. Runs at commit, so an RPC can insert lines one by one. |
| Line shape | `CHECK (debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0))` — exactly one side non-zero. Same for `fc_*`. |
| Immutable posted entries | `BEFORE UPDATE OR DELETE` triggers on `journal_entries` / `journal_lines` raise, except setting `journal_entries.reversed_by_entry_id` once (from null). |
| Lock date | `BEFORE INSERT` on `journal_entries` and `BEFORE INSERT OR UPDATE` on `documents` raise if the (old or new) date is `<= organizations.lock_date`. Changing `lock_date` requires `settings.lock_date.manage` and is audited. |
| Tenant consistency | Composite FKs `(x_id, organization_id)` everywhere (see §4). |
| Account usability | Trigger rejects lines on inactive accounts, and manual journals on accounts with `allow_manual_posting = false` (AR/AP control, tax accounts can be opened up per org ⚠️ Q9). |
| Audit | Generic `private.audit_row()` `AFTER INSERT OR UPDATE OR DELETE` trigger on every business table writes `audit_log` (old/new JSON, changed columns, `auth.uid()`). `audit_log` has no update/delete policy or grant. |

### 6.2 Document lifecycle

```mermaid
stateDiagram-v2
  [*] --> draft: create
  draft --> draft: edit (no ledger effect)
  draft --> [*]: delete draft (hard delete, audited)
  draft --> posted: post_document() — journals, opening balances, expenses
  draft --> open: post_document() — invoices, bills, credits (Phase 2+)
  draft --> pending_approval: post_document() by a member who can't approve (Phase 6, when required)
  pending_approval --> open: approve_document() — posts it
  pending_approval --> draft: reject_document() / withdraw_approval_request()
  posted --> posted: edit posted — reverse old entry + post new entry
  posted --> void: void_document() — reversal entry
  open --> open: edit posted — reverse old entry + post new entry
  open --> partially_paid: allocation
  partially_paid --> paid: allocation
  paid --> partially_paid: allocation reversed
  open --> void: void_document() — reversal entry, allocations must be removed first
  partially_paid --> void: blocked while allocations exist
  void --> [*]
```

- **Posting** (`post_document(document_id)`): lock the document row, recalculate totals with the
  tax engine, resolve the tax profile for the date, assign the number if missing
  ([ADR-0007](adr/0007-document-numbering.md)), build journal lines from the posting rules, insert,
  set `current_entry_id`, set status. One transaction.
- **Editing a posted document** ([ADR-0006](adr/0006-immutability-reversal-and-edit.md)): allowed
  if the old and new dates are after the lock date and no allocation would be invalidated. The RPC
  posts a reversal of the current entry and a new original entry, both dated on the document
  date. GL reports hide superseded pairs by default ("show edit history" toggle). ⚠️ Q2.
- **Void:** reversal entry dated on the document date (falls back to an error if that date is locked).
  The number is kept and the document stays visible as `void`.
- **Balance due** is cached on `documents.balance_due` for list views, but the source of truth is
  `sum(debit - credit)` of AR/AP lines with that `open_item_document_id`. A pgTAP test and a nightly
  check assert they match.

### 6.3 Retained earnings and fiscal years

No closing entries are posted. The Balance Sheet computes *current-year earnings* (income − expense
since the start of the fiscal year containing the report date) and *retained earnings* (all
income − expense before that, plus the `retained_earnings` account). This avoids year-end jobs and
lets backdated entries in an open prior year flow through automatically. The lock date is the
mechanism that "closes" a year.

### 6.4 Opening balances

Entered through an `opening_balance` document dated `books_start_date − 1`. Account balances offset to
`opening_balance_equity`. Opening AR/AP are entered as individual opening invoices/bills
(`document_type = invoice`, flagged `is_opening = true`, no tax posting) so aging works from day one.
The opening-balance document rejects AR/AP control accounts for that reason. One non-void opening
balance document per organization.

### 6.5 Database error codes

RPCs and triggers raise these SQLSTATEs; `src/lib/errors.ts` maps them to messages.

| Code | Meaning |
|---|---|
| `LF001` | Date is on or before the lock date |
| `LF002` | Entry doesn't balance (or has fewer than two lines) |
| `LF003` | Attempt to change or delete a posted entry, or delete a non-draft document |
| `LF004` | Action not allowed in the document's current status |
| `LF005` | Validation (missing account, archived account, bad amount, wrong date, ...) |
| `42501` | Not signed in or missing permission |

### 6.6 How the database is tested

pgTAP files in `supabase/tests/` run with `supabase test db` (reference runner, needs Docker). The
same files also run on PGlite (in-process Postgres) through `npm run db:test:pglite`, which applies
the migrations on top of a small Supabase shim (`auth` schema, roles, default grants) and a pgTAP
subset with identical output. The shim lives in `scripts/pglite/` and is never applied to a real
database. Tests switch users with `set local role authenticated` + JWT claims, so RLS is exercised
exactly as through the API.

### 6.7 Reports

All reports are Postgres functions over `journal_lines` (`supabase/migrations/20261029100900_financial_reports.sql`),
`security invoker` so RLS applies, returning `numeric(19,4)` that the app reads as text. The app
turns each result into one `ReportModel` (`src/features/reports/model.ts`) that the page, the CSV and
the PDF all render, so the three never disagree. Filters are URL parameters.

- **Dates and reversals.** A reversal carries the date of the entry it reverses, so the sum of all
  lines in a range is the books as they stand now: an edited or voided document drops out of its
  own period, in every report.
- **Fiscal year.** `private.fiscal_year_start(month, date)`. Income and expense accounts reset at
  the start of the fiscal year; earlier years appear as one *retained earnings (prior years)* line
  (§6.3). The balance sheet adds *current year earnings*.
- **Cash basis** (P&L, sales and expenses by customer/vendor/month, dashboard income vs expenses):
  invoices, credit notes, bills and vendor credits count when allocations settle them (payments,
  applied credits, refunds), on the allocation date, as `line × allocated ÷ the document's AR/AP
  amount` from its current entry. Withholding settled on a payment counts as paid. Expenses and
  journals count on their date. Opening invoices/bills carry no income or expense.
- **Cash flow** (indirect): net income plus the cash effect of every non-cash balance sheet
  account, in operating (current assets and liabilities, accumulated depreciation), investing
  (fixed and other assets) or financing (long-term liabilities, equity). Opening-balance documents
  and opening invoices/bills are part of beginning cash. Beginning cash plus the sections equals
  ending cash by construction; the page says so if it ever doesn't.
- **Sales and expenses by item** (the default view of both reports) list every posted line of
  current entries — date, number, type, customer or vendor, status as of today, quantity, amount
  excluding VAT and total — grouped by item, or by description for lines without one
  (`sales_lines_report`, `purchase_lines_report`). The entries are built from those lines, so
  totals agree with the ledger (pgTAP checks it). Accrual only. The other groupings (customer,
  month; category, vendor, month) come from `journal_lines` and also take the cash basis.
- **Tax reports** take titles, BIR form codes and columns from `tax_report_definitions`. VAT
  figures come from lines tagged with a VAT code (base = income/expense/asset lines, tax = the
  code's VAT account), with the document line's treatment (`non_vat_supplier` shown apart).
  Withholding reports list the 2307 lines; their tax equals the EWT payable / CWT receivable
  postings. Percentage tax shows the tax on gross sales and on receipts, beside what was accrued.
- **Row limits.** PostgREST returns at most `max_rows` (1000) rows per call; long detail reports
  (journal, account transactions) read page by page (`fetchAll`).

### 6.8 Banking

Migration `20261029101000_banking.sql`; UI in `src/features/banking`.

- **Money accounts** are ledger accounts of subtype cash, bank, e-wallet or credit card, plus
  Undeposited Funds (`private.is_money_account`). `save_bank_account` creates one (credit cards
  are liabilities) with its bank details, or edits name, code and details.
- **Money accounts at setup.** Onboarding sends the owner to `/o/[orgSlug]/setup/accounts`
  (skippable; reachable again from that URL). `setup_money_accounts` (one call, needs
  `banking.accounts.manage`) renames the default "Cash in Bank" to the main bank with its bank name
  and last 4 digits, and adds the other banks, e-wallets, cash registers and credit cards with the
  next free code (`private.next_account_code`: from 1050, or 2050 for cards, in steps of 10). A
  name already in the chart (case ignored) is refused with LF005 and nothing is added.
- **Transfers** (`document_type = transfer`) post when saved: Dr destination / Cr source. Editing
  re-posts (reversal + new entry); voiding uses `void_document`. Credit card payments and
  deposits of Undeposited Funds are transfers.
- **Statement import.** The browser parses CSV (columns mapped by the user after a guess; one
  signed amount or separate in/out columns; MDY, DMY or ISO dates) or OFX/QFX, and sends the lines
  to `import_bank_transactions` (at most 5,000). A line is a duplicate when the account already
  has one with the same date, amount, description (case and spacing ignored), reference and
  occurrence among identical lines of the file, so two identical charges on one day both import
  and re-importing a statement adds nothing.
- **Rules** (`bank_rules`): the active rule with the lowest priority whose text appears in the
  description and whose direction and amount range fit is stored as the line's suggestion. The
  user still confirms each line; suggestions refresh when rules change.
- **Review.** Each statement line is *matched* to one or more journal lines on the account that add
  up to it (not already matched, not reversed or reversing; candidates within 45 days), or
  *categorized*: recorded as an expense (amount includes VAT; VAT-registered organizations choose a
  VAT treatment), a transfer with another money account, or a journal to any other account the
  user may post to manually; the new document's line is matched to it. Lines can be excluded.
  Undo removes a match, or voids the document a categorization created.
- **Reversals.** Reversing an entry drops its lines from matches and from reconciliations in
  progress; matched statement lines left with nothing go back to review, and a voided categorized
  document sends its line back too. An edited categorized expense is re-matched to its new line.
  An entry with a line in a **completed** reconciliation cannot be reversed (LF004): undo the
  reconciliation first, latest first.
- **Reconciliation.** Balances are debit − credit (the UI shows a credit card's balance owed as
  positive). Opening balance = the last completed statement's ending balance (0 for the first, so
  the opening-balance line is ticked too). Lines matched to statement lines up to the end date
  start ticked; every tick is saved as it happens. It completes only when opening + ticked lines =
  statement ending balance. One reconciliation in progress per account; statements end after the
  last completed one.

### 6.9 Recurring documents and scheduled work

Migration `20261029102000_recurring_schedules.sql`; UI in `src/features/recurring`; job in
`src/features/jobs` and `src/app/api/cron` ([ADR-0014](adr/0014-scheduled-jobs.md)).

- **Schedules** repeat an invoice (Sales › Recurring invoices) or a bill or expense (Purchases ›
  Recurring bills), made from an existing document with *Make recurring*. The template is that
  document's header and lines (no dates); *Use for future ones* on a later document replaces it.
  Every n weeks, months or years from a first date: never ending, until a date, or a number of
  times. The n-th date is `start + n × interval`, so a series on the 31st falls back to a shorter
  month's last day and returns to the 31st after it.
- **A run** creates each document owed up to today (organization timezone; at most 24 per run)
  through `save_sales_document` / `save_purchase_document`, dated on its own date, so the tax
  profile, VAT, withholding, terms, numbering and the lock date apply as if typed in. Documents are
  drafts unless *auto-post*; posted invoices can be *auto-sent* (queued in `email_outbox`; a
  customer without an email gets a failed `email_messages` row instead). Saving a schedule checks
  the template by creating its next document as a draft and rolling it back.
- **As whom:** `run_as`, the member who last saved or resumed the schedule, with that member's
  permissions.
- **Failures** (archived customer, locked period, lost permission) pause the schedule with the
  message; nothing is created for it. Resuming after an error retries the failed date; resuming
  a schedule paused by hand skips the dates it missed. A schedule that created documents can be
  ended, not deleted.

### 6.10 Multi-currency

Migration `20261029103000_multi_currency.sql`; [ADR-0015](adr/0015-multi-currency.md); rates under
Settings › Currencies (`src/features/currencies`).

- A customer or vendor has a currency (fixed once it has posted documents); its documents,
  payments and refunds are in it. Each takes the latest rate on or before its date from
  `exchange_rates`, unless one is entered on the form (required when none is recorded).
- Each journal line is `round(fc × rate, 2)` in the base currency; AR / AP / the money account of
  a receipt or expense is the sum of the others. `fc_*` holds the entry currency amount.
- Open items (balance due, status, payment forms, apply-credit) are in the document currency;
  aging shows pesos and the document currency side by side. Reports and tax reports are in pesos.
- A payment, applied credit or refund settles an item at the item's rate (the last one takes
  whatever base is left) and moves money at its own rate; the difference posts to Realized
  Foreign Exchange Gain or Loss (4900) and is kept on the allocation. Withheld tax and 2307 lines
  convert at the payment's (or bill's) rate. ⚠️ Q29–Q31
- The rate or currency of a posted document can't change while payments or credits settle it.
- Not built: foreign-currency money accounts, unrealized revaluation, statements in the
  contact's currency.

### 6.11 Budgets

Migration `20261029104000_budgets.sql`; UI under Accountant › Budgets
(`src/features/accountant/budgets`, permission `accountant.budgets.manage`: Admin, Accountant);
report *Budget vs actual* (`src/features/reports/builders/budget.ts`, readable with
`reports.financial.view`).

- A budget is a fiscal year of monthly amounts per income or expense account, before tax, in the
  base currency. It never posts. `save_budget` replaces all its lines in one call; zero months
  are not stored. A new budget can start from last fiscal year's actuals, month by month.
- *Budget vs actual* sums the budget for every month the period touches (whole months) and the
  ledger for the exact dates (accrual), per account, with the difference (positive = favourable)
  and actual as % of budget; totals for income, expenses and net profit.

### 6.12 Payment reminders

Migration `20261029105000_payment_reminders.sql`; settings under Settings › Payment reminders
(`settings.organization.manage`); wording in `src/features/sales/documents/email-content.ts`.

- An organization turns reminders on and picks up to 6 days relative to the due date (from 30
  before to 365 after; offered: 7 and 3 before, on the day, 1, 3, 7, 14, 30 and 60 after).
- The daily job (§6.9) calls `queue_payment_reminders`: for each posted, unpaid, non-opening
  invoice whose customer has an email and reminders on, a day whose date fell in the last 3 days
  (a missed run catches up) and has no reminder yet is queued in `email_outbox`; when several
  days qualify for one invoice, only the latest goes. `payment_reminders` makes each one go once.
- The email ("Reminder" before or on the due date, "Overdue" after) names the invoice, its due
  date and open balance in the invoice currency, with the PDF attached, and is logged on the
  invoice like any email. *Send reminder* on an unpaid invoice sends one by hand.

### 6.13 Customer portal and payment methods

Migrations `20261029106000_customer_portal.sql` and `20261112100000_payment_methods.sql`;
[ADR-0016](adr/0016-customer-portal-and-payments.md),
[ADR-0017](adr/0017-payment-methods-and-reported-payments.md); portal at `src/app/portal/[token]`,
server code in `src/features/portal`, methods and reports in `src/features/payment-methods`; links
on the customer page, methods under Settings › Payment methods.

- *Create link* on a customer (needs `sales.documents.post`) shows the URL once; a new link or
  *Turn off* revokes the old one. The portal lists the customer's open invoices and credits (amount
  due per currency) and the last 10 paid invoices, with PDFs.
- With at least one active payment method, each open invoice has *Pay*: the balance, every
  active method (account details, instructions, QR image) and a form to report the payment
  (method, amount up to the balance, date, reference, note, screenshot up to 10 MB).
- Staff see reported payments on the invoice and on Payments received. *Confirm* records the
  customer payment (date paid, the method's deposit account, the reference; changeable) applied
  to the invoice; *Decline* needs a reason. Until then the portal shows "payment reported, being
  checked".

### 6.14 Sales orders

Migration `20261029107000_sales_orders.sql`; same form, list and detail page as quotes and
invoices (Sales › Sales orders).

- A sales order records what a customer ordered: draft → *Confirm* (numbered `SO-`, status open,
  shown as "Confirmed") → closed when converted to an invoice or closed by hand (reopenable). It
  has an expected shipment date (`due_date`) and never posts to the ledger; a confirmed order can
  still be edited.
- A quote converts to a sales order or an invoice; a sales order to an invoice (all lines, its
  currency and rate, its number as the invoice reference), linked by `converted_to`. Partial
  invoicing and back orders are not built.

### 6.15 Approvals

Migration `20261029108000_approvals.sql`; Settings › Approvals; the Approvals page lists what is
waiting (permission `approvals.documents.approve`: Admin, Accountant). Decides Q13.

- An organization chooses which of invoices, sales receipts, credit notes, bills, expenses and
  vendor credits need approval, optionally only from a base-currency amount (foreign totals at
  their rate). Posting one (by hand, with *Save and post*, or by a recurring schedule) as a member
  without the approve permission sets `pending_approval` instead: calculated, not numbered, no
  ledger entry, not editable. Members who can approve post their own directly.
- *Approve* (not by the submitter) posts it as entered (number, entry, status) and records the
  approver; *Reject* needs a reason and returns it to draft with the reason shown; the submitter
  (anyone who may edit drafts of its kind) can *Withdraw* it to draft.
- Not covered: edits of documents already posted, payments, journals, multi-level approval.

## 7. Tax engine

### 7.1 Where it runs

The arithmetic is a pure Postgres function, `private.calculate_lines(jsonb) → jsonb`.
`private.calculate_document(document_id)` resolves the tax profile and tax codes, feeds it, and
stores the results; `save_sales_document` and `post_document` always call it, so no client can post
tax amounts the engine didn't compute. `src/lib/tax/calculate.ts` implements the same JSON contract
in TypeScript (decimal.js) for instant previews. Both run the golden fixtures in
`tests/fixtures/tax/cases.json`: Vitest directly, pgTAP through `supabase/tests/010_tax_fixtures.sql`,
which `npm run fixtures:sql` generates from the same file ([ADR-0005](adr/0005-calculations-in-postgres.md)).

### 7.2 Resolution order

1. **Profile:** the `tax_profiles` row whose `effective_during` contains `document_date`
   (branch-specific profile first if branches are enabled). Stored on `documents.tax_profile_id`;
   re-resolved if the date changes while the document is editable.
2. **Line VAT treatment:** explicit line `tax_code_id` → item default → `vatable`.
   - Org profile `non_vat` / `exempt` → treatment forced to `none`; VAT fields hidden; no VAT posted.
   - Purchases by a VAT org from a contact with `vat_status` `non_vat` or `exempt` → no input VAT
     (`non_vat_supplier`); full amount goes to the expense/asset account. `unknown` is treated as
     a VAT supplier (the line's VAT code decides). Decided: Q24
   - Purchases by a `non_vat` org → any VAT on the supplier's invoice is part of cost: the line is
     entered gross and posts entirely to the expense/asset account. If the supplier is
     VAT-registered, the engine gets `supplier_vat_rate` (from `tax_jurisdictions.rules`) and the
     withholding base is `gross ÷ (1 + rate)`. ⚠️ Q7
   - VAT codes must fit the direction (`sales`, `purchase` or `both`).
3. **Price mode:** `documents.prices_include_tax` (default from `organization_settings`).
   - Exclusive: `net = qty × price × (1 − discount)`, `vat = round(net × rate, 2)`.
   - Inclusive: `gross = qty × price × (1 − discount)`, `net = round(gross / (1 + rate), 2)`,
     `vat = gross − net`.
   - Phase 2 has line-level discounts only (taken before VAT). Document-level discounts, when added,
     are allocated pro-rata to lines before VAT. ⚠️ Q6
4. **Withholding** (only if `organization_settings.withholding_enabled`):
   - `withholding_base = net_amount` (VAT excluded) ⚠️ Q7; `withholding_amount = round(base × rate, 2)`.
   - Sales: shown as *expected* CWT on the invoice (memo, not posted). Actual CWT is recorded on the
     customer payment allocation.
   - Purchases: posted on the bill (default) or on the payment, per `organization_settings.ewt_recognition`,
     copied to `documents.withholding_on_payment` when the bill is posted. Expenses always post EWT.
     Vendor credits carry no withholding (Q23, decided): correct the bill instead. ⚠️ Q4
     To add automatic reduction later, nothing in the schema changes: let `vendor_credit` lines keep
     their `withholding_code_id` / `withholding_base`, include `vendor_credit` in `v_wht_posted` in
     `private.build_purchase_entry` (its `v_sign = -1` already reverses the EWT payable line), and let
     `private.record_document_withholding` write negative 2307 lines on the vendor's certificate.
   - Each posted EWT amount becomes a 2307 line on the vendor's quarterly certificate
     (`direction = issued`): income payment = the line's `withholding_base` for bills and expenses,
     withheld ÷ rate for payments (as Q21).
5. **Percentage tax** (non-VAT with `percentage_tax_enabled`): not added to the invoice total. Accrued
   as an expense on posting (basis `accrual`, built in Phase 2). Basis `collection` posts nothing on
   invoices or payments yet; it will be computed from collections in the Phase 4 tax report. ⚠️ Q5, Q19
6. **Rounding:** per line to the currency's minor units; document totals are sums of rounded lines,
   so lines always reconcile to totals and to journal lines. ⚠️ Q6

### 7.3 Seeded PH reference data (all to be confirmed with an accountant)

| Code | Kind | Rate | Notes |
|---|---|---|---|
| `VAT12` | vat, vatable | 12% | Output (sales) / Input (purchases) |
| `VAT0` | vat, zero_rated | 0% | Export sales, PEZA-registered buyers, etc. |
| `VATEX` | vat, exempt | 0% | VAT-exempt transactions under Sec. 109 |
| `PT3` | percentage | 3% | Sec. 116 percentage tax for non-VAT (the temporary 1% under CREATE ended 30 Jun 2023) ⚠️ |
| `WI*`/`WC*` | withholding | various | A starter set of common EWT ATCs (professional fees, rentals, contractors, goods/services by top withholding agents). The exact list and rates are to be confirmed ⚠️ Q8 |

Invoice wording (`document_wording_templates`) seeded for `vat_registered` and `non_vat`, e.g. the
VAT-registered title and "VAT REG TIN" header, the VAT breakdown block (VATable Sales, VAT-Exempt Sales,
Zero-Rated Sales, VAT Amount, Total), and for non-VAT the "NON-VAT REG TIN" header and the statement
that the document is not valid for claiming input tax. **The exact wording, title ("Sales Invoice" vs
"Service Invoice" after the EOPT Act), and required fields (buyer TIN thresholds, CAS/ATP
acknowledgement number, serial range) must be confirmed** ⚠️ Q3.

### 7.4 Tax reports (Phase 4)

Built in Phase 4 (§6.7): VAT summary (2550Q basis), percentage tax (2551Q basis), EWT issued per
payee and ATC (1601-EQ / QAP basis), CWT received (SAWT basis), and the Summary Lists of Sales and
Purchases (SLS/SLP), each on screen, as CSV and as PDF. Titles, form codes and column layouts come
from `tax_report_definitions`. They are working figures from the books, not BIR's file formats
(DAT files, eBIRForms) ⚠️ Q25. The dashboard warns a non-VAT organization when its sales over 12
months reach `vat_threshold_warning_ratio` (0.8) of `vat_threshold` (Q18).

## 8. Posting rules

Conventions: amounts in the example use net ₱100.00, VAT 12% = ₱12.00, withholding 2% of net = ₱2.00.
"AR"/"AP" lines always carry `contact_id` and `open_item_document_id`. Every tax line carries
`tax_code_id`. Foreign-currency documents post base amounts at `documents.exchange_rate`.
System accounts are looked up by `accounts.system_key`.

### 8.1 Sales

| Document | Tax profile | Debit | Credit | Notes |
|---|---|---|---|---|
| Quote, Sales order | any | — | — | No ledger effect. |
| Invoice | VAT-registered, vatable line | AR 112 | Sales (line account) 100; Output VAT 12 | Inclusive pricing gives the same entry from a ₱112 price. |
| Invoice | VAT-registered, zero-rated / exempt line | AR 100 | Sales 100 | Line tagged `VAT0`/`VATEX` so it appears in the VAT report. |
| Invoice | Non-VAT, no percentage tax | AR 100 | Sales 100 | |
| Invoice | Non-VAT, percentage tax, basis = accrual | AR 100; Percentage Tax Expense 3 | Sales 100; Percentage Tax Payable 3 | Tax is not billed to the customer. With basis = collection, nothing posts here (see payment). ⚠️ Q5 |
| Invoice | Exempt registration | AR 100 | Sales 100 | Same as non-VAT without percentage tax. ⚠️ Q10 |
| Sales receipt | any | Cash / Bank / E-wallet (received into) 112 | Sales 100; Output VAT 12 (as the invoice) | Paid on the spot: no AR, status `paid`, customer optional (walk-in). Percentage tax accrues as on invoices; no withholding. Printed with the invoice wording, marked paid ⚠️ Q28. |
| Invoice | any, customer is withholding agent | (as above) | (as above) | Expected CWT shown on the document only; not posted. |
| Customer payment | any, no withholding | Bank / Undeposited Funds 112 | AR 112 (per invoice) | One AR line per allocation. |
| Customer payment | any, customer withholds 2% | Bank 110; CWT Receivable 2 | AR 112 | CWT = 2% of the invoice's net (VAT-excluded) base. Creates an *expected* 2307 certificate line. |
| Customer payment | overpayment / unapplied | Bank (excess) | AR (open item = the payment itself) | The credit stays in AR as an open credit and can later be applied or refunded. |
| Customer payment | foreign currency | Bank at payment rate | AR at invoice rate; Realized FX Gain *or* Dr Realized FX Loss | Difference per allocation. |
| Customer payment | non-VAT, percentage tax basis = collection | + Percentage Tax Expense | + Percentage Tax Payable | On the amount collected. **Not built yet** (see §7.2 step 5). ⚠️ Q5, Q19 |
| Credit note | VAT-registered | Sales Returns & Allowances 100; Output VAT 12 | AR 112 (open item = credit note) | Line account defaults to Sales Returns and Allowances (4100); any income account is allowed. |
| Credit note | Non-VAT (+ percentage tax accrual) | Sales Returns 100 (; Percentage Tax Payable 3) | AR 100 (; Percentage Tax Expense 3) | |
| Apply credit note / unapplied payment to invoice | any | AR (open item = credit) | AR (open item = invoice) | Zero-net application entry on the same account; moves the open item. |
| Customer refund | any | AR (open item = credit note or payment) | Bank | |
| Write-off (bad debt) | any | Bad Debts Expense | AR | Via a credit note with a bad-debt reason (no VAT reversal by default ⚠️ Q11). |

### 8.2 Purchases

| Document | Tax profile | Debit | Credit | Notes |
|---|---|---|---|---|
| Purchase order | any | — | — | No ledger effect. |
| Bill | VAT-registered, VAT supplier, vatable | Expense/Asset 100; Input VAT 12 | AP 112 | |
| Bill | VAT-registered, non-VAT or exempt supplier | Expense 100 | AP 100 | No input VAT claimable. |
| Bill | Non-VAT org, VAT supplier | Expense 112 | AP 112 | VAT on the supplier invoice is part of cost. |
| Bill | any, EWT on bill (default) | Expense 100; Input VAT 12 (if VAT) | AP 110; EWT Payable 2 | EWT base = net of VAT ⚠️ Q7. Creates a 2307 *issued* certificate line. |
| Vendor payment | EWT on bill | AP 110 | Bank 110 | |
| Vendor payment | EWT on payment | AP 112 | Bank 110; EWT Payable 2 | ⚠️ Q4 |
| Vendor payment | foreign currency | AP at bill rate; FX Loss *or* | Bank at payment rate; FX Gain | |
| Vendor payment | overpayment / prepayment | AP (open item = payment) | Bank | Open debit in AP, applied later. |
| Vendor credit | VAT-registered | AP 112 | Purchase Returns / Expense 100; Input VAT 12 | |
| Vendor credit | Non-VAT org | AP 112 | Expense 112 | |
| Apply vendor credit | any | AP (open item = bill) | AP (open item = vendor credit) | Zero-net application. |
| Vendor refund | any | Bank | AP (open item = vendor credit/payment) | |
| Expense (paid directly) | VAT-registered, VAT supplier | Expense 100; Input VAT 12 | Bank / Cash / Credit Card 112 | With EWT: credit Bank 110; EWT Payable 2. |
| Expense | Non-VAT org | Expense 112 | Bank 112 | |

### 8.3 Accountant and banking

| Document | Debit | Credit | Notes |
|---|---|---|---|
| Manual journal | as entered | as entered | Balanced by trigger; control accounts restricted. |
| Opening balance | asset/expense balances | liability/equity/income balances; difference to Opening Balance Equity | Dated `books_start_date − 1`. |
| Transfer | Destination bank/e-wallet | Source bank | Foreign currency: difference to FX gain/loss. |
| Deposit of Undeposited Funds | Bank | Undeposited Funds | A `transfer`. |
| Credit card payment | Credit Card (liability) | Bank | A `transfer` between a bank and a credit-card account. |
| Statement line recorded (categorized) | creates an `expense` (money out), a `transfer`, or a `journal` against the chosen account | | Posting follows that document's rule. The `bank_deposit` type is unused. |
| Void of any document | mirror of the current entry | | `entry_kind = reversal`. |
| Edit of posted document | reversal of old + new original | | See §6.2. |

### 8.4 Inventory (Phase 7)

Built: purchases, sales, returns, adjustments, transfers and production orders (the assembly
order row: materials and Applied Production Costs). Multi-step work orders with WIP and
backdated recosting are not built (§5.7, §10 Q21).

| Event (built) | Debit | Credit |
|---|---|---|
| Transfer order between warehouses | Inventory (value moved) | Inventory (same amount) |
| Vendor credit with return of tracked items | AP; Inventory (credited amount − stock cost, if positive) | Inventory (credited amount); COGS (difference) |


| Event | Debit | Credit |
|---|---|---|
| Bill / expense for inventory item | Inventory Asset | AP / Bank (VAT and EWT as in 8.2) |
| Invoice for inventory item | AR; **COGS** (at cost) | Sales; Output VAT; **Inventory Asset** (at cost) |
| Credit note with return to stock | Sales Returns; Output VAT; **Inventory Asset** | AR; **COGS** |
| Inventory adjustment (shrinkage / write-down) | Inventory Adjustment Expense | Inventory Asset |
| Inventory adjustment (found stock) | Inventory Asset | Inventory Adjustment (gain/contra expense) |
| Assembly order (simple build) | Finished Goods Inventory | Component Inventory; Applied Labor/Overhead (if costed) |
| Work order — issue materials | Work in Progress | Raw Materials Inventory |
| Work order — labor/overhead absorbed | Work in Progress | Applied Labor / Applied Overhead |
| Work order — completion | Finished Goods Inventory | Work in Progress |
| Work order — close with variance | Production Variance (expense) or WIP | WIP or Production Variance |
| Weighted-average cost recalculation (backdated) | adjusting COGS / Inventory | adjusting COGS / Inventory |

## 9. RLS strategy and permission model

### 9.1 Roles and permissions

- **Permissions** are global keys `<module>.<resource>.<action>`, seeded by migration, e.g.
  `sales.invoices.view`, `sales.invoices.create`, `sales.invoices.post`, `sales.invoices.void`,
  `sales.payments.create`, `accountant.journals.post`, `accountant.accounts.manage`,
  `banking.reconcile`, `reports.view`, `reports.export`, `settings.organization.manage`,
  `settings.users.manage`, `settings.tax.manage`, `settings.lock_date.manage`, `audit.view`.
- **Roles** are per organization. Onboarding creates four system roles (`system_key` set, permissions
  re-synced by migrations): Admin, Accountant, Staff, Read-only. Admins can create custom roles
  by ticking permissions. Phase 1 ships system roles only: `roles`/`role_permissions` have no write
  policies yet, and the custom-roles UI is deferred.

| Capability | Admin | Accountant | Staff | Read-only |
|---|:-:|:-:|:-:|:-:|
| View documents and reports | ✓ | ✓ | ✓ | ✓ |
| Create/edit drafts (sales, purchases) | ✓ | ✓ | ✓ | |
| Post / send documents, record payments | ✓ | ✓ | ✓ ⚠️ | |
| Void posted documents | ✓ | ✓ | | |
| Manual journals, chart of accounts, opening balances | ✓ | ✓ | | |
| Bank reconciliation | ✓ | ✓ | | |
| Approve documents sent for approval; budgets; exchange rates (Phase 6) | ✓ | ✓ | | |
| Tax settings, numbering, lock date | ✓ | ✓ (lock date ⚠️) | | |
| Users, roles, organization profile, billing | ✓ | | | |
| Audit log | ✓ | ✓ | | |

Phase 8 adds a fifth system role, **Cashier**: point of sale only (`pos.sales.create`). Admin,
Accountant and Staff can also sell at the till; Admin and Accountant set up registers.

- The last active Admin of an organization can't be removed or demoted (trigger).
- **What each role sees.** The menu and pages follow the same permissions
  (`src/lib/access.ts`): a section shows only to a role with one of its permissions, and its pages
  return 404 otherwise (`requireAccess`). Dashboard, Items, Sales, Purchases and Reports are open
  to every role (read-only roles see documents and reports but no create, post or void buttons);
  Banking needs a banking permission; Chart of accounts, Manual journals and Opening balances
  their accountant permissions; each Settings section the permission that manages it
  (Organization is readable by anyone with some settings access). Documents linked from reports
  (a journal, a transfer) stay viewable. This only shapes the UI: RLS and the RPCs enforce every
  action.
- **Header** (`src/components/app-shell`): search; *+ New* (`quick-create.ts`: each entry shows
  to roles with its create permission); a notifications bell (`src/features/notifications`:
  overdue invoices, bills due within 7 days, the member's rejected documents, and for those who
  can act on them approvals waiting, reported payments and recurring schedules paused by an
  error; counted live on each page load, nothing stored); Settings (for roles with any settings
  access; it left the sidebar); theme; the user menu.

### 9.2 RLS policies

Every table has RLS enabled (a pgTAP test fails if any `public` table lacks it). Helper functions
live in `private`, are `STABLE SECURITY DEFINER SET search_path = ''`, and return sets so that
Postgres evaluates them once per query instead of once per row:

```sql
-- orgs the current user is an active member of
private.user_org_ids() returns setof uuid
-- orgs where the current user's role grants the permission
private.user_org_ids_with(permission text) returns setof uuid
```

| Table class | SELECT | INSERT / UPDATE / DELETE |
|---|---|---|
| Org-scoped master data (contacts, items, accounts, tax codes, settings) | `organization_id in (select private.user_org_ids())` | `organization_id in (select private.user_org_ids_with('<module>.<resource>.manage'))` |
| Documents and lines | member | Direct writes only while `status = 'draft'` and with the `.create` permission; status transitions only through RPCs |
| Ledger (`journal_entries`, `journal_lines`), `allocations`, `stock_movements` (planned) | member | **No policies → no direct writes.** Only `SECURITY DEFINER` RPCs (`post_document`, `void_document`, `allocate`, `post_manual_journal`) write, after checking `private.has_permission(org, key)` explicitly. |
| `audit_log` | member with `audit.view` | none (trigger only) |
| `organizations` | member | insert via `create_organization` RPC (creates org, admin membership, roles, COA, tax profile, sequences atomically); update with `settings.organization.manage` |
| `organization_members`, `roles`, `role_permissions` | member | `settings.users.manage` (+ last-admin guard) |
| Global reference data | any `authenticated` | none |
| Storage bucket `org-files` | path prefix `org/{org_id}/` with `org_id in user_org_ids()` | same, with the attachment permission |

Every RPC that is `SECURITY DEFINER`: sets `search_path = ''`, takes `organization_id` from the
target row (never trusts a parameter alone), checks membership and permission first, and is
covered by a pgTAP test that calls it as a user from another org and expects a failure.

### 9.3 Client/server boundary

- `src/lib/supabase/admin.ts` imports `server-only` and is the only file that reads
  `SUPABASE_SERVICE_ROLE_KEY`. Only the scheduled job (`src/features/jobs`, `/api/cron`) and the
  customer portal (`src/features/portal`) use it.
- The UI hides actions with `can(permission)` from the member's permissions, but this is only
  convenience; RLS and RPC checks are the enforcement.

## 10. Open questions / assumptions needing confirmation

**Data-model questions for the product owner — ✅ decided 2026-10-28: the defaults below were approved.**

| # | Question | Decision |
|---|---|---|
| Q1 ✅ | **Branches.** Do organizations need multiple BIR-registered branches (branch codes 000/001…), each with its own invoice series, address on the invoice, and possibly its own tax profile? | Model `branches` now (one head-office branch auto-created), branch-scoped sequences optional, branch selector hidden until a 2nd branch exists. |
| Q2 ✅ | **Editing posted documents.** Allow editing a posted invoice/bill (auto reversal + repost, like Zoho), or require void + recreate? | Allow edit when no allocations would be broken and dates are after the lock date. |
| Q4 ✅ | **EWT timing on purchases.** Recognize EWT on the bill or on payment? | Org setting, default *on bill*. |
| Q12 ✅ | **Contacts.** One `contacts` table with customer/vendor flags (one entity can be both), or separate customer and vendor records? | One table with flags. |
| Q13 ✅ | **Approval workflow.** Do you need draft → pending approval → approved before posting (maker-checker)? | Not in Phase 1–3; `pending_approval` is reserved in the status enum. Built in Phase 6 as an option per organization (§6.15). |
| Q14 ✅ | **Projects / cost centers / tags** on lines for reporting? | Not now; `journal_lines.branch_id` is the only dimension. Adding a `dimension_values` link later is additive. |

**Tax and compliance rules to confirm with an accountant:**

| # | Rule | Current assumption |
|---|---|---|
| Q3 | Invoice wording and mandatory fields after the EOPT Act (RA 11976) and its regulations: document title, VAT/non-VAT phrases, buyer TIN requirement thresholds, CAS/ATP or e-invoicing acknowledgement details, serial range printing. **Also: does each user business need its own BIR registration of LedgerFlow as a Computerized Accounting System / e-invoicing system before issuing invoices from it?** | All wording is config. We print fields for CAS acknowledgement no. and serial range if provided. We do not claim BIR accreditation. |
| Q5 | Percentage tax basis: accrue on invoice (gross sales) or on collection (gross receipts)? Post per document or only compute in the report and let the user post a monthly journal? | Per-org setting; default *accrual on invoice*. |
| Q6 | VAT rounding: per line vs. on document total; document-level discount allocated before VAT. | Per line, discount allocated pro-rata before VAT. |
| Q7 | Withholding base is the amount net of VAT, including when a non-VAT org pays a VAT supplier. | Yes, net of VAT whenever the supplier/seller is VAT-registered; gross otherwise. |
| Q8 | Starter list of EWT/CWT ATC codes and rates to seed. | A small common set, all editable. |
| Q9 | Should manual journals to AR/AP control and tax accounts be blocked? | Blocked by default; Admin can allow per account. |
| Q10 | `exempt` registration: any tax obligations (e.g. percentage tax) or invoice wording that differ from `non_vat`? | Treated as non-VAT without percentage tax; wording template separate. |
| Q11 | Bad-debt write-off: is output VAT reversible? | No automatic VAT reversal. |
| Q15 | Sales to government: 5% final VAT withheld by government payors. Needed in Phase 2? | Not in Phase 2; the withholding code `kind` can later include `vat_withholding`. |
| Q16 | Senior citizen / PWD discounts (20% + VAT exemption) for retail. Needed? | Out of scope until requested. |
| Q17 | VAT on customer advances (deposits before invoicing). | Advances are unapplied payments in AR with no VAT until invoiced. |
| Q18 | Threshold monitoring: warn a non-VAT org approaching the ₱3,000,000 VAT threshold? Over which 12 months, and on sales or receipts? | Dashboard warning at 80% of the threshold (`tax_jurisdictions.rules`), on sales net of credit notes over the last 12 months. |
| Q19 | Percentage tax on the collection basis: post an accrual per payment, or only report it (and let the user post a monthly journal)? | Report only (Phase 4); nothing is posted for this basis today. |
| Q21 | Inventory costing when documents are backdated: costs are taken from the stock as it stands when a document posts, so a bill dated before earlier sales does not recost them; FIFO bills whose stock was already sold can't be voided or edited until the later sales are. Acceptable for books, or is periodic recosting needed? | Costed at posting; no automatic recost. Sales returns come back at the current average cost. |
| Q22 | Point of sale: BIR rules for POS/CRM (permit to use, machine identification, X and Z readings, accumulated grand total, e-receipts) and whether till receipts may print as the organization's sales invoice. Also: may cashiers give discounts freely? | Till receipts print like sales receipts (invoice wording from reference data); no BIR POS features yet; cashiers may give a line discount (recorded on the receipt). |
| Q20 | Credit memos after the EOPT Act: required title, wording and fields (reference to the original invoice, reason)? | Printed as "CREDIT MEMO" with the customer, lines, VAT breakdown and notes; the original invoice is linked but not printed. |
| Q21 | 2307 "income payment": taken from the withholding the customer applied ÷ the ATC rate. Should it instead come from the invoice's net amount for the portion paid? | Withheld ÷ rate (matches when the customer withholds exactly the ATC rate). |
| Q25 | SLS / SLP / QAP / SAWT: BIR takes these as DAT files from its own tools (RELIEF, Alphalist data entry). Should LedgerFlow produce those files, and in which version? Do purchases need the goods / services / capital goods split? | We produce the figures per contact on screen, CSV and PDF only, without the goods / services split. |
| Q26 | Percentage tax on gross receipts: is the withholding a customer deducts part of the receipts for the 2551Q? | Yes; receipts are the amounts payments settled on invoices, withholding included. |
| Q27 | Bank interest: banks withhold 20% final tax. Record interest gross with the final tax as an expense (or prepaid), or net? | The user records it from the statement as the bank shows it, usually two lines (interest credited, tax withheld), to accounts they choose. |
| Q28 | Cash sales after the EOPT Act: the invoice is the primary document for goods and services. Is a printed "sales receipt" valid, or must it carry the Sales Invoice title and fields? | The sales receipt prints with the invoice wording from reference data (title, VAT phrases) and "PAID". |
| Q29 | Invoices in a foreign currency: must the invoice show the peso equivalent of the total and of the VAT, and at which rate (BSP reference rate on the invoice date)? | The PDF shows the total in the document currency and, below it, the peso total at the document's rate. VAT is not shown in pesos separately. |
| Q30 | Exchange rate source and date for posting: BSP reference rate, the bank's rate, or the customs/BIR rate? Is the invoice date or the transaction date the right one? | The user records rates (any source) and the latest on or before the document date applies; it can be overridden per document. |
| Q31 | Realized foreign exchange gains and losses: ordinary income/deduction, and any VAT effect on zero-rated export sales paid at a different rate? Proof needed for zero-rating (inward remittance)? | Gains and losses post to one income account (4900, other income); no VAT effect; zero-rating uses the VAT0 code with no extra checks. |

**Decided by the product owner (2026-10-29):**

| # | Question | Decision |
|---|---|---|
| Q22 | BIR Form 2307 we issue: may the system's own layout be given to vendors? | No. BIR prescribes the form, so the figures are copied onto the official BIR Form 2307. The app prints a **2307 worksheet** (Part I–III data, no signature block) titled "not the official form". |
| Q23 | Vendor credit on a bill whose EWT was posted on the bill: reduce the EWT and the 2307? | Not for now: correct the bill instead (an edit re-posts EWT and the 2307 line). Kept easy to add later, see §7.2 step 4. |
| Q24 | Supplier with unknown VAT status: claim input VAT? | Each entry decides: the user picks prices tax-inclusive or exclusive and a VAT code per line. The contact's `vat_status` stays on record and still blocks input VAT for `non_vat` / `exempt` suppliers, since their invoices carry no claimable VAT; `unknown` lets the line's VAT code decide. |

**Engineering assumptions:**

- Supabase hosted (Postgres 15+/17), local development with Supabase CLI + Docker Desktop on Windows.
- Deployment target Vercel (or any Node host). Next.js route handlers that render PDFs use the Node runtime.
- One currency per document; multi-currency posting is designed in from Phase 1 (`fc_*` columns,
  `exchange_rate`), UI enabled in Phase 6.
- Document numbers are assigned on first post, so drafts don't consume numbers ([ADR-0007](adr/0007-document-numbering.md)).
