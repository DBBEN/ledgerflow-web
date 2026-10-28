"use client";

import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { changeMemberRole, inviteMember } from "../actions";
import { inviteSchema, type InviteInput } from "../schemas";

type Role = { id: string; name: string };

export function InviteForm({ orgSlug, roles }: { orgSlug: string; roles: Role[] }) {
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", roleId: roles.find((r) => r.name === "Staff")?.id ?? roles[0]?.id ?? "" },
  });

  return (
    <div className="space-y-4">
      <form
        noValidate
        className="flex flex-col gap-3 sm:flex-row sm:items-start"
        onSubmit={form.handleSubmit((values) =>
          startTransition(async () => {
            setError(null);
            const result = await inviteMember(orgSlug, values);
            if (!result.ok) return setError(result.error);
            setLink(result.data.link);
            form.reset({ email: "", roleId: values.roleId });
          }),
        )}
      >
        <Field data-invalid={!!form.formState.errors.email} className="flex-1">
          <FieldLabel htmlFor="invite-email" className="sr-only">
            Email
          </FieldLabel>
          <Input id="invite-email" type="email" placeholder="name@company.com" {...form.register("email")} />
          <FieldError errors={[form.formState.errors.email]} />
        </Field>
        <Controller
          control={form.control}
          name="roleId"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger className="sm:w-40" aria-label="Role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        <Button type="submit" disabled={pending}>
          {pending ? "Inviting…" : "Invite"}
        </Button>
      </form>
      <FormError message={error} />
      {link ? (
        <Field>
          <FieldLabel htmlFor="invite-link">Invitation link</FieldLabel>
          <div className="flex gap-2">
            <Input id="invite-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Copy invitation link"
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                toast.success("Link copied");
              }}
            >
              <CopyIcon />
            </Button>
          </div>
          <FieldDescription>We also emailed it (when email is set up). It works once and expires in 7 days.</FieldDescription>
        </Field>
      ) : null}
    </div>
  );
}

export function MemberRoleSelect({ orgSlug, memberId, roleId, roles }: { orgSlug: string; memberId: string; roleId: string; roles: Role[] }) {
  const [value, setValue] = useState(roleId);
  const [pending, startTransition] = useTransition();
  return (
    <Select
      value={value}
      disabled={pending}
      onValueChange={(next) =>
        startTransition(async () => {
          const previous = value;
          setValue(next);
          const result = await changeMemberRole(orgSlug, memberId, next);
          if (result.ok) toast.success("Role updated");
          else {
            setValue(previous);
            toast.error(result.error);
          }
        })
      }
    >
      <SelectTrigger className="w-36" aria-label="Role">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {roles.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
