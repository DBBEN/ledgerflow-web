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

## 20261113100000_point_of_sale.sql
- What: tables `pos_registers`, `pos_sessions`; columns `documents.pos_session_id`,
  `pos_tendered`, `pos_change`, `items.barcode` (unique per organization). Permissions
  `pos.sales.create`, `pos.registers.manage`; system role `cashier` (`roles` and
  `system_role_permissions` checks widened; trigger `organizations_cashier_role` for new
  organizations). Account 6250 Cash Over and Short (`cash_over_short`) in the template and
  existing charts. Functions `save_pos_register`, `open_pos_session`, `pos_sale`,
  `close_pos_session`, `pos_session_summary`; private `require_pos_session`,
  `pos_expected_cash`, `create_cashier_role`. `save_item` keeps the barcode.
- Why: Phase 8 (ROADMAP: point of sale).
- Data: a Cashier role for every organization; the Cash Over and Short account added.
- ERD: new §5.8.

## 20261112106000_production.sql
- What: tables `boms`, `bom_components`, `bom_operations`; columns `documents.bom_id`,
  `document_lines.process_id`, `machine_id`. Functions `save_bom`, `save_production_order`,
  `complete_production_order`; private `step_rate`, `apply_production_stock` (trigger
  `documents_apply_production`). `assembly_order` numbering default becomes MO- ("Production
  Order").
- Why: Phase 7 (ROADMAP: BOMs and production orders).
- Data: none.
- ERD: §5.7 built section.

## 20261112105000_stock.sql
- What: tables `warehouses` (locations via `parent_id`, one default per organization),
  `stock_movements` (append-only), `cost_layers`, `cost_layer_consumptions`; columns
  `document_lines.warehouse_id`, `to_warehouse_id`, `stock_direction`, `documents.vehicle_id`,
  `organization_settings.costing_method` (weighted_average | fifo) and `allow_negative_stock`.
  Functions: `save_warehouse`, `save_stock_document` (inventory adjustments and transfer orders),
  `save_inventory_settings`, `stock_on_hand`; private `default_warehouse`, `stock_level`,
  `current_unit_cost`, `record_inbound`, `record_outbound`, `reverse_entry_stock`,
  `apply_document_stock` (trigger `documents_apply_stock` on `current_entry_id`),
  `inventory_line_accounts`, `is_tracked_item`; trigger `organizations_default_warehouse`.
  Replaced: `private.reverse_entry` (reverses stock too), `private.document_permission` (stock
  and production types), `save_sales_document` and `save_purchase_document` (lines keep their
  warehouse; tracked purchase lines post to the item's Inventory account),
  `private.item_has_stock_movements`.
- Why: Phase 7 (ROADMAP: warehouses, stock movements, costing, adjustments, transfers; ADR-0010).
- Data: a "Main warehouse" (MAIN, default) for every existing organization.
- ERD: §5.7 built section; §8.4 posting rules.

## 20261112104000_fleet.sql
- What: enums `fleet_kind` (vehicle, machine) and `fleet_status` (active, maintenance, retired);
  table `fleet_assets` (vehicle: plate, driver, capacity; machine: process, hourly rate); RLS:
  members read, no direct writes. RPC `save_fleet_asset` (`inventory.fleet.manage`).
- Why: Phase 7 (ROADMAP: Fleet).
- Data: none.
- ERD: §5.7 built section.

## 20261112103000_items_upgrade.sql
- What: `items` gains `can_sell`, `can_purchase`, `can_make`, `show_in_pos`,
  `purchase_description`, `preferred_vendor_id`, `image_path`; `item_type = inventory` is
  allowed (tracked items). New tables `standard_units` (global reference), `units_of_measure`,
  `processes` (`process_cost_basis` enum: per_hour, per_unit, fixed) and `item_processes`. RPCs
  `save_item`, `save_process`, `add_unit_of_measure`, `create_income_account`; helper
  `private.require_item_account`. Permissions `inventory.stock.manage`,
  `inventory.production.manage`, `inventory.fleet.manage`. COA template: Inventory (1200) no
  longer needs a feature; new 5100 Inventory Adjustments and 5200 Applied Production Costs.
- Why: Phase 7 (ROADMAP: Items upgrade, Processes).
- Data: the three inventory accounts are added to existing organizations (next free code when the
  template's code is taken); items with a purchase price or account are marked `can_purchase`.
- ERD: §5.3 ITEMS; new §5.7 built section (processes, units).

## 20261112102000_attachments_everywhere.sql
- What: trigger `attachments_limit` (`private.check_attachment_limit`): at most 5 attachments per
  document (LF005). `private.user_org_ids_attaching()` now means `attachments.files.manage` (was:
  can create sales or purchase documents). The `attachments` bucket also accepts CSV, Excel and
  Word files.
- Why: product owner feedback after the Phase 6 review: attachments on every document, at most 5
  files of 10 MB (ROADMAP, "Attachments on every document").
- Data: none.
- ERD: §5.4 Purchases ERD notes the limit on `ATTACHMENTS.document_id`; §5.4 text updated.

## 20261112101000_setup_money_accounts.sql
- What: RPC `setup_money_accounts(organization_id, main_bank, accounts)` (renames the default bank
  account, adds the other money accounts through `save_bank_account`); helper
  `private.next_account_code(organization_id, start)`.
- Why: product owner feedback after the Phase 6 review: onboarding asks which accounts the
  business uses (ROADMAP, "Money accounts at setup").
- Data: none.
- ERD: none (functions only); ARCHITECTURE §6.8 describes the setup step.

## 20261112100000_payment_methods.sql
- What: removed the gateway: `payment_intents`, `organization_settings.online_payments`,
  `portal_start_payment`, `attach_payment_checkout`, `portal_payment_intent`,
  `record_gateway_payment`, `save_online_payment_settings`. Added tables `payment_methods` (kind,
  name, account details, instructions, QR image path, deposit account, active) and
  `payment_reports` (invoice, method, amount, date paid, reference, note, proof path, status,
  recorded payment, decline reason); RLS: members read, no direct writes. RPCs
  `save_payment_method`, `delete_payment_method`, `confirm_payment_report` (records the customer
  payment), `decline_payment_report`; service role only `portal_payment_method_qr`,
  `portal_report_payment`, `portal_organization`; `portal_summary` returns payment methods and
  amounts reported per invoice.
- Why: product owner feedback after the Phase 6 review: no gateway, show payment methods and let
  customers report payments; ADR-0017.
- Data: the demo seed adds BPI and GCash for Bayani and BDO for Lakbay.
- ERD: §5.0, §5.1 (`ORGANIZATION_SETTINGS`), §5.3 (`PAYMENT_METHODS`, `PAYMENT_REPORTS`); §6.13.

## 20261029108000_approvals.sql
- What: permission `approvals.documents.approve` (Admin, Accountant; synced to every org).
  `organization_settings.approvals` (`{enabled, document_types, min_amount}`, checked by
  `private.valid_approval_settings`). `documents.submitted_at`, `submitted_by`, `approved_at`,
  `approved_by`, `approval_note`; `documents_check` replaced by `documents_number_chk` (no number
  while `draft` or `pending_approval`). `private.needs_approval`, `private.submit_for_approval`;
  `post_sales_document` and `post_purchase_document` send for approval when needed;
  `save_sales_document` / `save_purchase_document` refuse edits while pending;
  `run_recurring_schedule` emails only posted invoices. RPCs `approve_document`,
  `reject_document`, `withdraw_approval_request`.
- Why: Phase 6 approvals (Q13).
- Data: the demo seed requires approval at Bayani for invoices and bills from 50,000 and leaves
  one bill from Staff waiting.
- ERD: §5.0, §5.1 (`ORGANIZATION_SETTINGS`), §5.3 (`DOCUMENTS` approval columns); §6.2 lifecycle;
  §6.15 added; §10 Q13.

## 20261029107000_sales_orders.sql
- What: `documents_contact_chk` requires a customer on sales orders. `private.confirm_sales_order`;
  `save_sales_document` (sales orders: expected date, confirm on save, editable while open, not
  after closing) and `post_document` (confirms a sales order) replaced. RPCs
  `set_sales_order_status` (close / reopen), `convert_quote_to_sales_order`,
  `convert_sales_order_to_invoice` (both through `private.convert_sales_document`).
- Why: Phase 6 sales orders.
- Data: the demo seed adds a confirmed sales order in each organization.
- ERD: §5.0; §6.14 added (the `sales_order` document type existed since Phase 1).

## 20261029106000_customer_portal.sql
- What: `organization_settings.online_payments`; tables `customer_portal_links` (hashed token,
  one active per customer) and `payment_intents` (amount, currency, provider and reference,
  status, recorded payment, error); RLS: members read, no direct writes. RPCs
  `create_portal_link`, `revoke_portal_link`, `save_online_payment_settings`; service role only
  `portal_summary`, `portal_document`, `portal_start_payment`, `portal_payment_intent`,
  `attach_payment_checkout`, `record_gateway_payment` (records the payment through
  `save_customer_payment` as the settings' member). `private.portal_link` checks tokens.
- Why: Phase 6 customer portal with a pluggable payment gateway; ADR-0016.
- Data: the demo seed turns on online payments for Bayani (test gateway, Undeposited Funds) and
  gives Sari-Sari Hub the portal token `demo-sari-sari-hub-portal` (local only).
- ERD: §5.0, §5.1 (`ORGANIZATION_SETTINGS`), §5.3 (`CUSTOMER_PORTAL_LINKS`, `PAYMENT_INTENTS`);
  §6.13 added; §2 and §9.3 (service role entry points).

## 20261029105000_payment_reminders.sql
- What: `organization_settings.payment_reminders` (`{enabled, days}`, checked by
  `private.valid_reminder_settings`), `contacts.send_reminders` (default true; `save_contact`
  replaced to set it), table `payment_reminders` (one row per invoice and day; RLS read only),
  service-role function `queue_payment_reminders` (queues `email_outbox` rows of kind `reminder`).
- Why: Phase 6 payment reminders; delivered by the scheduled job (ADR-0014).
- Data: the demo seed turns reminders on for Bayani Trading (3 days before; 1, 7, 30 after).
- ERD: §5.0, §5.1 (`ORGANIZATION_SETTINGS`), §5.3 (`CONTACTS.send_reminders`, `PAYMENT_REMINDERS`);
  §6.12 added.

## 20261029104000_budgets.sql
- What: permission `accountant.budgets.manage` (Admin, Accountant; synced to every org). Tables
  `budgets` (name unique per org, fiscal year start) and `budget_lines` (account, month, amount);
  RLS: members read, no direct writes. RPCs `save_budget` (replaces the lines; income and expense
  accounts, months of the fiscal year) and `delete_budget`; reads `account_monthly_actuals` and
  `budget_vs_actual` (security invoker).
- Why: Phase 6 budgets.
- Data: the demo seed adds an FY2026 plan to both organizations (actuals + 10%, rounded).
- ERD: §5.0, §5.2 (`BUDGETS`, `BUDGET_LINES`); §6.11 added.

## 20261029103000_multi_currency.sql
- What: permission `settings.currencies.manage` (Admin, Accountant; synced to every org). Table
  `exchange_rates` (RLS: members read, the permission writes; base currency refused) and function
  `exchange_rate_on`. `allocations.fx_gain_loss`. Helpers `to_base`, `open_base_balance`,
  `settle_base`, `add_line_fc`, `post_fx_difference`, `document_rate`, `guard_rate_change`.
  `open_balance` now sums the document-currency columns. Replaced: `save_contact` (currency),
  `build_sales_entry`, `build_purchase_entry`, `record_document_withholding`,
  `record_withholding`, `save_sales_document`, `save_purchase_document`, `save_customer_payment`,
  `save_vendor_payment`, `apply_credit`, `refund_credit` (documents in the contact's currency at a
  rate, realized exchange differences), `sales_lines_report`, `purchase_lines_report` (in pesos).
  `ar_aging` / `ap_aging` re-created with `currency_code`, `total_fc`, `balance_fc` (and `total` in
  pesos).
- Why: Phase 6 multi-currency; ADR-0015; ⚠️ Q29–Q31.
- Data: none in the migration (peso documents are unchanged). The demo seed adds monthly USD
  rates and Pacific Analytics Inc., a USD client of Bayani with a paid (exchange gain) and an open
  invoice.
- ERD: §5.0, §5.1 (`EXCHANGE_RATES`), §5.2 (`fc_*` meaning); §6.10 added; §10 Q29–Q31.

## 20261029102000_recurring_schedules.sql
- What: tables `recurring_schedules` (template copied from an invoice, bill or expense; frequency,
  interval, first date, end date or count; auto-post, auto-send; status; `run_as`; last error)
  and `email_outbox`; `documents.recurring_schedule_id`. RLS: members read; no direct writes.
  RPCs `save_recurring_schedule` (checks the template by saving its next document as a draft and
  rolling back), `set_recurring_schedule_status`, `delete_recurring_schedule`,
  `run_recurring_schedules(org)`; service role only `run_due_recurring_schedules`,
  `claim_outbox_emails`, `complete_outbox_email`. Private helpers `recurring_date`, `org_today`,
  `recurring_template`, `create_recurring_document`, `recurring_next`, `act_as`,
  `restore_claims`, `run_recurring_schedule(s)`.
- Why: Phase 6 recurring invoices, bills and expenses; ADR-0014 (scheduled jobs).
- Data: the demo seed adds a monthly Mega Corp invoice (auto-post) and Lakbay's studio rent
  (drafts), both starting in November.
- ERD: §5.0, §5.3 (`documents.recurring_schedule_id`, `EMAIL_OUTBOX`), §5.4 (`RECURRING_SCHEDULES`);
  §6.9 added; §2 and §9.3 (service role used by the scheduled job).

## 20261029101200_sales_receipts_and_item_reports.sql
- What: `document_type_defaults` row for `sales_receipt` (`SR-`). Replaced to handle sales
  receipts: `document_permission`, `calculate_document` (percentage tax), `build_sales_entry`
  (Dr the account received into instead of AR), `post_sales_document` (status `paid`),
  `save_sales_document` (customer optional, `cash_account_id` and `payment_method` required/kept),
  `post_document`; and so that reports count them as sales: `sales_by`, `private.vat_lines`,
  `vat_by_contact`, `percentage_tax_summary` (receipts are collections too), `vat_threshold_status`.
  New `sales_lines_report` and `purchase_lines_report` (by item, one row per posted line).
- Why: product owner feedback after Phase 5 — quick walk-in sales, and sales and expenses reports
  by item with date, number, customer/vendor, status, type and total; ⚠️ Q28.
- Data: none (the demo seed adds sales receipts).
- ERD: §5.3 (document types); posting rules §8.1; reports §6.7.

## 20261029101100_sales_receipt_type.sql
- What: `document_type` enum value `sales_receipt` (its own migration: a new enum value must be
  committed before use).
- Why: sales receipts.
- Data: none.
- ERD: §5.3.

## 20261029101000_banking.sql
- What: tables `bank_accounts`, `bank_statement_imports`, `bank_rules`, `bank_transactions`,
  `bank_transaction_matches`, `bank_reconciliations`, `bank_reconciliation_lines` (RLS read for
  members, written by RPCs; audit on accounts, rules, reconciliations); `documents.transfer_account_id`
  and `documents_transfer_chk`; `document_permission` maps transfers to `banking.transactions.manage`.
  Helpers `private.is_money_account`, `require_money_account`, `matching_rule`,
  `refresh_rule_suggestions`, `lock_bank_transaction`, `lock_reconciliation`,
  `reconciliation_cleared`. RPCs `save_bank_account`, `save_transfer`, `save_bank_rule`,
  `delete_bank_rule`, `import_bank_transactions`, `match_bank_transaction`,
  `categorize_bank_transaction`, `exclude_bank_transaction`, `undo_bank_transaction`,
  `start_reconciliation`, `set_reconciliation_lines`, `complete_reconciliation`,
  `undo_reconciliation`; reads `bank_accounts_overview`, `bank_register`, `bank_match_candidates`,
  `reconciliation_lines`. Triggers: reversing an entry with reconciled lines is refused (LF004);
  reversals release matches and in-progress ticks; voids release categorized lines; re-posted
  categorized documents are re-matched.
- Why: Phase 5 banking; rules in ARCHITECTURE §6.8; ⚠️ Q27.
- Data: none (the demo seed adds banking data).
- ERD: §5.0, §5.5; posting rules §8.3.

## 20261029100900_financial_reports.sql
- What: reference table `tax_report_definitions` (RLS, read-only to members) seeded for PH;
  `tax_jurisdictions.rules.vat_threshold_warning_ratio`. Helpers `private.fiscal_year_start`,
  `private.cash_flow_section`, `private.is_settled_type`, `private.pnl_movements` (accrual and
  cash basis), `private.vat_lines`; `private.is_cash_account` fixed to return false instead of
  NULL for accounts without a system key. Report functions (all `security invoker`):
  `profit_and_loss`, `account_balances_at`, `account_summary`, `cash_flow`, `sales_by`,
  `expenses_by`, `ledger_lines`, `vat_summary`, `vat_by_contact`, `withholding_summary`,
  `percentage_tax_summary`, `vat_threshold_status`, `global_search`.
- Why: Phase 4 reports, dashboard cash basis and VAT threshold (Q18), global search; ADR-0011 for
  the report definitions; ⚠️ Q25, Q26.
- Data: seeds six PH tax report definitions.
- ERD: §5.0, §5.6; rules in §6.7 and §7.4.

## 20261029100800_ap_reports.sql
- What: `ap_aging(org, as_of)` (open AP items from the ledger with aging buckets; vendor credits and
  prepayments as negative items) and `vendor_statement(org, contact, from, to)`. Both `security invoker`.
- Why: Phase 3 AP aging, vendor statements and the dashboard payables tile; ADR-0008.
- Data: none.
- ERD: none (functions).

## 20261029100700_purchase_posting.sql
- What: `refresh_document_balance` covers bills, vendor credits and vendor payments; helpers
  `require_vendor`, `require_paid_through_account`, `certificate_for`, `drop_document_withholding`,
  `record_document_withholding`, `build_purchase_entry`, `post_purchase_document`,
  `issue_purchase_order`, `credit_side`; `record_withholding` picks the certificate direction from
  the paying document. RPCs `save_purchase_document` (purchase orders, bills, expenses, vendor
  credits; editing a posted one re-posts it), `set_purchase_order_status`,
  `convert_purchase_order_to_bill`, `save_vendor_payment` (EWT on payment, prepayments).
  `apply_credit`, `remove_allocation`, `refund_credit` (vendor refunds), `require_credit_source`,
  `post_document` and `void_document` now handle purchase documents.
- Why: Phase 3 purchases; posting rules in ARCHITECTURE §8.2; Q4.
- Data: none.
- ERD: §5.4.

## 20261029100600_purchases_schema.sql
- What: `contacts.default_purchase_withholding_code_id`; `documents.withholding_on_payment`; contact
  required on purchase documents except expenses (`documents_contact_chk` replaces
  `documents_sales_contact_chk`); `document_lines.withholding_base`; `withholding_certificates`
  issued side (`issued_date`, status `issued`, per-direction update policies);
  `withholding_certificate_lines.document_id` (allocation or document, exactly one);
  `attachments` table with RLS and audit, `private.user_org_ids_attaching()`, private Storage
  bucket `attachments` with object policies (real Supabase only). `save_contact` saves the vendor
  ATC. Tax engine: `calculate_lines` takes `supplier_vat_rate`; `calculate_document` applies the
  purchase rules (no input VAT from non-VAT/exempt suppliers, VAT code direction checked,
  percentage tax on sales only, no withholding on vendor credits).
- Why: Phase 3 purchases; ⚠️ Q7, Q22–Q24.
- Data: none.
- ERD: §5.0, §5.1 (attachments), §5.4.

## 20261029100500_dashboard.sql
- What: `private.is_cash_account()`; `cash_balance(org, as_of)` (one-row table so clients read it as
  text), `dashboard_monthly(org, from, to)` (per month: money in/out netted per document, opening
  balances apart, accrual income and expense), `expenses_by_account(org, from, to)`. All
  `security invoker`.
- Why: dashboard cash flow, income vs expense and top expenses, from the ledger.
- Data: seed gains a year of monthly operating expenses (journals until Phase 3) and recurring
  invoices with payments, so the demo dashboard has data.
- ERD: §5.0 build status (functions).

## 20261029100400_ar_reports.sql
- What: `ar_aging(org, as_of)` (open AR items from the ledger with aging buckets; credits as negative
  items) and `customer_statement(org, contact, from, to)` (balance brought forward + AR activity).
  Both `security invoker`.
- Why: Phase 2 AR aging and statements; ADR-0008 (reports from the ledger).
- Data: none.
- ERD: none (functions).

## 20261029100300_sales_posting.sql
- What: helpers (`document_permission`, `system_account`, `open_balance`, `refresh_document_balance`,
  `due_date`, `contact_snapshot`, `add_line`, `new_entry`, `build_sales_entry`, `post_sales_document`,
  `record_withholding`, `reverse_allocations`); RPCs `save_sales_document` (quotes, invoices, credit
  notes; editing a posted one re-posts and refuses totals below what is already settled),
  `mark_document_sent`, `set_quote_status`, `convert_quote_to_invoice`, `save_customer_payment` (with
  CWT and unapplied credit), `apply_credit`, `remove_allocation`, `refund_credit`. `post_document`,
  `void_document`, `delete_draft_document` now dispatch by document type.
- Why: Phase 2 sales; posting rules in ARCHITECTURE §8.1.
- Data: none.
- ERD: §6.2 lifecycle.

## 20261029100200_tax_engine.sql
- What: `private.calculate_lines(jsonb)` (pure; same JSON contract as `src/lib/tax/calculate.ts`),
  `private.calculate_document(id)`, `public.calculate_tax_preview(jsonb)`.
- Why: ADR-0005; rounding per line (⚠️ Q6), withholding base net of VAT (⚠️ Q7), percentage tax
  accrual (⚠️ Q5).
- Data: none.
- ERD: none.

## 20261029100100_sales_documents.sql
- What: sales columns on `documents` (contact, due/expiry dates, terms, cash account, VAT breakdown
  totals, withholding and percentage tax totals, balance due, contact snapshot, sent_at) and
  `document_lines` (item, quantity, price, discount, tax snapshot and amounts, withholding);
  `journal_lines.contact_id` / `open_item_document_id`; tables `document_relations`, `allocations`,
  `withholding_certificates`, `withholding_certificate_lines`, `email_messages`; lock-date trigger
  allows settlement cache updates on locked documents. **Fix:** `private.reverse_entry` now copies
  `contact_id` and `open_item_document_id`, otherwise reversing a payment wouldn't reopen its invoice.
- Why: Phase 2 sales, ADR-0003, ADR-0008.
- Data: none.
- ERD: §5.0, §5.3, §5.6.

## 20261029100000_contacts_items.sql
- What: `contacts` (customers/vendors in one table, entity type for ATC choice, TIN + branch code,
  VAT status, withholding agent flag, default terms and ATC), `contact_persons`, `contact_addresses`,
  `items` (service / non-inventory; `items_type_available_chk` blocks inventory types until Phase 7),
  `save_contact()` RPC. Contacts and items are archived, never deleted.
- Why: Phase 2; Q12 (one contacts table).
- Data: none.
- ERD: §5.3.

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
