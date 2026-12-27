import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Source-level checks for the Commerce rebuild. The pages render through hooks and the router, so these read the files for the rules that
 * must hold on every page: no literal Peaks figure, no hardcoded currency symbol, the retired words, and the redirect stubs.
 */
const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const PAGES = ["commerce-home", "products-page", "stock-page", "pricing-page", "offers-page", "offers-ideas", "offers-running", "offers-campaign-ideas", "reviews-page", "assistant-page", "assistant-preview", "win-back", "broadcasts"].map((n) => `components/commerce/${n}.tsx`);

describe("Commerce pages follow the Console rules", () => {
  it.each(PAGES)("%s has no literal Peaks price, currency symbol or retired word", (file) => {
    const src = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(src, "a literal 'N Peaks' price").not.toMatch(/\b\d+\s*Peaks\b/);
    expect(src, "a hardcoded rupee sign").not.toContain("\u20B9");
    expect(src).not.toMatch(/AI credits|Guardrails|Kill switch|Ship it|\bSignals\b/);
  });

  it("every page body sits behind the Commerce feature gate and says when a read failed", () => {
    for (const f of ["products-page", "stock-page", "pricing-page", "reviews-page", "assistant-page", "win-back", "broadcasts", "commerce-home"]) {
      expect(read(`components/commerce/${f}.tsx`), f).toContain("<CommerceGate");
    }
    for (const f of ["products-page", "stock-page", "pricing-page", "reviews-page", "win-back", "broadcasts"]) {
      expect(read(`components/commerce/${f}.tsx`), f).toContain("<ErrorState");
    }
  });

  it("the customer sends and live price changes ask first", () => {
    expect(read("components/commerce/broadcasts.tsx")).toMatch(/<ConfirmAction[\s\S]*billed by Meta/);
    expect(read("components/commerce/pricing-page.tsx")).toContain('title="Start this price test?"');
    expect(read("components/commerce/win-back.tsx")).toContain('title="Turn off cart reminders?"');
  });
});

describe("the reviews page keeps replies honest", () => {
  const src = read("components/commerce/reviews-page.tsx");
  it("offers a free saved reply beside the priced draft, and flags a promise with Edit and I allow this", () => {
    expect(src).toContain("Use a saved reply · free");
    expect(src).toContain("useCommercePrice(\"reviewReply\")");
    expect(src).toContain("I allow this");
    expect(src).toContain('data-testid="promise-flag"');
  });
  it("sends the merchant's confirmation, and the edited words, with Publish", () => {
    expect(src).toMatch(/publish\.mutateAsync\(\{ reviewId: review\.id[\s\S]*confirmPromises: allowed/);
    expect(src).toMatch(/done\.mutate\(\{ reviewId: review\.id, reply, confirmPromises: allowed/);
    expect(src).toContain("promisesOfRefusal(done.error)");
  });
  it("names where the reviews were read from", () => {
    expect(src).toContain("review-source-banner");
  });
});

describe("old Commerce routes redirect", () => {
  const cases: Array<[string, string]> = [
    ["catalog", "/dashboard/commerce/products"],
    ["inventory", "/dashboard/commerce/stock"],
    ["win-back", "/dashboard/commerce/carts"],
    ["broadcasts", "/dashboard/commerce/promos"],
    ["channels", "/dashboard/commerce/assistant"],
    ["autopilot", "/dashboard/settings/autonomy"],
    ["knowledge", "/dashboard/commerce/assistant?tab=knowledge"],
  ];
  it.each(cases)("%s -> %s", (route, target) => {
    const src = read(`app/(site)/dashboard/commerce/${route}/page.tsx`);
    expect(src).toContain(`redirectTarget("${target}"`);
    expect(src).not.toContain("PageShell");
  });
});
