"use client";

import { useRef, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { saveJournal } from "../actions";
import { emptyLine, journalDraftSchema, journalSchema, type JournalInput } from "../schemas";
import type { PostingAccount } from "../queries";
import { LinesEditor } from "./lines-editor";

export function JournalForm({
  orgSlug,
  documentId,
  isPosted = false,
  defaultValues,
  accounts,
  currency,
  canPost,
}: {
  orgSlug: string;
  documentId?: string;
  isPosted?: boolean;
  defaultValues?: JournalInput;
  accounts: PostingAccount[];
  currency: string;
  canPost: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"draft" | "post">(isPosted ? "post" : "draft");
  const modeRef = useRef(mode);

  const form = useForm<JournalInput>({
    // Posting validates balance; saving a draft only validates line shape.
    resolver: (values, context, options) =>
      zodResolver(modeRef.current === "post" ? journalSchema : journalDraftSchema)(values, context, options),
    defaultValues: defaultValues ?? {
      documentDate: new Date().toISOString().slice(0, 10),
      reference: "",
      notes: "",
      lines: [emptyLine(), emptyLine()],
    },
  });
  const { errors } = form.formState;
  const manualAccounts = accounts.filter((a) => a.allowManualPosting);

  const submit = (post: boolean) => {
    const next = post || isPosted ? "post" : "draft";
    modeRef.current = next;
    setMode(next);
    void form.handleSubmit((values) =>
      startTransition(async () => {
        setError(null);
        const result = await saveJournal(orgSlug, documentId ?? null, values, post && !isPosted);
        if (result && !result.ok) setError(result.error);
      }),
    )();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(isPosted);
      }}
      noValidate
      className="space-y-6"
    >
      <FormError message={error} />
      <FieldGroup className="grid gap-4 sm:grid-cols-3">
        <Field data-invalid={!!errors.documentDate}>
          <FieldLabel htmlFor="documentDate">Date</FieldLabel>
          <Input id="documentDate" type="date" {...form.register("documentDate")} />
          <FieldError errors={[errors.documentDate]} />
        </Field>
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor="reference">Reference</FieldLabel>
          <Input id="reference" placeholder="e.g. Accrual for March rent" {...form.register("reference")} />
        </Field>
      </FieldGroup>

      <LinesEditor control={form.control} register={form.register} errors={errors} accounts={manualAccounts} currency={currency} />

      <Field>
        <FieldLabel htmlFor="notes">Notes</FieldLabel>
        <Textarea id="notes" rows={2} {...form.register("notes")} />
      </Field>

      {isPosted ? (
        <p className="text-sm text-muted-foreground">
          This journal is posted. Saving reverses the original entry and posts the corrected one; both stay in the ledger.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {isPosted ? (
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save and re-post"}
          </Button>
        ) : (
          <>
            {canPost ? (
              <Button type="button" disabled={pending} onClick={() => submit(true)}>
                {pending && mode === "post" ? "Posting…" : "Save and post"}
              </Button>
            ) : null}
            <Button type="button" variant="outline" disabled={pending} onClick={() => submit(false)}>
              {pending && mode === "draft" ? "Saving…" : "Save as draft"}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
