import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenCheckIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { getMemberships } from "@/lib/org-context";
import { OnboardingForm } from "@/features/organizations/components/onboarding-form";

export const metadata: Metadata = { title: "Set up your business" };

export default async function OnboardingPage() {
  await requireUser("/onboarding");
  const memberships = await getMemberships();

  return (
    <main className="min-h-svh bg-muted/40 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2 text-lg font-semibold">
            <BookOpenCheckIcon className="size-5 text-primary" />
            LedgerFlow
          </div>
          {memberships.length > 0 ? (
            <Link href="/" className="text-sm text-muted-foreground hover:underline">
              Back to my organizations
            </Link>
          ) : null}
        </div>
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={1}>Set up your business</CardTitle>
            <CardDescription>
              We&apos;ll create your chart of accounts and tax settings from these answers.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OnboardingForm />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
