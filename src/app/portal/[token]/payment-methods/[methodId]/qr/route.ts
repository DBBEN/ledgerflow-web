import { NextResponse } from "next/server";
import { getPaymentMethodQr } from "@/features/portal/server";

export const runtime = "nodejs";

// A payment method's QR code for the portal; portal_payment_method_qr checks the link.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string; methodId: string }> }) {
  const { token, methodId } = await params;
  const file = await getPaymentMethodQr(token, methodId);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(file, { headers: { "content-type": file.type || "image/png", "cache-control": "private, max-age=300" } });
}
