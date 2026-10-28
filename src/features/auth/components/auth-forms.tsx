"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FormError } from "@/components/shared/form-error";
import {
  magicLinkSchema,
  signInSchema,
  signUpSchema,
  updatePasswordSchema,
  forgotPasswordSchema,
  type MagicLinkInput,
  type SignInInput,
  type SignUpInput,
  type UpdatePasswordInput,
} from "../schemas";
import { requestPasswordReset, sendMagicLink, signInWithPassword, signUp, updatePassword } from "../actions";

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border bg-muted/50 p-3 text-sm">{children}</p>;
}

export function SignInForm({ next }: { next?: string }) {
  return (
    <Tabs defaultValue="password">
      <TabsList className="w-full">
        <TabsTrigger value="password">Password</TabsTrigger>
        <TabsTrigger value="magic-link">Email link</TabsTrigger>
      </TabsList>
      <TabsContent value="password" className="pt-4">
        <PasswordSignIn next={next} />
      </TabsContent>
      <TabsContent value="magic-link" className="pt-4">
        <MagicLinkSignIn next={next} />
      </TabsContent>
    </Tabs>
  );
}

function PasswordSignIn({ next }: { next?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<SignInInput>({ resolver: zodResolver(signInSchema), defaultValues: { email: "", password: "" } });

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await signInWithPassword(values, next);
      if (result && !result.ok) setError(result.error);
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <FormError message={error} />
        <Field data-invalid={!!form.formState.errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
          <FieldError errors={[form.formState.errors.email]} />
        </Field>
        <Field data-invalid={!!form.formState.errors.password}>
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Link href="/forgot-password" className="text-xs text-muted-foreground hover:underline">
              Forgot password?
            </Link>
          </div>
          <Input id="password" type="password" autoComplete="current-password" {...form.register("password")} />
          <FieldError errors={[form.formState.errors.password]} />
        </Field>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </FieldGroup>
    </form>
  );
}

function MagicLinkSignIn({ next }: { next?: string }) {
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();
  const form = useForm<MagicLinkInput>({ resolver: zodResolver(magicLinkSchema), defaultValues: { email: "" } });

  if (sent) return <Notice>If an account exists for that email, a sign-in link is on its way. Check your inbox.</Notice>;

  return (
    <form
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          const result = await sendMagicLink(values, next);
          if (result.ok) setSent(true);
        }),
      )}
      noValidate
    >
      <FieldGroup>
        <Field data-invalid={!!form.formState.errors.email}>
          <FieldLabel htmlFor="magic-email">Email</FieldLabel>
          <Input id="magic-email" type="email" autoComplete="email" {...form.register("email")} />
          <FieldError errors={[form.formState.errors.email]} />
        </Field>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Sending…" : "Email me a sign-in link"}
        </Button>
      </FieldGroup>
    </form>
  );
}

export function SignUpForm({ next }: { next?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();
  const form = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { fullName: "", email: "", password: "" },
  });

  if (confirm) return <Notice>Check your email to confirm your address, then sign in.</Notice>;

  return (
    <form
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          setError(null);
          const result = await signUp(values, next);
          if (!result) return;
          if (!result.ok) setError(result.error);
          else if (result.data.needsConfirmation) setConfirm(true);
        }),
      )}
      noValidate
    >
      <FieldGroup>
        <FormError message={error} />
        <Field data-invalid={!!form.formState.errors.fullName}>
          <FieldLabel htmlFor="fullName">Your name</FieldLabel>
          <Input id="fullName" autoComplete="name" {...form.register("fullName")} />
          <FieldError errors={[form.formState.errors.fullName]} />
        </Field>
        <Field data-invalid={!!form.formState.errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
          <FieldError errors={[form.formState.errors.email]} />
        </Field>
        <Field data-invalid={!!form.formState.errors.password}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} />
          <FieldError errors={[form.formState.errors.password]} />
        </Field>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Creating account…" : "Create account"}
        </Button>
      </FieldGroup>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();
  const form = useForm<MagicLinkInput>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: "" } });

  if (sent) return <Notice>If an account exists for that email, a reset link is on its way.</Notice>;

  return (
    <form
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          const result = await requestPasswordReset(values);
          if (result.ok) setSent(true);
        }),
      )}
      noValidate
    >
      <FieldGroup>
        <Field data-invalid={!!form.formState.errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
          <FieldError errors={[form.formState.errors.email]} />
        </Field>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Sending…" : "Send reset link"}
        </Button>
      </FieldGroup>
    </form>
  );
}

export function UpdatePasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<UpdatePasswordInput>({
    resolver: zodResolver(updatePasswordSchema),
    defaultValues: { password: "", confirm: "" },
  });

  return (
    <form
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          const result = await updatePassword(values);
          if (result && !result.ok) setError(result.error);
        }),
      )}
      noValidate
    >
      <FieldGroup>
        <FormError message={error} />
        <Field data-invalid={!!form.formState.errors.password}>
          <FieldLabel htmlFor="password">New password</FieldLabel>
          <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} />
          <FieldError errors={[form.formState.errors.password]} />
        </Field>
        <Field data-invalid={!!form.formState.errors.confirm}>
          <FieldLabel htmlFor="confirm">Confirm password</FieldLabel>
          <Input id="confirm" type="password" autoComplete="new-password" {...form.register("confirm")} />
          <FieldError errors={[form.formState.errors.confirm]} />
        </Field>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Saving…" : "Save password"}
        </Button>
      </FieldGroup>
    </form>
  );
}
