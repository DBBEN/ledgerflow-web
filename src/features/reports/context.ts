import "server-only";
import type { createClient } from "@/lib/supabase/server";

export type Supabase = Awaited<ReturnType<typeof createClient>>;

export type BuildContext = {
  orgSlug: string;
  organizationId: string;
  organizationName: string;
  countryCode: string;
  currency: string;
  fiscalStartMonth: number;
  today: string;
  supabase: Supabase;
};

export function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

// Reads every row of an RPC result past PostgREST's max_rows, a page at a time.
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  limit = 50_000,
) {
  const size = 1000;
  const rows: T[] = [];
  for (let start = 0; rows.length < limit; start += size) {
    const data = unwrap(await page(start, start + size - 1)) ?? [];
    rows.push(...data);
    if (data.length < size) break;
  }
  return rows;
}
