import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { toDecimal } from "@/lib/money";
import { documentHref, DOCUMENT_TYPE_LABELS } from "@/features/documents/paths";
import { MOVEMENT_LABELS } from "@/features/inventory/stock/schemas";

export const metadata: Metadata = { title: "Stock card" };

const qty = (v: string) => toDecimal(v).toString();

// Every movement of one item, newest first, with the running quantity per warehouse.
export default async function StockCardPage({ params }: { params: Promise<{ orgSlug: string; itemId: string }> }) {
  const { orgSlug, itemId } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [{ data: item }, { data: movements }] = await Promise.all([
    supabase.from("items").select("id, name, unit, sku").eq("organization_id", orgId).eq("id", itemId).maybeSingle(),
    supabase
      .from("stock_movements")
      .select("id, movement_date, kind, quantity::text, total_cost::text, warehouse_id, warehouses(name), documents(id, document_type, number)")
      .eq("organization_id", orgId)
      .eq("item_id", itemId)
      .order("created_at")
      .limit(1000),
  ]);
  if (!item) notFound();
  const running = new Map<string, ReturnType<typeof toDecimal>>();
  const rows = (movements ?? [])
    .map((m) => {
      const next = (running.get(m.warehouse_id) ?? toDecimal("0")).plus(m.quantity);
      running.set(m.warehouse_id, next);
      return { ...m, balance: next.toString() };
    })
    .reverse();
  const currency = context.organization.base_currency;

  return (
    <>
      <Link href={`/o/${orgSlug}/inventory/stock`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" />
        Stock on hand
      </Link>
      <PageHeader title={item.name} description={`Stock card${item.sku ? ` · ${item.sku}` : ""}${item.unit ? ` · in ${item.unit}` : ""}`} />
      {!rows.length ? (
        <EmptyState title="No movements yet" description="Purchases, sales, adjustments and transfers of this item show here." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Document</TableHead>
                <TableHead className="hidden sm:table-cell">Movement</TableHead>
                <TableHead>Warehouse</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="hidden text-right md:table-cell">Cost</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>{m.movement_date}</TableCell>
                  <TableCell>
                    {m.documents ? (
                      <Link href={documentHref(orgSlug, m.documents.document_type, m.documents.id)} className="hover:underline">
                        {m.documents.number ?? DOCUMENT_TYPE_LABELS[m.documents.document_type]}
                      </Link>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{MOVEMENT_LABELS[m.kind] ?? m.kind}</TableCell>
                  <TableCell>{m.warehouses?.name}</TableCell>
                  <TableCell className={`text-right ${Number(m.quantity) < 0 ? "text-destructive" : ""}`}>{qty(m.quantity)}</TableCell>
                  <TableCell className="hidden text-right md:table-cell">
                    <Money value={m.total_cost} currency={currency} />
                  </TableCell>
                  <TableCell className="text-right">{m.balance}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
