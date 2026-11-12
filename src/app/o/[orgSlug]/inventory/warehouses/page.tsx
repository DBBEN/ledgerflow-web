import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { EMPTY_WAREHOUSE } from "@/features/inventory/stock/schemas";
import { WarehouseDialog } from "@/features/inventory/stock/components/warehouse-dialog";

export const metadata: Metadata = { title: "Warehouses" };

export default async function WarehousesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [{ data: warehouses }, { data: levels }] = await Promise.all([
    supabase.from("warehouses").select("id, code, name, address, parent_id, is_default, is_active").eq("organization_id", orgId).order("name"),
    supabase.rpc("stock_on_hand", { p_organization_id: orgId }),
  ]);
  const list = warehouses ?? [];
  const value = new Map<string, number>();
  for (const l of levels ?? []) value.set(l.warehouse_id, (value.get(l.warehouse_id) ?? 0) + Number(l.value));
  // Warehouses first, each followed by its locations.
  const ordered = list.filter((w) => !w.parent_id).flatMap((w) => [w, ...list.filter((c) => c.parent_id === w.id)]);
  const rest = list.filter((w) => !ordered.includes(w));
  const parents = list.filter((w) => w.is_active).map((w) => ({ id: w.id, name: w.name }));
  const canManage = can(context, "inventory.stock.manage");

  return (
    <>
      <PageHeader
        title="Warehouses"
        description="Where stock is kept: warehouses, stores and the locations inside them."
        actions={
          canManage ? (
            <WarehouseDialog
              orgSlug={orgSlug}
              defaultValues={EMPTY_WAREHOUSE}
              parents={parents}
              trigger={
                <Button>
                  <PlusIcon />
                  New warehouse
                </Button>
              }
            />
          ) : null
        }
      />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-24">Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead className="hidden md:table-cell">Address</TableHead>
              <TableHead className="text-right">Stock value</TableHead>
              {canManage ? <TableHead className="w-16" /> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...ordered, ...rest].map((w) => (
              <TableRow key={w.id} className={w.is_active ? undefined : "text-muted-foreground"}>
                <TableCell className="font-mono">{w.code}</TableCell>
                <TableCell>
                  <span className={w.parent_id ? "pl-4" : "font-medium"}>{w.parent_id ? `↳ ${w.name}` : w.name}</span>{" "}
                  {w.is_default ? <Badge variant="secondary">Default</Badge> : null}
                  {!w.is_active ? <Badge variant="outline">Archived</Badge> : null}
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">{w.address ?? "—"}</TableCell>
                <TableCell className="text-right">
                  <Money value={String(value.get(w.id) ?? 0)} currency={context.organization.base_currency} />
                </TableCell>
                {canManage ? (
                  <TableCell className="text-right">
                    <WarehouseDialog
                      orgSlug={orgSlug}
                      warehouseId={w.id}
                      parents={parents}
                      defaultValues={{
                        code: w.code,
                        name: w.name,
                        address: w.address ?? "",
                        parentId: w.parent_id ?? "",
                        isDefault: w.is_default,
                        isActive: w.is_active,
                      }}
                      trigger={
                        <Button variant="ghost" size="sm">
                          Edit
                        </Button>
                      }
                    />
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
