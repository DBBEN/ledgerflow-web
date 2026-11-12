import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, ImageIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CsvImportDialog } from "@/components/shared/csv-import-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { importItems } from "@/features/items/actions";
import { itemImageUrls } from "@/features/items/queries";
import { ITEM_CSV_COLUMNS, ITEM_TYPE_LABELS } from "@/features/items/schemas";
import { ItemActiveToggle } from "@/features/items/components/item-active-toggle";

export const metadata: Metadata = { title: "Items" };

export default async function ItemsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ archived?: string }>;
}) {
  const [{ orgSlug }, { archived }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const supabase = await createClient();
  const showArchived = archived === "1";
  const [{ data: items }, { data: levels }] = await Promise.all([
    supabase
      .from("items")
      .select("id, name, sku, item_type, unit, image_path, can_sell, can_purchase, can_make, show_in_pos, sales_price::text, purchase_price::text, is_active")
      .eq("organization_id", orgId)
      .eq("is_active", !showArchived)
      .order("name"),
    supabase.rpc("stock_on_hand", { p_organization_id: orgId }),
  ]);
  const onHand = new Map<string, number>();
  for (const l of levels ?? []) onHand.set(l.item_id, (onHand.get(l.item_id) ?? 0) + Number(l.quantity));
  const images = await itemImageUrls((items ?? []).flatMap((i) => (i.image_path ? [i.image_path] : [])));
  const canManage = can(context, "items.records.manage");
  const currency = context.organization.base_currency;
  const base = `/o/${orgSlug}/inventory/items`;

  return (
    <>
      <PageHeader
        title="Items"
        description="Products and services you sell, buy or make."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={showArchived ? "?" : "?archived=1"}>{showArchived ? "Active items" : "Archived items"}</Link>
            </Button>
            <Button variant="outline" asChild>
              <a href={`/api/export/${orgSlug}/items`}>
                <DownloadIcon />
                Export CSV
              </a>
            </Button>
            {canManage ? (
              <>
                <CsvImportDialog title="Import items" columns={ITEM_CSV_COLUMNS} onImport={importItems.bind(null, orgSlug)} />
                <Button asChild>
                  <Link href={`${base}/new`}>
                    <PlusIcon />
                    New item
                  </Link>
                </Button>
              </>
            ) : null}
          </>
        }
      />
      {!items?.length ? (
        <EmptyState title={showArchived ? "No archived items" : "No items yet"} description="Add the products and services you sell, buy or make." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12" />
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Type</TableHead>
                <TableHead className="hidden lg:table-cell">For</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Cost</TableHead>
                <TableHead className="text-right">On hand</TableHead>
                {canManage ? <TableHead className="w-28" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const image = item.image_path ? images.get(item.image_path) : undefined;
                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="flex size-9 items-center justify-center overflow-hidden rounded border bg-muted/40">
                        {/* eslint-disable-next-line @next/next/no-img-element -- signed URL from private storage */}
                        {image ? <img src={image} alt="" className="size-full object-cover" /> : <ImageIcon className="size-4 text-muted-foreground" />}
                      </div>
                    </TableCell>
                    <TableCell>
                      {canManage ? (
                        <Link href={`${base}/${item.id}`} className="font-medium hover:underline">
                          {item.name}
                        </Link>
                      ) : (
                        <div className="font-medium">{item.name}</div>
                      )}
                      {item.sku ? <div className="font-mono text-xs text-muted-foreground">{item.sku}</div> : null}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge variant="outline">{ITEM_TYPE_LABELS[item.item_type as keyof typeof ITEM_TYPE_LABELS] ?? item.item_type}</Badge>
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                      {[item.can_sell && "Sell", item.can_purchase && "Purchase", item.can_make && "Make", item.show_in_pos && "POS"].filter(Boolean).join(" · ")}
                    </TableCell>
                    <TableCell className="text-right">
                      {item.can_sell && item.sales_price ? <Money value={item.sales_price} currency={currency} /> : "—"}
                      {item.unit ? <span className="text-xs text-muted-foreground"> / {item.unit}</span> : null}
                    </TableCell>
                    <TableCell className="hidden text-right sm:table-cell">
                      {item.can_purchase && item.purchase_price ? <Money value={item.purchase_price} currency={currency} /> : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {item.item_type === "inventory" ? (
                        <Link href={`/o/${orgSlug}/inventory/stock/${item.id}`} className="hover:underline">
                          {onHand.get(item.id) ?? 0}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    {canManage ? (
                      <TableCell className="text-right">
                        <ItemActiveToggle orgSlug={orgSlug} itemId={item.id} active={item.is_active} />
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
