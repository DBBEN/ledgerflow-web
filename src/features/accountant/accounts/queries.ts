import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AccountSubtype, AccountType } from "./schemas";

export type AccountRow = {
  id: string;
  code: string;
  name: string;
  accountType: AccountType;
  accountSubtype: AccountSubtype;
  systemKey: string | null;
  parentId: string | null;
  description: string | null;
  isActive: boolean;
  allowManualPosting: boolean;
  balance: string;
};

export async function listAccounts(organizationId: string): Promise<AccountRow[]> {
  const supabase = await createClient();
  const [{ data: accounts, error }, { data: balances }] = await Promise.all([
    supabase
      .from("accounts")
      .select("id, code, name, account_type, account_subtype, system_key, parent_id, description, is_active, allow_manual_posting")
      .eq("organization_id", organizationId)
      .order("code"),
    supabase.from("account_balances").select("account_id, balance::text").eq("organization_id", organizationId),
  ]);
  if (error) throw error;

  const balanceById = new Map((balances ?? []).map((b) => [b.account_id, b.balance ?? "0"]));
  return (accounts ?? []).map((a) => ({
    id: a.id,
    code: a.code,
    name: a.name,
    accountType: a.account_type,
    accountSubtype: a.account_subtype,
    systemKey: a.system_key,
    parentId: a.parent_id,
    description: a.description,
    isActive: a.is_active,
    allowManualPosting: a.allow_manual_posting,
    balance: balanceById.get(a.id) ?? "0",
  }));
}
