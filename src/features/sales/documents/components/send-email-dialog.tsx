"use client";

import { useState, useTransition } from "react";
import { MailIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { sendDocumentEmail } from "../email-actions";

export function SendEmailDialog({
  orgSlug,
  documentId,
  defaultTo,
  defaultSubject,
  defaultMessage,
  triggerLabel = "Send",
  title = "Send by email",
}: {
  orgSlug: string;
  documentId: string;
  defaultTo: string;
  defaultSubject: string;
  defaultMessage: string;
  triggerLabel?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(defaultTo);
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState(defaultMessage);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <MailIcon />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>The PDF is attached.</DialogDescription>
        </DialogHeader>
        <FormError message={error} />
        <Field>
          <FieldLabel htmlFor="email-to">To</FieldLabel>
          <Input id="email-to" value={to} onChange={(e) => setTo(e.target.value)} />
          <FieldDescription>Separate several addresses with commas.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="email-subject">Subject</FieldLabel>
          <Input id="email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="email-message">Message</FieldLabel>
          <Textarea id="email-message" rows={6} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                const result = await sendDocumentEmail(orgSlug, documentId, { to, subject, message });
                if (!result.ok) return setError(result.error);
                toast.success(result.data.provider === "log" ? "Marked as sent (email delivery is not configured)" : "Email sent");
                setOpen(false);
              })
            }
          >
            {pending ? "Sending…" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
