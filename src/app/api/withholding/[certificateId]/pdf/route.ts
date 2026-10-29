import { NextResponse, type NextRequest } from "next/server";
import { loadIssuedCertificate, quarterLabel } from "@/features/purchases/withholding/certificate";
import { renderCertificatePdf } from "@/features/purchases/withholding/certificate-pdf";

export const runtime = "nodejs";

// BIR 2307 data for a certificate we issue to a vendor. RLS decides whether the signed-in
// user may see it.
export async function GET(request: NextRequest, { params }: { params: Promise<{ certificateId: string }> }) {
  const { certificateId } = await params;
  const certificate = await loadIssuedCertificate(certificateId);
  if (!certificate) return new NextResponse("Not found", { status: 404 });

  const pdf = await renderCertificatePdf(certificate);
  const name = `2307-${certificate.payee.name}-${quarterLabel(certificate.periodFrom)}`.replace(/[^A-Za-z0-9-]+/g, "_");
  const disposition = request.nextUrl.searchParams.get("download") ? "attachment" : "inline";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${disposition}; filename="${name}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
