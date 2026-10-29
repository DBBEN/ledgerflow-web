import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CsvImportDialog } from "@/components/shared/csv-import-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { importContacts } from "@/features/contacts/actions";
import { listContacts, payablesByVendor } from "@/features/contacts/queries";
import { CONTACT_CSV_COLUMNS, VAT_STATUS_LABELS } from "@/features/contacts/schemas";

export const metadata: Metadata = { title: "Vendors" };

export default async function VendorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ q?: string; archived?: string }>;
}) {
  const [{ orgSlug }, { q, archived }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const [contacts, payables] = await Promise.all([
    listContacts(orgId, { q, archived: archived === "1", role: "vendor" }),
    payablesByVendor(orgId),
  ]);
  const base = `/o/${orgSlug}/purchases/vendors`;
  const canManage = can(context, "contacts.records.manage");

  return (
    <>
      <PageHeader
        title="Vendors"
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/export/${orgSlug}/vendors`}>
                <DownloadIcon />
                Export CSV
              </a>
            </Button>
            {canManage ? (
              <>
                <CsvImportDialog title="Import vendors" columns={CONTACT_CSV_COLUMNS} onImport={importContacts.bind(null, orgSlug, "vendor")} />
                <Button asChild>
                  <Link href={`${base}/new`}>
                    <PlusIcon />
                    New vendor
                  </Link>
                </Button>
              </>
            ) : null}
          </>
        }
      />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search vendors" aria-label="Search vendors" className="max-w-xs" />
        {archived === "1" ? <input type="hidden" name="archived" value="1" /> : null}
        <Button type="submit" variant="outline">
          Search
        </Button>
        <Button variant="ghost" asChild>
          <Link href={archived === "1" ? base : `${base}?archived=1`}>{archived === "1" ? "Active vendors" : "Archived vendors"}</Link>
        </Button>
      </form>
      {contacts.length === 0 ? (
        <EmptyState
          title={q ? "No vendors match" : "No vendors yet"}
          action={
            canManage && !q ? (
              <Button asChild>
                <Link href={`${base}/new`}>Add a vendor</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">VAT status</TableHead>
                <TableHead className="hidden lg:table-cell">TIN</TableHead>
                <TableHead className="text-right">Payable</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contacts.map((c) => (
                <TableRow key={c.id} className="relative">
                  <TableCell>
                    <Link href={`${base}/${c.id}`} className="font-medium after:absolute after:inset-0 hover:underline">
                      {c.display_name}
                    </Link>
                    {c.company_name && c.company_name !== c.display_name ? (
                      <div className="text-xs text-muted-foreground">{c.company_name}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {VAT_STATUS_LABELS[c.vat_status as keyof typeof VAT_STATUS_LABELS]}
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs lg:table-cell">{c.tin}</TableCell>
                  <TableCell className="text-right">
                    <Money value={payables.get(c.id) ?? 0} currency={context.organization.base_currency} blankZero />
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
