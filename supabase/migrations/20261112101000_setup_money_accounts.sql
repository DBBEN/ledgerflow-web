-- Money accounts at setup (Phase 6 follow-up). Right after creating an organization, the owner
-- says which accounts the business uses: the default "Cash in Bank" becomes their main bank (name,
-- bank, last 4 digits) and the other banks, e-wallets, cash registers and credit cards are added,
-- each with the next free account code. One call, one transaction.

-- The next unused code from p_start in steps of 10 (1050, 1060, ... for money; 2050, ... for cards).
create function private.next_account_code(p_organization_id uuid, p_start integer)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select min(c)::text
  from generate_series(p_start, p_start + 990, 10) c
  where not exists (select 1 from public.accounts a where a.organization_id = p_organization_id and a.code = c::text);
$$;

--   p_main_bank: { name, institution, account_number_last4 } for the default bank account, or null
--   p_accounts:  [{ kind (bank | e_wallet | cash | credit_card), name, institution, account_number_last4 }]
create function public.setup_money_accounts(p_organization_id uuid, p_main_bank jsonb, p_accounts jsonb)
returns setof public.accounts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bank public.accounts;
  r record;
begin
  perform private.require_permission(p_organization_id, 'banking.accounts.manage');
  if jsonb_typeof(coalesce(p_accounts, '[]')) <> 'array' then
    raise exception 'Accounts must be a list' using errcode = 'LF005';
  end if;

  if nullif(trim(p_main_bank ->> 'name'), '') is not null then
    select * into v_bank from public.accounts where organization_id = p_organization_id and system_key = 'default_bank';
    if found then
      return next public.save_bank_account(p_organization_id, v_bank.id, jsonb_build_object(
        'code', v_bank.code, 'name', p_main_bank ->> 'name', 'description', v_bank.description,
        'institution', p_main_bank ->> 'institution', 'account_number_last4', p_main_bank ->> 'account_number_last4'));
    end if;
  end if;

  for r in
    select x.* from jsonb_to_recordset(coalesce(p_accounts, '[]')) as x (kind text, name text, institution text, account_number_last4 text)
    where nullif(trim(x.name), '') is not null
  loop
    if exists (select 1 from public.accounts where organization_id = p_organization_id and lower(name) = lower(trim(r.name))) then
      raise exception 'You already have an account named %', trim(r.name) using errcode = 'LF005';
    end if;
    return next public.save_bank_account(p_organization_id, null, jsonb_build_object(
      'kind', r.kind, 'name', trim(r.name), 'institution', r.institution, 'account_number_last4', r.account_number_last4,
      'code', private.next_account_code(p_organization_id, case when r.kind = 'credit_card' then 2050 else 1050 end)));
  end loop;
end;
$$;

revoke execute on function public.setup_money_accounts(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.setup_money_accounts(uuid, jsonb, jsonb) to authenticated;
