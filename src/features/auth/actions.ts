"use server";

import { redirect } from "next/navigation";
import { parseInput } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/supabase/env";
import {
  forgotPasswordSchema,
  magicLinkSchema,
  safeNextPath,
  signInSchema,
  signUpSchema,
  updatePasswordSchema,
} from "./schemas";

function callbackUrl(next: string) {
  return `${siteUrl()}/auth/callback?next=${encodeURIComponent(safeNextPath(next))}`;
}

export async function signInWithPassword(input: unknown, next?: string): Promise<ActionResult> {
  const parsed = parseInput(signInSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { ok: false, error: "Incorrect email or password." };
  redirect(safeNextPath(next));
}

// Same response whether or not the email has an account, so the form can't be used to
// discover who is registered.
export async function sendMagicLink(input: unknown, next?: string): Promise<ActionResult> {
  const parsed = parseInput(magicLinkSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { shouldCreateUser: false, emailRedirectTo: callbackUrl(next ?? "/") },
  });
  return { ok: true, data: undefined };
}

export async function signUp(input: unknown, next?: string): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  const parsed = parseInput(signUpSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName }, emailRedirectTo: callbackUrl(next ?? "/onboarding") },
  });
  if (error) return { ok: false, error: error.message };
  if (data.session) redirect(safeNextPath(next, "/onboarding"));
  return { ok: true, data: { needsConfirmation: true } };
}

export async function requestPasswordReset(input: unknown): Promise<ActionResult> {
  const parsed = parseInput(forgotPasswordSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: callbackUrl("/auth/update-password") });
  return { ok: true, data: undefined };
}

export async function updatePassword(input: unknown): Promise<ActionResult> {
  const parsed = parseInput(updatePasswordSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: error.message };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
