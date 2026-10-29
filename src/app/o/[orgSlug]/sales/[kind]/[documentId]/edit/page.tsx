import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getSalesLookups } from "@/features/sales/lookups";
import { salesKind, type SalesKindKey } from "@/features/sales/documents/kinds";
import { getSalesDocument } from "@/features/sales/documents/queries";
import { toFormValues } from "@/features/sales/documents/form-defaults";
import { SalesDocumentForm } from "@/features/sales/documents/components/sales-document-form";

export const metadata: Metadata = { title: "Edit" };

export default async function EditSalesDocumentPage({ params }: { params: Promise<{ orgSlug: string; kind: string; documentId: string }> }) {
  const { orgSlug, kind: segment, documentId } = await params;
  const kind = salesKind(segment);
  if (!kind) notFound();
  const context = await getOrgContext(orgSlug);
  const detail = await getSalesDocument(context.organization.id, documentId);
  if (!detail || detail.doc.document_type !== kind.type || detail.doc.status === "void") notFound();
  const isPosted = kind.type !== "quote" && kind.type !== "sales_order" && detail.doc.status !== "draft";
  if (!can(context, isPosted ? "sales.documents.post" : "sales.documents.create")) notFound();
  if ((kind.type === "quote" || kind.type === "sales_order") && ["closed", "declined"].includes(detail.doc.status)) notFound();
  const lookups = await getSalesLookups(context.organization.id);

  return (
    <>
      <PageHeader title={`Edit ${detail.doc.number ?? `draft ${kind.label.toLowerCase()}`}`} />
      <Card>
        <CardContent>
          <SalesDocumentForm
            orgSlug={orgSlug}
            kindKey={kind.segment as SalesKindKey}
            documentId={documentId}
            isPosted={isPosted}
            isConfirmed={kind.type === "sales_order" && detail.doc.status === "open"}
            defaultValues={toFormValues(detail)}
            lookups={lookups}
            canPost={can(context, "sales.documents.post")}
            currency={context.organization.base_currency}
          />
        </CardContent>
      </Card>
    </>
  );
}
