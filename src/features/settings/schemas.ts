import { z } from "zod";
import {
  REGISTRATION_TYPES,
  addressSchema,
  branchCodeSchema,
  percentSchema,
  tinSchema,
} from "@/features/organizations/schemas";

export const organizationProfileSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12),
  timezone: z.string().trim().min(1),
});
export type OrganizationProfileInput = z.input<typeof organizationProfileSchema>;

export const taxDetailsSchema = z.object({
  registeredName: z.string().trim().min(1, "Enter the registered name").max(200),
  tin: tinSchema,
  branchCode: branchCodeSchema,
  businessStyle: z.string().trim().max(200),
  address: addressSchema,
  casPermitNo: z.string().trim().max(100),
});
export type TaxDetailsInput = z.input<typeof taxDetailsSchema>;

export const registrationChangeSchema = z
  .object({
    effectiveFrom: z.iso.date("Choose a date"),
    registrationType: z.enum(REGISTRATION_TYPES),
    vatRate: z.string().trim(),
    percentageTaxEnabled: z.boolean(),
    percentageTaxRate: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    if (v.registrationType === "vat_registered" && !percentSchema.safeParse(v.vatRate).success) {
      ctx.addIssue({ code: "custom", path: ["vatRate"], message: "Enter the VAT rate, e.g. 12" });
    }
    if (v.registrationType !== "vat_registered" && v.percentageTaxEnabled && !percentSchema.safeParse(v.percentageTaxRate).success) {
      ctx.addIssue({ code: "custom", path: ["percentageTaxRate"], message: "Enter the percentage tax rate, e.g. 3" });
    }
  });
export type RegistrationChangeInput = z.input<typeof registrationChangeSchema>;

export const taxPreferencesSchema = z.object({
  withholdingEnabled: z.boolean(),
  pricesIncludeTax: z.boolean(),
});

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  roleId: z.uuid("Choose a role"),
});
export type InviteInput = z.input<typeof inviteSchema>;

export const sequenceSchema = z.object({
  prefix: z.string().trim().max(20, "Use at most 20 characters"),
  padding: z.coerce.number().int().min(1).max(12),
  nextValue: z.coerce.number().int().min(1, "Must be 1 or more"),
});
export type SequenceInput = z.input<typeof sequenceSchema>;

export const lockDateSchema = z.object({ lockDate: z.union([z.iso.date(), z.literal("")]) });

