import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { settingsAccess } from "@/features/settings/sections";
import { listRegisters } from "@/features/pos/queries";
import { RegisterDialog } from "@/features/pos/components/register-dialog";

export const metadata: Metadata = { title: "Point of sale" };

export default async function PosSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("pos"));
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [registers, { data: warehouses }, { data: accounts }] = await Promise.all([
    listRegisters(orgId),
    supabase.from("warehouses").select("id, name").eq("organization_id", orgId).eq("is_active", true).order("name"),
    supabase
      .from("accounts")
      .select("id, code, name, account_subtype, system_key")
      .eq("organization_id", orgId)
      .eq("is_active", true)
      .or("account_subtype.in.(cash,bank,e_wallet,credit_card),system_key.eq.undeposited_funds")
      .order("code"),
  ]);
  const label = (a: { code: string; name: string }) => `${a.code} · ${a.name}`;
  const options = {
    warehouses: (warehouses ?? []).map((w) => ({ id: w.id, label: w.name })),
    cashAccounts: (accounts ?? []).filter((a) => a.account_subtype === "cash").map((a) => ({ id: a.id, label: label(a) })),
    moneyAccounts: (accounts ?? []).filter((a) => a.account_subtype !== "credit_card").map((a) => ({ id: a.id, label: label(a) })),
  };

  return (
    <>
      <PageHeader
        title="Point of sale"
        description="Registers (tills): where each sells stock from and where its cash and card payments go."
        actions={
          <RegisterDialog
            orgSlug={orgSlug}
            {...options}
            defaultValues={{
              name: "",
              warehouseId: options.warehouses[0]?.id ?? "",
              cashAccountId: options.cashAccounts[0]?.id ?? "",
              cardAccountId: "",
              receiptFooter: "",
              isActive: true,
            }}
            trigger={
              <Button>
                <PlusIcon />
                New register
              </Button>
            }
          />
        }
      />
      {!registers.length ? (
        <EmptyState title="No registers yet" description="Add one for each till or counter." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Register</TableHead>
                <TableHead>Sells from</TableHead>
                <TableHead className="hidden md:table-cell">Cash drawer</TableHead>
                <TableHead className="hidden md:table-cell">Cards</TableHead>
                <TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {registers.map((r) => (
                <TableRow key={r.id} className={r.is_active ? undefined : "text-muted-foreground"}>
                  <TableCell className="font-medium">
                    {r.name} {r.openSession ? <Badge variant="secondary">Open</Badge> : null}
                    {!r.is_active ? <Badge variant="outline">Archived</Badge> : null}
                  </TableCell>
                  <TableCell>{r.warehouses?.name}</TableCell>
                  <TableCell className="hidden md:table-cell">{r.cash ? label(r.cash) : "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">{r.card ? label(r.card) : "Not taken"}</TableCell>
                  <TableCell className="text-right">
                    <RegisterDialog
                      orgSlug={orgSlug}
                      registerId={r.id}
                      {...options}
                      defaultValues={{
                        name: r.name,
                        warehouseId: r.warehouse_id,
                        cashAccountId: r.cash_account_id,
                        cardAccountId: r.card_account_id ?? "",
                        receiptFooter: r.receipt_footer ?? "",
                        isActive: r.is_active,
                      }}
                      trigger={
                        <Button variant="ghost" size="sm">
                          Edit
                        </Button>
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
