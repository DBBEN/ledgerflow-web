import { BookOpenCheckIcon } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted/40 p-4">
      <div className="mb-6 flex items-center gap-2 text-lg font-semibold">
        <BookOpenCheckIcon className="size-5 text-primary" />
        LedgerFlow
      </div>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
