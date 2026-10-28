import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMemberships } from "@/lib/org-context";

// Sends a signed-in user to their last organization, any organization, or onboarding.
export default async function Home() {
  const user = await requireUser();
  const memberships = await getMemberships();
  if (memberships.length === 0) redirect("/onboarding");
  const target = memberships.find((m) => m.id === user.lastOrganizationId) ?? memberships[0];
  redirect(`/o/${target.slug}/dashboard`);
}
