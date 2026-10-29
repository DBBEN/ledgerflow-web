import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runScheduledJobs } from "@/features/jobs/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The daily scheduled job (ADR-0014). Vercel Cron calls it with `Authorization: Bearer
// $CRON_SECRET` (vercel.json); any other scheduler can do the same. Without CRON_SECRET set,
// the route is closed.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  try {
    const result = await runScheduledJobs(createAdminClient());
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron]", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
