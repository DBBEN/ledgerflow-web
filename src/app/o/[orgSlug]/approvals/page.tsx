import type { Metadata } from "next";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { ACCESS } from "@/lib/access";
import { getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { DOCUMENT_TYPE_LABELS, documentHref } from "@/features/documents/paths";

export const metadata: Metadata = { title: "Approvals" };

// Everything waiting for approval, oldest first. Each opens on its page to approve or reject.
export default async function ApprovalsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.approvals);
  const supabase = await createClient();
  const { data: docs } = await supabase
    .from("documents")
    .select("id, document_type, document_date, total::text, currency_code, submitted_at, submitted_by, reference, contacts(display_name)")
    .eq("organization_id", context.organization.id)
    .eq("status", "pending_approval")
    .order("submitted_at");
  const ids = [...new Set((docs ?? []).map((d) => d.submitted_by).filter((x): x is string => Boolean(x)))];
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const name = (id: string | null) => (people ?? []).find((p) => p.id === id)?.full_name ?? (people ?? []).find((p) => p.id === id)?.email ?? "—";

  return (
    <>
      <PageHeader title="Approvals" description="Documents sent for approval. Approving posts them; rejecting sends them back with your reason." />
      {!docs?.length ? (
        <EmptyState title="Nothing is waiting for approval" description="Turn approvals on and choose which documents need them under Settings › Approvals." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sent</TableHead>
                <TableHead>Document</TableHead>
                <TableHead>Customer or vendor</TableHead>
                <TableHead className="hidden md:table-cell">By</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => (
                <TableRow key={d.id} className="relative">
                  <TableCell>{d.submitted_at ? new Date(d.submitted_at).toLocaleDateString("en-PH") : "—"}</TableCell>
                  <TableCell>
                    <Link href={documentHref(orgSlug, d.document_type, d.id)} className="font-medium after:absolute after:inset-0 hover:underline">
                      {DOCUMENT_TYPE_LABELS[d.document_type]} dated {d.document_date}
                    </Link>
                    {d.reference ? <span className="ml-2 text-xs text-muted-foreground">{d.reference}</span> : null}
                  </TableCell>
                  <TableCell>{d.contacts?.display_name ?? "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">{name(d.submitted_by)}</TableCell>
                  <TableCell className="text-right">
                    <Money value={d.total} currency={d.currency_code} />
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
