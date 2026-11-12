import "server-only";
import { can, type OrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { orgToday } from "@/features/reports/params";

export type Notification = { key: string; label: string; count: number; href: string; tone: "warning" | "info" };

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// What needs someone's attention, worked out on each page load from the data (nothing is
// stored): only what the member's role can act on.
export async function getNotifications(context: OrgContext): Promise<Notification[]> {
  const supabase = await createClient();
  const orgId = context.organization.id;
  const today = orgToday(context.organization.timezone);
  const base = `/o/${context.organization.slug}`;
  const count = async (query: PromiseLike<{ count: number | null }>) => (await query).count ?? 0;
  const docs = () => supabase.from("documents").select("id", { count: "exact", head: true }).eq("organization_id", orgId);

  const checks: Promise<Notification | null>[] = [
    count(docs().eq("document_type", "invoice").in("status", ["open", "partially_paid"]).lt("due_date", today)).then((n) =>
      n ? { key: "overdue-invoices", label: `${n} overdue invoice${n === 1 ? "" : "s"}`, count: n, href: `${base}/sales/invoices?status=overdue`, tone: "warning" } : null,
    ),
    count(docs().eq("document_type", "bill").in("status", ["open", "partially_paid"]).lte("due_date", addDays(today, 7))).then((n) =>
      n ? { key: "bills-due", label: `${n} bill${n === 1 ? "" : "s"} due within 7 days or overdue`, count: n, href: `${base}/purchases/bills?status=unpaid`, tone: "warning" } : null,
    ),
    count(docs().eq("status", "draft").eq("submitted_by", context.userId).not("approval_note", "is", null)).then((n) =>
      n ? { key: "rejected", label: `${n} of your documents ${n === 1 ? "was" : "were"} rejected`, count: n, href: `${base}/sales/invoices?status=draft`, tone: "warning" } : null,
    ),
  ];
  if (can(context, "approvals.documents.approve")) {
    checks.push(
      count(docs().eq("status", "pending_approval").neq("submitted_by", context.userId)).then((n) =>
        n ? { key: "approvals", label: `${n} document${n === 1 ? "" : "s"} waiting for your approval`, count: n, href: `${base}/approvals`, tone: "info" } : null,
      ),
    );
  }
  if (can(context, "sales.documents.post")) {
    checks.push(
      count(supabase.from("payment_reports").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "pending")).then((n) =>
        n ? { key: "reported-payments", label: `${n} payment${n === 1 ? "" : "s"} reported by customers to check`, count: n, href: `${base}/sales/payments`, tone: "info" } : null,
      ),
    );
  }
  if (can(context, "sales.documents.create") || can(context, "purchases.documents.create")) {
    checks.push(
      count(
        supabase.from("recurring_schedules").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "paused").not("last_error", "is", null),
      ).then((n) =>
        n ? { key: "schedules", label: `${n} recurring schedule${n === 1 ? "" : "s"} paused by an error`, count: n, href: `${base}/sales/recurring`, tone: "warning" } : null,
      ),
    );
  }
  return (await Promise.all(checks)).filter((n): n is Notification => n !== null);
}
