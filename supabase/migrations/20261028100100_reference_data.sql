-- Global reference data (no organization_id): currencies, tax jurisdictions, permissions,
-- chart-of-accounts / tax-code / wording templates. Readable by any signed-in user, changed
-- only by migrations (ADR-0011). PH values are flagged for accountant review in
-- docs/ARCHITECTURE.md §10.

create table public.currencies (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  name text not null,
  minor_units smallint not null check (minor_units between 0 and 4),
  symbol text not null
);

create table public.tax_jurisdictions (
  country_code text primary key check (country_code ~ '^[A-Z]{2}$'),
  name text not null,
  default_currency text not null references public.currencies (code),
  default_timezone text not null,
  rules jsonb not null default '{}'
);

create table public.permissions (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+\.[a-z_]+$'),
  module text not null,
  description text not null
);

-- Permission sets of the four system roles; migrations re-sync org roles from this (ADR-0012).
create table public.system_role_permissions (
  system_key text not null check (system_key in ('admin', 'accountant', 'staff', 'read_only')),
  permission_key text not null references public.permissions (key) on delete cascade,
  primary key (system_key, permission_key)
);

create table public.coa_templates (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  country_code text not null references public.tax_jurisdictions (country_code),
  name text not null,
  is_default boolean not null default false
);

create table public.coa_template_accounts (
  id uuid primary key default gen_random_uuid(),
  coa_template_id uuid not null references public.coa_templates (id) on delete cascade,
  code text not null,
  name text not null,
  account_type public.account_type not null,
  account_subtype public.account_subtype not null,
  system_key text,
  allow_manual_posting boolean not null default true,
  requires_feature text check (requires_feature in ('vat', 'percentage_tax', 'withholding', 'inventory')),
  unique (coa_template_id, code),
  unique (coa_template_id, system_key)
);

create table public.tax_code_templates (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references public.tax_jurisdictions (country_code),
  kind public.tax_kind not null,
  code text not null,
  atc_code text,
  description text not null,
  rate numeric(9, 6) not null check (rate >= 0 and rate < 1),
  direction text not null check (direction in ('sales', 'purchase', 'both')),
  vat_treatment public.vat_treatment,
  payee_type text check (payee_type in ('individual', 'corporation')),
  sales_account_key text,
  purchase_account_key text,
  valid_during daterange not null default daterange(null, null),
  unique (country_code, code)
);

create table public.document_wording_templates (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references public.tax_jurisdictions (country_code),
  registration_type public.registration_type not null,
  document_type public.document_type not null,
  placement text not null check (placement in ('title', 'header', 'footer')),
  content text not null,
  valid_during daterange not null default daterange(null, null),
  unique (country_code, registration_type, document_type, placement)
);

-- Default number prefixes per document type (orgs override in document_sequences).
create table public.document_type_defaults (
  document_type public.document_type primary key,
  prefix text not null,
  padding smallint not null default 5,
  label text not null
);

-- RLS: readable by any authenticated user; no write policies (migrations only).
do $$
declare t text;
begin
  foreach t in array array[
    'currencies', 'tax_jurisdictions', 'permissions', 'system_role_permissions', 'coa_templates',
    'coa_template_accounts', 'tax_code_templates', 'document_wording_templates', 'document_type_defaults'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_read', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seed data
-- ---------------------------------------------------------------------------

insert into public.currencies (code, name, minor_units, symbol) values
  ('PHP', 'Philippine Peso', 2, '₱'),
  ('USD', 'US Dollar', 2, '$'),
  ('EUR', 'Euro', 2, '€'),
  ('JPY', 'Japanese Yen', 0, '¥'),
  ('SGD', 'Singapore Dollar', 2, 'S$'),
  ('HKD', 'Hong Kong Dollar', 2, 'HK$'),
  ('AUD', 'Australian Dollar', 2, 'A$'),
  ('GBP', 'Pound Sterling', 2, '£'),
  ('CNY', 'Chinese Yuan', 2, '¥');

-- ⚠️ thresholds and default rates: confirm with an accountant (ARCHITECTURE.md §10).
insert into public.tax_jurisdictions (country_code, name, default_currency, default_timezone, rules) values
  ('PH', 'Philippines', 'PHP', 'Asia/Manila', jsonb_build_object(
    'vat_threshold', '3000000',
    'default_vat_rate', '0.12',
    'default_percentage_tax_rate', '0.03',
    'tin_pattern', '^\d{3}-?\d{3}-?\d{3}$',
    'branch_code_pattern', '^\d{3,5}$'
  ));

insert into public.permissions (key, module, description) values
  ('settings.organization.manage', 'settings', 'Edit organization profile, branches and preferences'),
  ('settings.users.manage', 'settings', 'Invite users, change roles, remove members'),
  ('settings.tax.manage', 'settings', 'Edit tax profile, registration history and tax codes'),
  ('settings.numbering.manage', 'settings', 'Edit document number prefixes and sequences'),
  ('settings.lock_date.manage', 'settings', 'Set or clear the transaction lock date'),
  ('accountant.accounts.manage', 'accountant', 'Create, edit and archive accounts'),
  ('accountant.journals.create', 'accountant', 'Create and edit draft manual journals'),
  ('accountant.journals.post', 'accountant', 'Post and edit posted manual journals'),
  ('accountant.journals.void', 'accountant', 'Void posted manual journals'),
  ('accountant.opening_balances.manage', 'accountant', 'Enter and post opening balances'),
  ('contacts.records.manage', 'contacts', 'Create and edit customers and vendors'),
  ('items.records.manage', 'items', 'Create and edit items'),
  ('sales.documents.create', 'sales', 'Create and edit draft sales documents'),
  ('sales.documents.post', 'sales', 'Post and send sales documents, record payments'),
  ('sales.documents.void', 'sales', 'Void posted sales documents'),
  ('purchases.documents.create', 'purchases', 'Create and edit draft purchase documents'),
  ('purchases.documents.post', 'purchases', 'Post purchase documents, record payments'),
  ('purchases.documents.void', 'purchases', 'Void posted purchase documents'),
  ('banking.accounts.manage', 'banking', 'Manage bank, e-wallet and card accounts'),
  ('banking.transactions.manage', 'banking', 'Import, match and categorize bank transactions'),
  ('banking.reconciliations.manage', 'banking', 'Reconcile bank accounts'),
  ('reports.financial.view', 'reports', 'View reports'),
  ('reports.financial.export', 'reports', 'Export reports'),
  ('audit.log.view', 'audit', 'View the full audit log'),
  ('attachments.files.manage', 'attachments', 'Upload and delete attachments');

insert into public.system_role_permissions (system_key, permission_key)
select 'admin', key from public.permissions
union all
select 'accountant', key from public.permissions
  where key not in ('settings.organization.manage', 'settings.users.manage')
union all
select 'staff', key from public.permissions
  where key in ('contacts.records.manage', 'items.records.manage', 'sales.documents.create',
                'sales.documents.post', 'purchases.documents.create', 'purchases.documents.post',
                'reports.financial.view', 'attachments.files.manage')
union all
select 'read_only', key from public.permissions
  where key in ('reports.financial.view');

insert into public.document_type_defaults (document_type, prefix, label) values
  ('quote', 'QT-', 'Quote'),
  ('sales_order', 'SO-', 'Sales Order'),
  ('invoice', 'INV-', 'Invoice'),
  ('credit_note', 'CN-', 'Credit Note'),
  ('customer_payment', 'PR-', 'Payment Received'),
  ('customer_refund', 'CRF-', 'Customer Refund'),
  ('purchase_order', 'PO-', 'Purchase Order'),
  ('bill', 'BILL-', 'Bill'),
  ('vendor_credit', 'VC-', 'Vendor Credit'),
  ('vendor_payment', 'PM-', 'Payment Made'),
  ('vendor_refund', 'VRF-', 'Vendor Refund'),
  ('expense', 'EXP-', 'Expense'),
  ('journal', 'JV-', 'Manual Journal'),
  ('opening_balance', 'OB-', 'Opening Balance'),
  ('transfer', 'TRF-', 'Transfer'),
  ('bank_deposit', 'DEP-', 'Deposit'),
  ('inventory_adjustment', 'ADJ-', 'Inventory Adjustment'),
  ('transfer_order', 'TO-', 'Transfer Order'),
  ('assembly_order', 'ASM-', 'Assembly Order'),
  ('work_order', 'WO-', 'Work Order');

-- PH standard SME chart of accounts. System keys are what posting functions look up.
with t as (
  insert into public.coa_templates (key, country_code, name, is_default)
  values ('ph_standard_sme', 'PH', 'Philippines — Standard SME', true)
  returning id
)
insert into public.coa_template_accounts
  (coa_template_id, code, name, account_type, account_subtype, system_key, allow_manual_posting, requires_feature)
select t.id, a.code, a.name, a.account_type::public.account_type, a.account_subtype::public.account_subtype,
       a.system_key, a.allow_manual_posting, a.requires_feature
from t, (values
  ('1000', 'Cash on Hand', 'asset', 'cash', 'cash_on_hand', true, null),
  ('1010', 'Petty Cash Fund', 'asset', 'cash', null, true, null),
  ('1020', 'Cash in Bank', 'asset', 'bank', 'default_bank', true, null),
  ('1030', 'Undeposited Funds', 'asset', 'other_current_asset', 'undeposited_funds', true, null),
  ('1100', 'Accounts Receivable', 'asset', 'accounts_receivable', 'accounts_receivable', false, null),
  ('1110', 'Allowance for Doubtful Accounts', 'asset', 'other_current_asset', null, true, null),
  ('1150', 'Advances to Officers and Employees', 'asset', 'other_current_asset', null, true, null),
  ('1200', 'Inventory', 'asset', 'inventory', 'inventory_asset', false, 'inventory'),
  ('1300', 'Prepaid Expenses', 'asset', 'other_current_asset', null, true, null),
  ('1310', 'Input VAT', 'asset', 'input_tax', 'input_vat', false, 'vat'),
  ('1320', 'Creditable Withholding Tax', 'asset', 'withholding_receivable', 'cwt_receivable', false, 'withholding'),
  ('1500', 'Property and Equipment', 'asset', 'fixed_asset', null, true, null),
  ('1510', 'Accumulated Depreciation', 'asset', 'accumulated_depreciation', null, true, null),
  ('1600', 'Security Deposits', 'asset', 'other_asset', null, true, null),
  ('2000', 'Accounts Payable', 'liability', 'accounts_payable', 'accounts_payable', false, null),
  ('2100', 'Accrued Expenses', 'liability', 'other_current_liability', null, true, null),
  ('2110', 'Customer Deposits', 'liability', 'other_current_liability', 'customer_deposits', true, null),
  ('2200', 'Output VAT', 'liability', 'output_tax', 'output_vat', false, 'vat'),
  ('2210', 'VAT Payable', 'liability', 'tax_payable', 'vat_payable', true, 'vat'),
  ('2220', 'Percentage Tax Payable', 'liability', 'tax_payable', 'percentage_tax_payable', true, 'percentage_tax'),
  ('2230', 'Expanded Withholding Tax Payable', 'liability', 'tax_payable', 'ewt_payable', false, 'withholding'),
  ('2240', 'Withholding Tax Payable — Compensation', 'liability', 'tax_payable', null, true, null),
  ('2250', 'SSS, PhilHealth and Pag-IBIG Payable', 'liability', 'other_current_liability', null, true, null),
  ('2260', 'Income Tax Payable', 'liability', 'tax_payable', null, true, null),
  ('2500', 'Loans Payable', 'liability', 'long_term_liability', null, true, null),
  ('3000', 'Owner''s Capital', 'equity', 'equity', 'owners_capital', true, null),
  ('3100', 'Owner''s Drawings', 'equity', 'equity', null, true, null),
  ('3200', 'Retained Earnings', 'equity', 'retained_earnings', 'retained_earnings', true, null),
  ('3900', 'Opening Balance Equity', 'equity', 'opening_balance_equity', 'opening_balance_equity', true, null),
  ('4000', 'Sales', 'income', 'income', 'sales', true, null),
  ('4010', 'Service Revenue', 'income', 'income', 'service_revenue', true, null),
  ('4100', 'Sales Returns and Allowances', 'income', 'income', 'sales_returns', true, null),
  ('4110', 'Sales Discounts', 'income', 'income', 'sales_discounts', true, null),
  ('4500', 'Other Income', 'income', 'other_income', null, true, null),
  ('4510', 'Interest Income', 'income', 'other_income', null, true, null),
  ('4900', 'Realized Foreign Exchange Gain or Loss', 'income', 'other_income', 'fx_gain_loss', true, null),
  ('5000', 'Cost of Goods Sold', 'expense', 'cost_of_goods_sold', 'cogs', true, null),
  ('6000', 'Salaries and Wages', 'expense', 'expense', null, true, null),
  ('6010', 'SSS, PhilHealth and Pag-IBIG Contributions', 'expense', 'expense', null, true, null),
  ('6100', 'Rent Expense', 'expense', 'expense', null, true, null),
  ('6110', 'Utilities Expense', 'expense', 'expense', null, true, null),
  ('6120', 'Communication Expense', 'expense', 'expense', null, true, null),
  ('6130', 'Transportation and Travel', 'expense', 'expense', null, true, null),
  ('6140', 'Representation and Entertainment', 'expense', 'expense', null, true, null),
  ('6150', 'Office Supplies', 'expense', 'expense', null, true, null),
  ('6160', 'Professional Fees', 'expense', 'expense', null, true, null),
  ('6170', 'Repairs and Maintenance', 'expense', 'expense', null, true, null),
  ('6180', 'Depreciation Expense', 'expense', 'expense', null, true, null),
  ('6190', 'Insurance Expense', 'expense', 'expense', null, true, null),
  ('6200', 'Taxes and Licenses', 'expense', 'expense', null, true, null),
  ('6210', 'Percentage Tax Expense', 'expense', 'expense', 'percentage_tax_expense', true, 'percentage_tax'),
  ('6220', 'Bank Charges', 'expense', 'expense', null, true, null),
  ('6230', 'Advertising and Promotion', 'expense', 'expense', null, true, null),
  ('6240', 'Bad Debts Expense', 'expense', 'expense', 'bad_debts', true, null),
  ('6900', 'Miscellaneous Expense', 'expense', 'expense', null, true, null),
  ('6990', 'Uncategorized Expense', 'expense', 'expense', 'uncategorized_expense', true, null),
  ('7000', 'Interest Expense', 'expense', 'other_expense', null, true, null)
) as a (code, name, account_type, account_subtype, system_key, allow_manual_posting, requires_feature);

-- PH tax codes. ⚠️ Rates and the ATC list must be confirmed by an accountant (Q8).
insert into public.tax_code_templates
  (country_code, kind, code, atc_code, description, rate, direction, vat_treatment, payee_type, sales_account_key, purchase_account_key)
values
  ('PH', 'vat', 'VAT12', null, 'VAT 12%', 0.12, 'both', 'vatable', null, 'output_vat', 'input_vat'),
  ('PH', 'vat', 'VAT0', null, 'Zero-rated (0%)', 0, 'both', 'zero_rated', null, 'output_vat', 'input_vat'),
  ('PH', 'vat', 'VATEX', null, 'VAT-exempt', 0, 'both', 'exempt', null, null, null),
  ('PH', 'percentage', 'PT3', null, 'Percentage tax 3% (Sec. 116)', 0.03, 'sales', null, null, 'percentage_tax_payable', null),
  ('PH', 'withholding', 'WI010', 'WI010', 'Professional fees — individual', 0.05, 'both', null, 'individual', 'cwt_receivable', 'ewt_payable'),
  ('PH', 'withholding', 'WC010', 'WC010', 'Professional fees — corporation', 0.10, 'both', null, 'corporation', 'cwt_receivable', 'ewt_payable'),
  ('PH', 'withholding', 'WI100', 'WI100', 'Rentals — individual', 0.05, 'both', null, 'individual', 'cwt_receivable', 'ewt_payable'),
  ('PH', 'withholding', 'WC100', 'WC100', 'Rentals — corporation', 0.05, 'both', null, 'corporation', 'cwt_receivable', 'ewt_payable'),
  ('PH', 'withholding', 'WI120', 'WI120', 'Contractors — individual', 0.02, 'both', null, 'individual', 'cwt_receivable', 'ewt_payable'),
  ('PH', 'withholding', 'WC120', 'WC120', 'Contractors — corporation', 0.02, 'both', null, 'corporation', 'cwt_receivable', 'ewt_payable'),
  ('PH', 'withholding', 'WI158', 'WI158', 'Goods purchased by top withholding agents — individual', 0.01, 'both', null, 'individual', 'cwt_receivable', 'ewt_payable'),
  ('PH', 'withholding', 'WC158', 'WC158', 'Goods purchased by top withholding agents — corporation', 0.01, 'both', null, 'corporation', 'cwt_receivable', 'ewt_payable'),
  ('PH', 'withholding', 'WI160', 'WI160', 'Services purchased by top withholding agents — individual', 0.02, 'both', null, 'individual', 'cwt_receivable', 'ewt_payable'),
  ('PH', 'withholding', 'WC160', 'WC160', 'Services purchased by top withholding agents — corporation', 0.02, 'both', null, 'corporation', 'cwt_receivable', 'ewt_payable');

-- ⚠️ Wording must be confirmed against the EOPT Act regulations (Q3). Placeholders are
-- resolved at render time from the tax profile in effect on the document date.
insert into public.document_wording_templates (country_code, registration_type, document_type, placement, content) values
  ('PH', 'vat_registered', 'invoice', 'title', 'SALES INVOICE'),
  ('PH', 'vat_registered', 'invoice', 'header', 'VAT REG TIN: {{tin}}-{{branch_code}}'),
  ('PH', 'non_vat', 'invoice', 'title', 'SALES INVOICE'),
  ('PH', 'non_vat', 'invoice', 'header', 'NON-VAT REG TIN: {{tin}}-{{branch_code}}'),
  ('PH', 'non_vat', 'invoice', 'footer', 'THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.'),
  ('PH', 'exempt', 'invoice', 'title', 'SALES INVOICE'),
  ('PH', 'exempt', 'invoice', 'header', 'VAT-EXEMPT TIN: {{tin}}-{{branch_code}}'),
  ('PH', 'exempt', 'invoice', 'footer', 'THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.');
