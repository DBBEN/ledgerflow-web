"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/shared/form-error";
import { formatMoney, toDecimal } from "@/lib/money";
import { saveOpeningBalances } from "../actions";
import { emptyLine, openingBalancesSchema, type OpeningBalancesInput } from "../schemas";
import type { PostingAccount } from "../queries";
import { LinesEditor } from "./lines-editor";

export function OpeningBalancesForm({
  orgSlug,
  documentId,
  isPosted,
  defaultLines,
  accounts,
  currency,
}: {
  orgSlug: string;
  documentId: string | null;
  isPosted: boolean;
  defaultLines: OpeningBalancesInput["lines"];
  accounts: PostingAccount[];
  currency: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<OpeningBalancesInput>({
    resolver: zodResolver(openingBalancesSchema),
    defaultValues: { lines: defaultLines.length ? defaultLines : [emptyLine(), emptyLine()] },
  });
  const eligible = accounts.filter((a) => a.subtype !== "accounts_receivable" && a.subtype !== "accounts_payable");

  const submit = (post: boolean) =>
    form.handleSubmit((values) =>
      startTransition(async () => {
        setError(null);
        const result = await saveOpeningBalances(orgSlug, documentId, values, post);
        if (!result.ok) return setError(result.error);
        toast.success(post || isPosted ? "Opening balances posted" : "Draft saved");
      }),
    )();

  return (
    <div className="space-y-4">
      <FormError message={error} />
      <LinesEditor
        control={form.control}
        register={form.register}
        errors={form.formState.errors}
        accounts={eligible}
        currency={currency}
        balanceLabel={(difference) => {
          const d = toDecimal(difference);
          if (d.isZero()) return "Balanced";
          return `${formatMoney(d.abs(), currency)} will be ${d.isPositive() ? "credited" : "debited"} to Opening Balance Equity`;
        }}
      />
      <div className="flex flex-wrap gap-2">
        {isPosted ? (
          <Button disabled={pending} onClick={() => submit(false)}>
            {pending ? "Saving…" : "Save and re-post"}
          </Button>
        ) : (
          <>
            <Button disabled={pending} onClick={() => submit(true)}>
              {pending ? "Posting…" : "Save and post"}
            </Button>
            <Button variant="outline" disabled={pending} onClick={() => submit(false)}>
              Save as draft
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
