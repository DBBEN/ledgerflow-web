import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CsvImportDialog } from "@/components/shared/csv-import-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { getSalesLookups } from "@/features/sales/lookups";
import { profileOn } from "@/features/sales/tax-context";
import { importItems } from "@/features/items/actions";
import { ITEM_CSV_COLUMNS, ITEM_TYPE_LABELS, type ItemInput } from "@/features/items/schemas";
import { ItemDialog } from "@/features/items/components/item-dialog";
import { ItemActiveToggle } from "@/features/items/components/item-active-toggle";

export const metadata: Metadata = { title: "Items" };

const emptyItem: ItemInput = {
  itemType: "service", name: "", sku: "", description: "", unit: "", salesPrice: "", salesAccountId: "", salesTaxCodeId: "",
};

export default async function ItemsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ archived?: string; new?: string }>;
}) {
  const [{ orgSlug }, { archived, new: openNew }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const supabase = await createClient();
  const showArchived = archived === "1";
  const [{ data: items }, lookups] = await Promise.all([
    supabase
      .from("items")
      .select("id, name, sku, item_type, description, unit, sales_price::text, sales_account_id, sales_tax_code_id, is_active")
      .eq("organization_id", orgId)
      .eq("is_active", !showArchived)
      .order("name"),
    getSalesLookups(orgId),
  ]);
  const canManage = can(context, "items.records.manage");
  const isVat = profileOn(lookups.taxProfiles, new Date().toISOString().slice(0, 10))?.isVat ?? false;
  const dialogProps = { orgSlug, incomeAccounts: lookups.incomeAccounts, vatCodes: lookups.vatCodes, isVat };
  const accountName = new Map(lookups.incomeAccounts.map((a) => [a.id, `${a.code} · ${a.name}`]));

  return (
    <>
      <PageHeader
        title="Items"
        description="Products and services you sell. Inventory tracking comes in a later phase."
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
                <ItemDialog
                  defaultOpen={openNew === "item"}
                  {...dialogProps}
                  defaultValues={emptyItem}
                  trigger={
                    <Button>
                      <PlusIcon />
                      New item
                    </Button>
                  }
                />
              </>
            ) : null}
          </>
        }
      />
      {!items?.length ? (
        <EmptyState title={showArchived ? "No archived items" : "No items yet"} description="Add the products and services you invoice for." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Type</TableHead>
                <TableHead className="hidden lg:table-cell">Income account</TableHead>
                <TableHead className="text-right">Price</TableHead>
                {canManage ? <TableHead className="w-36" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="font-medium">{item.name}</div>
                    {item.sku ? <div className="font-mono text-xs text-muted-foreground">{item.sku}</div> : null}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Badge variant="outline">{ITEM_TYPE_LABELS[item.item_type as keyof typeof ITEM_TYPE_LABELS] ?? item.item_type}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">
                    {item.sales_account_id ? accountName.get(item.sales_account_id) : "Default"}
                  </TableCell>
                  <TableCell className="text-right">
                    {item.sales_price ? <Money value={item.sales_price} currency={context.organization.base_currency} /> : "—"}
                    {item.unit ? <span className="text-xs text-muted-foreground"> / {item.unit}</span> : null}
                  </TableCell>
                  {canManage ? (
                    <TableCell className="text-right">
                      <ItemDialog
                        {...dialogProps}
                        itemId={item.id}
                        defaultValues={{
                          itemType: item.item_type === "non_inventory" ? "non_inventory" : "service",
                          name: item.name,
                          sku: item.sku ?? "",
                          description: item.description ?? "",
                          unit: item.unit ?? "",
                          salesPrice: item.sales_price ?? "",
                          salesAccountId: item.sales_account_id ?? "",
                          salesTaxCodeId: item.sales_tax_code_id ?? "",
                        }}
                        trigger={
                          <Button variant="ghost" size="sm">
                            Edit
                          </Button>
                        }
                      />
                      <ItemActiveToggle orgSlug={orgSlug} itemId={item.id} active={item.is_active} />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
