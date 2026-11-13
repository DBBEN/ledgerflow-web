import { Suspense } from "react";
import Link from "next/link";
import { BookOpenCheckIcon, LockIcon, SettingsIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCESS, hasAccess } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { getMemberships, getOrgContext } from "@/lib/org-context";
import { MobileNav } from "@/components/app-shell/mobile-nav";
import { OrgSwitcher } from "@/components/app-shell/org-switcher";
import { SidebarNav } from "@/components/app-shell/sidebar-nav";
import { UserMenu } from "@/components/app-shell/user-menu";
import { NotificationsBell } from "@/components/app-shell/notifications-bell";
import { QuickCreateMenu } from "@/components/app-shell/quick-create-menu";
import { quickCreateFor } from "@/components/app-shell/quick-create";
import { getNotifications } from "@/features/notifications/queries";
import { SearchBox } from "@/features/search/components/search-box";
import { ThemeToggle } from "@/components/shared/theme-toggle";

export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const [context, memberships, user] = await Promise.all([getOrgContext(orgSlug), getMemberships(), getCurrentUser()]);
  // Cashiers see no notifications about the books.
  const notifications = hasAccess(context.permissions, ACCESS.books) ? await getNotifications(context) : [];
  const { organization } = context;
  const switcher = <OrgSwitcher current={organization} organizations={memberships} />;

  return (
    <div className="flex min-h-svh">
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r bg-muted/30 p-4 lg:flex">
        <Link href={`/o/${orgSlug}/dashboard`} className="flex items-center gap-2 px-2 font-semibold">
          <BookOpenCheckIcon className="size-5 text-primary" />
          LedgerFlow
        </Link>
        {switcher}
        <SidebarNav orgSlug={orgSlug} permissions={context.permissions} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
          <MobileNav orgSlug={orgSlug} permissions={context.permissions} switcher={switcher} />
          <div className="hidden max-w-40 min-w-0 truncate text-sm text-muted-foreground sm:block lg:hidden">{organization.name}</div>
          <div className="flex min-w-0 flex-1 justify-end sm:justify-start">
            <Suspense>
              <SearchBox orgSlug={orgSlug} />
            </Suspense>
          </div>
          {organization.lock_date ? (
            <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex" title="Transactions on or before this date are locked">
              <LockIcon className="size-3" />
              Locked through {organization.lock_date}
            </span>
          ) : null}
          <QuickCreateMenu orgSlug={orgSlug} groups={quickCreateFor(context.permissions)} />
          <NotificationsBell notifications={notifications} />
          {hasAccess(context.permissions, ACCESS.settings) ? (
            <Button variant="ghost" size="icon" asChild>
              <Link href={`/o/${orgSlug}/settings`} aria-label="Settings" title="Settings">
                <SettingsIcon />
              </Link>
            </Button>
          ) : null}
          <ThemeToggle />
          <UserMenu name={user?.fullName ?? null} email={user?.email ?? ""} roleName={context.role.name} />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
