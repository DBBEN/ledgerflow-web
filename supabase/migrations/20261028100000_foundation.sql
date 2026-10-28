-- Foundation: extensions, schemas, default privileges, enums and generic trigger helpers.
-- See docs/ARCHITECTURE.md §4 (conventions) and docs/SCHEMA_CHANGELOG.md.

create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Helpers that RLS policies and triggers call. Not exposed through PostgREST.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Defense in depth: anon never touches business tables, and functions are not
-- executable by PUBLIC unless granted explicitly.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema private revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Enums (closed sets the code branches on)
-- ---------------------------------------------------------------------------

create type public.account_type as enum ('asset', 'liability', 'equity', 'income', 'expense');

create type public.account_subtype as enum (
  -- assets
  'cash', 'bank', 'e_wallet', 'accounts_receivable', 'other_current_asset', 'input_tax',
  'withholding_receivable', 'inventory', 'fixed_asset', 'accumulated_depreciation', 'other_asset',
  -- liabilities
  'accounts_payable', 'credit_card', 'other_current_liability', 'output_tax', 'tax_payable',
  'long_term_liability',
  -- equity
  'equity', 'retained_earnings', 'opening_balance_equity',
  -- income
  'income', 'other_income',
  -- expenses
  'cost_of_goods_sold', 'expense', 'other_expense'
);

-- Includes planned types so the enum never needs restructuring (ADR-0003).
create type public.document_type as enum (
  'quote', 'sales_order', 'invoice', 'credit_note', 'customer_payment', 'customer_refund',
  'purchase_order', 'bill', 'vendor_credit', 'vendor_payment', 'vendor_refund', 'expense',
  'journal', 'opening_balance', 'transfer', 'bank_deposit',
  'inventory_adjustment', 'transfer_order', 'assembly_order', 'work_order'
);

create type public.document_status as enum (
  'draft', 'pending_approval', 'posted', 'open', 'partially_paid', 'paid', 'void',
  'accepted', 'declined', 'expired', 'closed'
);

create type public.item_type as enum ('service', 'non_inventory', 'inventory', 'assembly');

create type public.registration_type as enum ('vat_registered', 'non_vat', 'exempt');

create type public.tax_kind as enum ('vat', 'percentage', 'withholding');

create type public.vat_treatment as enum ('vatable', 'exempt', 'zero_rated', 'non_vat_supplier', 'none');

create type public.entry_kind as enum ('original', 'reversal', 'application', 'fx_revaluation');

create type public.member_status as enum ('active', 'suspended');

-- ---------------------------------------------------------------------------
-- Generic trigger helpers
-- ---------------------------------------------------------------------------

-- Sets updated_at / updated_by on every UPDATE.
create function private.set_updated()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

-- Columns whose values differ between two row images.
create function private.changed_columns(p_old jsonb, p_new jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(k order by k), '{}')
  from (
    select key as k from jsonb_each(coalesce(p_new, '{}'))
    union
    select key from jsonb_each(coalesce(p_old, '{}'))
  ) keys
  where (p_old -> k) is distinct from (p_new -> k);
$$;
