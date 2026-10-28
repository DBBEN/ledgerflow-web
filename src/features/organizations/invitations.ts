"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/errors";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function acceptInvitation(token: string): Promise<ActionResult> {
  await requireUser(`/invite/${token}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) return fail(error);
  revalidatePath("/", "layout");
  redirect(`/o/${data.slug}/dashboard`);
}
