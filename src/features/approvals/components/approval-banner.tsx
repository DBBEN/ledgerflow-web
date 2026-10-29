import { createClient } from "@/lib/supabase/server";

const when = (iso: string) => new Date(iso).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });

// Where a document stands in approval: waiting (who sent it, when), rejected (why), or approved.
export async function ApprovalBanner({
  doc,
}: {
  doc: { status: string; submitted_at: string | null; submitted_by: string | null; approved_at: string | null; approved_by: string | null; approval_note: string | null };
}) {
  const ids = [doc.submitted_by, doc.approved_by].filter((x): x is string => Boolean(x));
  if (!ids.length && !doc.approval_note) return null;
  const supabase = await createClient();
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const name = (id: string | null) => {
    const p = (people ?? []).find((x) => x.id === id);
    return p?.full_name ?? p?.email ?? "someone";
  };

  if (doc.status === "pending_approval" && doc.submitted_at) {
    return (
      <p className="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="status">
        Waiting for approval: sent by {name(doc.submitted_by)} on {when(doc.submitted_at)}. Nothing is posted or numbered until it is approved.
      </p>
    );
  }
  if (doc.status === "draft" && doc.approval_note) {
    return (
      <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert">
        Rejected: {doc.approval_note}
      </p>
    );
  }
  if (doc.approved_at) {
    return <p className="mb-4 text-sm text-muted-foreground">Approved by {name(doc.approved_by)} on {when(doc.approved_at)}.</p>;
  }
  return null;
}
