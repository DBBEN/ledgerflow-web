import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AcceptInvitationButton } from "@/features/organizations/components/accept-invitation";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await getCurrentUser();
  const next = `/invite/${token}`;

  if (!user) {
    return (
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={1}>You&apos;ve been invited to LedgerFlow</CardTitle>
          <CardDescription>Sign in or create an account with the email address the invitation was sent to.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button asChild>
            <Link href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invitation", { p_token: token });
  const invitation = data?.[0];

  if (!invitation) {
    return (
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={1}>Invitation not found</CardTitle>
          <CardDescription>This invitation is invalid, was revoked, or has expired. Ask for a new one.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" asChild>
            <Link href="/">Go to LedgerFlow</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const emailMatches = invitation.email === user.email.toLowerCase();
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={1}>Join {invitation.organization_name}</CardTitle>
        <CardDescription>
          You&apos;re invited as <strong>{invitation.role_name}</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {emailMatches ? (
          <AcceptInvitationButton token={token} />
        ) : (
          <p className="text-sm text-muted-foreground">
            This invitation was sent to {invitation.email}, but you&apos;re signed in as {user.email}. Sign in with the
            invited address to accept it.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
