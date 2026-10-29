import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getPurchaseLookups } from "@/features/purchases/lookups";
import { purchaseKind, type PurchaseKindKey } from "@/features/purchases/kinds";
import { getPurchaseDocument } from "@/features/purchases/documents/queries";
import { toPurchaseFormValues } from "@/features/purchases/documents/form-defaults";
import { PurchaseDocumentForm } from "@/features/purchases/documents/components/purchase-document-form";

export const metadata: Metadata = { title: "Edit" };

export default async function EditPurchaseDocumentPage({ params }: { params: Promise<{ orgSlug: string; kind: string; documentId: string }> }) {
  const { orgSlug, kind: segment, documentId } = await params;
  const kind = purchaseKind(segment);
  if (!kind) notFound();
  const context = await getOrgContext(orgSlug);
  const detail = await getPurchaseDocument(context.organization.id, documentId);
  if (!detail || detail.doc.document_type !== kind.type || detail.doc.status === "void") notFound();
  const isPo = kind.type === "purchase_order";
  if (isPo && detail.doc.status === "closed") notFound();
  const isPosted = !isPo && detail.doc.status !== "draft";
  if (!can(context, isPosted ? "purchases.documents.post" : "purchases.documents.create")) notFound();
  const lookups = await getPurchaseLookups(context.organization.id);

  return (
    <>
      <PageHeader title={`Edit ${detail.doc.number ?? `draft ${kind.label.toLowerCase()}`}`} />
      <Card>
        <CardContent>
          <PurchaseDocumentForm
            orgSlug={orgSlug}
            kindKey={kind.segment as PurchaseKindKey}
            documentId={documentId}
            isPosted={isPosted}
            defaultValues={toPurchaseFormValues(detail)}
            lookups={lookups}
            canPost={can(context, "purchases.documents.post")}
            currency={context.organization.base_currency}
          />
        </CardContent>
      </Card>
    </>
  );
}
