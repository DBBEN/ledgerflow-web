import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { toDecimal } from "@/lib/money";

export const metadata: Metadata = { title: "Stock on hand" };

const qty = (v: number | string) => toDecimal(String(v)).toDecimalPlaces(6).toString();

export default async function StockPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ warehouse?: string }>;
}) {
  const [{ orgSlug }, { warehouse }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [{ data: rows }, { data: warehouses }] = await Promise.all([
    supabase.rpc("stock_on_hand", { p_organization_id: orgId, p_warehouse_id: warehouse || undefined }),
    supabase.from("warehouses").select("id, name").eq("organization_id", orgId).eq("is_active", true).order("name"),
  ]);
  const list = rows ?? [];
  const total = list.reduce((sum, r) => sum.plus(String(r.value)), toDecimal("0"));
  const currency = context.organization.base_currency;
  const canManage = can(context, "inventory.stock.manage");

  return (
    <>
      <PageHeader
        title="Stock on hand"
        description="Quantity and value of tracked items, by warehouse, at their average cost."
        actions={
          canManage ? (
            <>
              <Button variant="outline" asChild>
                <Link href={`/o/${orgSlug}/inventory/transfers/new`}>Transfer stock</Link>
              </Button>
              <Button asChild>
                <Link href={`/o/${orgSlug}/inventory/adjustments/new`}>Adjust stock</Link>
              </Button>
            </>
          ) : null
        }
      />
      {(warehouses ?? []).length > 1 ? (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button variant={warehouse ? "outline" : "secondary"} size="sm" asChild>
            <Link href="?">All warehouses</Link>
          </Button>
          {(warehouses ?? []).map((w) => (
            <Button key={w.id} variant={warehouse === w.id ? "secondary" : "outline"} size="sm" asChild>
              <Link href={`?warehouse=${w.id}`}>{w.name}</Link>
            </Button>
          ))}
        </div>
      ) : null}
      {!list.length ? (
        <EmptyState title="No stock yet" description="Bills of tracked items, adjustments and production add stock here." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Warehouse</TableHead>
                <TableHead className="text-right">On hand</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Average cost</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((r) => (
                <TableRow key={`${r.item_id}:${r.warehouse_id}`}>
                  <TableCell>
                    <Link href={`/o/${orgSlug}/inventory/stock/${r.item_id}`} className="font-medium hover:underline">
                      {r.item_name}
                    </Link>
                    {r.sku ? <div className="font-mono text-xs text-muted-foreground">{r.sku}</div> : null}
                  </TableCell>
                  <TableCell>{r.warehouse_name}</TableCell>
                  <TableCell className={`text-right ${Number(r.quantity) < 0 ? "text-destructive" : ""}`}>
                    {qty(r.quantity)} {r.unit ?? ""}
                  </TableCell>
                  <TableCell className="hidden text-right sm:table-cell">
                    {r.average_cost !== null ? <Money value={String(r.average_cost)} currency={currency} /> : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={String(r.value)} currency={currency} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={4}>Total</TableCell>
                <TableCell className="text-right">
                  <Money value={total.toString()} currency={currency} />
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </>
  );
}
