import { NextResponse, type NextRequest } from "next/server";
import { gateway } from "@/lib/payments";
import { recordGatewayEvent } from "@/features/portal/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A payment gateway's webhook (ADR-0016). The gateway verifies the signature; a paid checkout
// records the customer payment once. Errors answer 500 so the gateway retries.
export async function POST(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const g = gateway(provider);
  if (!g) return new NextResponse("Unknown provider", { status: 404 });
  const rawBody = await request.text();
  let event;
  try {
    event = await g.parseWebhook(rawBody, request.headers);
  } catch {
    return new NextResponse("Invalid signature", { status: 401 });
  }
  if (!event) return NextResponse.json({ ok: true, ignored: true });
  try {
    await recordGatewayEvent(g.key, event.reference, event.status, event.amount);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[payments webhook]", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
