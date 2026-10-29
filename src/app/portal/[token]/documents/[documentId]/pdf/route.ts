import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadPdfData } from "@/features/sales/pdf/data";
import { pdfFilename, renderDocumentPdf } from "@/features/sales/pdf/document-pdf";

export const runtime = "nodejs";

// A portal customer's invoice or credit note as PDF. portal_document checks the link may show it.
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string; documentId: string }> }) {
  const { token, documentId } = await params;
  const admin = createAdminClient();
  const { data: organizationId, error } = await admin.rpc("portal_document", { p_token: token, p_document_id: documentId });
  if (error || !organizationId) return new NextResponse("Not found", { status: 404 });
  const data = await loadPdfData(organizationId, documentId, admin);
  if (!data) return new NextResponse("Not found", { status: 404 });
  const pdf = await renderDocumentPdf(data);
  const disposition = request.nextUrl.searchParams.get("download") ? "attachment" : "inline";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${disposition}; filename="${pdfFilename(data)}"`,
      "cache-control": "private, no-store",
    },
  });
}
