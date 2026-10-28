import { z } from "zod";
import { isMoneyString, toDecimal } from "@/lib/money";
import { Constants } from "@/lib/db.types";

export const REGISTRATION_TYPES = Constants.public.Enums.registration_type;
export type RegistrationType = (typeof REGISTRATION_TYPES)[number];

export const REGISTRATION_LABELS: Record<RegistrationType, string> = {
  vat_registered: "VAT-registered",
  non_vat: "Non-VAT",
  exempt: "VAT-exempt",
};

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Use at least 3 characters")
  .max(48, "Use at most 48 characters")
  .regex(/^[a-z0-9](-?[a-z0-9])*$/, "Use lowercase letters, numbers and single dashes");

export const tinSchema = z
  .string()
  .trim()
  .regex(/^(\d{3}-?\d{3}-?\d{3})?$/, "Enter the 9-digit TIN, e.g. 123-456-789");

export const branchCodeSchema = z.string().trim().regex(/^\d{3,5}$/, "3 to 5 digits, e.g. 000");

// A percentage typed by a person ("12" or "12.5") stored as a fraction string ("0.12").
export const percentSchema = z
  .string()
  .trim()
  .refine((v) => isMoneyString(v, 4) && toDecimal(v).gt(0) && toDecimal(v).lt(100), "Enter a percentage between 0 and 100");

export function percentToFraction(percent: string) {
  return toDecimal(percent).div(100).toDecimalPlaces(6).toString();
}

export function fractionToPercent(fraction: string | number | null | undefined) {
  if (fraction === null || fraction === undefined) return "";
  return toDecimal(fraction).times(100).toDecimalPlaces(4).toString();
}

export const addressSchema = z.object({
  line1: z.string().trim().max(200).default(""),
  city: z.string().trim().max(100).default(""),
  province: z.string().trim().max(100).default(""),
  postalCode: z.string().trim().max(10).default(""),
});
export type Address = z.infer<typeof addressSchema>;

export function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export const onboardingSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your business name").max(120),
    slug: slugSchema,
    registeredName: z.string().trim().min(1, "Enter the registered name").max(200),
    tin: tinSchema,
    branchCode: branchCodeSchema,
    businessStyle: z.string().trim().max(200),
    address: addressSchema,
    registrationType: z.enum(REGISTRATION_TYPES),
    vatRate: z.string().trim(),
    percentageTaxEnabled: z.boolean(),
    percentageTaxRate: z.string().trim(),
    withholdingEnabled: z.boolean(),
    pricesIncludeTax: z.boolean(),
    fiscalYearStartMonth: z.coerce.number().int().min(1).max(12),
    booksStartDate: z.iso.date("Choose a date"),
  })
  .superRefine((v, ctx) => {
    if (v.registrationType === "vat_registered" && !percentSchema.safeParse(v.vatRate).success) {
      ctx.addIssue({ code: "custom", path: ["vatRate"], message: "Enter the VAT rate, e.g. 12" });
    }
    if (v.registrationType !== "vat_registered" && v.percentageTaxEnabled && !percentSchema.safeParse(v.percentageTaxRate).success) {
      ctx.addIssue({ code: "custom", path: ["percentageTaxRate"], message: "Enter the percentage tax rate, e.g. 3" });
    }
  });

export type OnboardingInput = z.input<typeof onboardingSchema>;
export type OnboardingValues = z.output<typeof onboardingSchema>;

export function addressToJson(address: Address) {
  return {
    line1: address.line1,
    city: address.city,
    province: address.province,
    postal_code: address.postalCode,
  };
}

export function addressFromJson(value: unknown): Address {
  const v = (value ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  return { line1: s("line1"), city: s("city"), province: s("province"), postalCode: s("postal_code") };
}

export function formatAddress(value: unknown) {
  const a = addressFromJson(value);
  return [a.line1, a.city, a.province, a.postalCode].filter(Boolean).join(", ");
}
