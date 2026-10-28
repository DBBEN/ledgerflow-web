import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { listAuditLog } from "@/features/audit/queries";
import { describeEvent } from "@/features/audit/describe";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditLogPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  const [{ orgSlug }, { before }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  if (!can(context, "audit.log.view")) notFound();
  const beforeId = before && /^\d+$/.test(before) ? Number(before) : undefined;
  const events = await listAuditLog(context.organization.id, { before: beforeId });
  const oldest = events.at(-1)?.id;

  return (
    <>
      <PageHeader title="Audit log" description="Every change, who made it and when. Entries can't be edited or deleted." />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-44">When</TableHead>
              <TableHead className="w-40">Who</TableHead>
              <TableHead>What</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="text-muted-foreground">{new Date(e.occurredAt).toLocaleString("en-PH")}</TableCell>
                <TableCell>{e.actorName}</TableCell>
                <TableCell>{describeEvent(e) ?? `Updated ${e.tableName.replace(/_/g, " ")}`}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {events.length === 50 && oldest ? (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" asChild>
            <Link href={`?before=${oldest}`}>Older entries</Link>
          </Button>
        </div>
      ) : null}
    </>
  );
}
