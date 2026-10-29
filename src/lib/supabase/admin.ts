import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db.types";

// The only module that reads the service role key (ARCHITECTURE §9.3). Used by the scheduled
// job route alone, to call the RPCs granted to service_role (run_due_recurring_schedules, the
// email outbox). Never import it from components or Server Actions that act for a user.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for scheduled jobs.");
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type AdminClient = ReturnType<typeof createAdminClient>;
