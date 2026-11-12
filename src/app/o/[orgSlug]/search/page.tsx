import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { DOCUMENT_TYPE_LABELS, documentHref } from "@/features/documents/paths";

export const metadata: Metadata = { title: "Search" };

const GROUPS = [
  { kinds: ["customer", "vendor"], label: "Contacts" },
  { kinds: ["document"], label: "Documents" },
  { kinds: ["item"], label: "Items" },
  { kinds: ["account"], label: "Accounts" },
];

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const [{ orgSlug }, { q = "" }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const query = q.trim().slice(0, 100);
  const supabase = await createClient();
  const { data } =
    query.length >= 2
      ? await supabase.rpc("global_search", { p_organization_id: context.organization.id, p_query: query })
      : { data: [] };
  const results = data ?? [];

  const href = (r: (typeof results)[number]) => {
    switch (r.kind) {
      case "customer":
        return `/o/${orgSlug}/sales/customers/${r.id}`;
      case "vendor":
        return `/o/${orgSlug}/purchases/vendors/${r.id}`;
      case "document":
        return r.document_type ? documentHref(orgSlug, r.document_type, r.id) : `/o/${orgSlug}/dashboard`;
      case "item":
        return `/o/${orgSlug}/inventory/items/${r.id}`;
      default:
        return `/o/${orgSlug}/reports/account-transactions?preset=year_to_date&account=${r.id}`;
    }
  };

  return (
    <>
      <PageHeader title="Search" description={query ? `Results for “${query}”` : "Type at least two characters in the search box."} />
      {query.length >= 2 && results.length === 0 ? (
        <EmptyState title="No matches" description="Try a document number, a name, a TIN or an account code." />
      ) : null}
      <div className="grid gap-6">
        {GROUPS.map((g) => {
          const rows = results.filter((r) => g.kinds.includes(r.kind));
          if (!rows.length) return null;
          return (
            <section key={g.label}>
              <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{g.label}</h2>
              <ul className="divide-y rounded-lg border">
                {rows.map((r) => (
                  <li key={`${r.kind}-${r.id}`}>
                    <Link href={href(r)} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2.5 hover:bg-muted/40">
                      <span className="font-medium">{r.title}</span>
                      {r.document_type ? <span className="text-xs text-muted-foreground">{DOCUMENT_TYPE_LABELS[r.document_type]}</span> : null}
                      <span className="text-sm text-muted-foreground">{r.subtitle}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
