"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { toDecimal } from "@/lib/money";
import { openBillsFor, type OpenBill } from "../documents/queries";
import { toRpcVendorPayment, vendorPaymentSchema } from "./schemas";

export async function saveVendorPayment(orgSlug: string, paymentId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(vendorPaymentSchema, input);
  if (!parsed.ok) return parsed;
  const rpc = toRpcVendorPayment(parsed.data);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_vendor_payment", {
    p_organization_id: organization.id,
    p_document_id: nullableArg(paymentId),
    p_header: rpc.header,
    p_allocations: rpc.allocations,
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  redirect(`/o/${orgSlug}/purchases/payments/${data.id}`);
}

export type PayableBill = OpenBill & { applied: string; withheld: string; withholdingCodeId: string | null };

// Open bills of a vendor; when editing a payment, its own allocations are added back so they
// can be changed.
export async function getPayableBills(orgSlug: string, contactId: string, paymentId: string | null): Promise<PayableBill[]> {
  const { organization } = await getOrgContext(orgSlug);
  const open = await openBillsFor(organization.id, contactId);
  const rows = new Map<string, PayableBill>(open.map((o) => [o.document_id, { ...o, applied: "", withheld: "", withholdingCodeId: null }]));
  if (!paymentId) return [...rows.values()];

  const supabase = await createClient();
  const { data: payment } = await supabase.from("documents").select("current_entry_id").eq("id", paymentId).single();
  const { data: allocations } = await supabase
    .from("allocations")
    .select(
      "target_document_id, amount::text, withholding_amount::text, withholding_code_id, target:documents!allocations_target_document_id_organization_id_fkey(number, reference, document_date, due_date, total::text, document_type, contact_id, withholding_on_payment, withholding_total::text)",
    )
    .eq("source_document_id", paymentId)
    .eq("journal_entry_id", payment?.current_entry_id ?? "")
    .is("reversed_at", null);

  for (const a of allocations ?? []) {
    const row = rows.get(a.target_document_id);
    if (row) {
      rows.set(a.target_document_id, {
        ...row,
        balance: toDecimal(row.balance).plus(toDecimal(a.amount)).toFixed(4),
        applied: a.amount,
        withheld: a.withholding_amount,
        withholdingCodeId: a.withholding_code_id,
      });
    } else if (a.target) {
      rows.set(a.target_document_id, {
        document_id: a.target_document_id,
        document_type: a.target.document_type,
        number: a.target.number ?? "",
        reference: a.target.reference ?? "",
        document_date: a.target.document_date,
        due_date: a.target.due_date ?? a.target.document_date,
        total: a.target.total,
        balance: a.amount,
        contact_id: a.target.contact_id ?? contactId,
        withholding_on_payment: a.target.withholding_on_payment,
        expected_withholding: a.target.withholding_on_payment ? a.target.withholding_total : "0",
        applied: a.amount,
        withheld: a.withholding_amount,
        withholdingCodeId: a.withholding_code_id,
      });
    }
  }
  return [...rows.values()].sort((x, y) => (x.document_date < y.document_date ? -1 : 1));
}
