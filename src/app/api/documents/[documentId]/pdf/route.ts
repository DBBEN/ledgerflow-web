import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadPdfData } from "@/features/sales/pdf/data";
import { pdfFilename, renderDocumentPdf } from "@/features/sales/pdf/document-pdf";

export const runtime = "nodejs";

// PDF of a quote, invoice, sales receipt, credit note or purchase order. RLS decides whether the signed-in user may see it.
export async function GET(request: NextRequest, { params }: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await params;
  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("organization_id, document_type").eq("id", documentId).maybeSingle();
  if (!doc || !["quote", "sales_order", "invoice", "sales_receipt", "credit_note", "purchase_order"].includes(doc.document_type)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const data = await loadPdfData(doc.organization_id, documentId);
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
