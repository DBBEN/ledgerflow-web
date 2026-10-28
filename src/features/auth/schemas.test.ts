import { describe, expect, it } from "vitest";
import { safeNextPath, signUpSchema, updatePasswordSchema } from "./schemas";

describe("auth schemas", () => {
  it("normalizes email", () => {
    const parsed = signUpSchema.parse({ fullName: "Ana", email: "  Ana@Example.COM ", password: "longenough" });
    expect(parsed.email).toBe("ana@example.com");
  });

  it("requires matching passwords", () => {
    expect(updatePasswordSchema.safeParse({ password: "longenough", confirm: "different" }).success).toBe(false);
  });

  it("only allows relative redirect targets", () => {
    expect(safeNextPath("/o/acme/dashboard")).toBe("/o/acme/dashboard");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath(null, "/onboarding")).toBe("/onboarding");
  });
});
