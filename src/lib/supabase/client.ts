import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/db.types";

// Browser client for Client Components (auth flows, client-side queries).
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
