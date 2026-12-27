import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { safeReturnTo } from "./safe-return-to";

describe("safeReturnTo", () => {
  it.each(["/dashboard/overview", "/claim/shopify?store=a.myshopify.com&token=abc", "/a/b?x=1#h"])("keeps %s", (v) => {
    expect(safeReturnTo(v)).toBe(v);
  });
  it.each([
    "/\t/evil.example/login",
    "/\n/evil.example",
    "/\r/evil.example",
    "/" + String.fromCharCode(0) + "/evil.example",
    "/" + String.fromCharCode(0x2028) + "/evil.example",
    "//evil.example",
    "/" + String.fromCharCode(92) + "evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "/ /evil.example",
    "/x?u=https://evil.example",
    "evil.example",
    "",
    null,
  ])("refuses %j", (v) => {
    expect(safeReturnTo(v as string | null)).toBeNull();
  });

  it("the sign-in form and the verify page both use it", () => {
    for (const f of ["src/app/(site)/auth/auth-flow.tsx", "src/app/(site)/auth/verify/page.tsx"]) {
      expect(readFileSync(f, "utf8")).toContain("safeReturnTo(");
    }
    expect(readFileSync("src/app/(site)/auth/verify/page.tsx", "utf8")).not.toMatch(/function safeReturnTo/);
  });
});
