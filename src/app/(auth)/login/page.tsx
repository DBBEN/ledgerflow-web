import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SignInForm } from "@/features/auth/components/auth-forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={1}>Sign in</CardTitle>
        <CardDescription>
          {error === "link" ? "That sign-in link is invalid or has expired. Try again." : "Welcome back."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SignInForm next={next} />
        <p className="text-center text-sm text-muted-foreground">
          New to LedgerFlow?{" "}
          <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="text-foreground underline">
            Create an account
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
