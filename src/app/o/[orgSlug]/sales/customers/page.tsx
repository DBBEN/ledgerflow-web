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
import { listContacts, receivablesByCustomer } from "@/features/contacts/queries";
import { CONTACT_CSV_COLUMNS } from "@/features/contacts/schemas";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ q?: string; archived?: string }>;
}) {
  const [{ orgSlug }, { q, archived }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const [contacts, receivables] = await Promise.all([
    listContacts(orgId, { q, archived: archived === "1" }),
    receivablesByCustomer(orgId),
  ]);
  const base = `/o/${orgSlug}/sales/customers`;
  const canManage = can(context, "contacts.records.manage");

  return (
    <>
      <PageHeader
        title="Customers"
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/export/${orgSlug}/customers`}>
                <DownloadIcon />
                Export CSV
              </a>
            </Button>
            {canManage ? (
              <>
                <CsvImportDialog title="Import customers" columns={CONTACT_CSV_COLUMNS} onImport={importContacts.bind(null, orgSlug, "customer")} />
                <Button asChild>
                  <Link href={`${base}/new`}>
                    <PlusIcon />
                    New customer
                  </Link>
                </Button>
              </>
            ) : null}
          </>
        }
      />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search customers" aria-label="Search customers" className="max-w-xs" />
        {archived === "1" ? <input type="hidden" name="archived" value="1" /> : null}
        <Button type="submit" variant="outline">
          Search
        </Button>
        <Button variant="ghost" asChild>
          <Link href={archived === "1" ? base : `${base}?archived=1`}>{archived === "1" ? "Active customers" : "Archived customers"}</Link>
        </Button>
      </form>
      {contacts.length === 0 ? (
        <EmptyState
          title={q ? "No customers match" : "No customers yet"}
          action={
            canManage && !q ? (
              <Button asChild>
                <Link href={`${base}/new`}>Add a customer</Link>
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
                <TableHead className="hidden md:table-cell">Email</TableHead>
                <TableHead className="hidden lg:table-cell">TIN</TableHead>
                <TableHead className="text-right">Receivable</TableHead>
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
                  <TableCell className="hidden text-muted-foreground md:table-cell">{c.email}</TableCell>
                  <TableCell className="hidden font-mono text-xs lg:table-cell">{c.tin}</TableCell>
                  <TableCell className="text-right">
                    <Money value={receivables.get(c.id) ?? 0} currency={context.organization.base_currency} blankZero />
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
