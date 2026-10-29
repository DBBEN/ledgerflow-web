import type { Metadata } from "next";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false } };

// The customer portal: no app shell, no sign-in (the link is the key).
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-svh bg-muted/40 px-4 py-8">
      <div className="mx-auto w-full max-w-3xl">{children}</div>
      <p className="mt-8 text-center text-xs text-muted-foreground">Powered by LedgerFlow</p>
    </main>
  );
}
