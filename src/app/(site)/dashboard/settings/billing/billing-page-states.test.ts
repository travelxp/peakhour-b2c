import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (f: string) => readFileSync(resolve(process.cwd(), f), "utf8");

describe("the billing and settings pages keep loading, empty and error apart", () => {
  const billing = read("src/app/(site)/dashboard/settings/billing/page.tsx");
  it("a pending or not-yet-fetched subscription read is loading; only a failed read is an error, and only for that card", () => {
    // ★A READ IN FLIGHT (`isLoading`) is loading: a disabled query is "pending" for ever and would spin for ever
    expect(billing).toMatch(/cardQ\.isLoading/);
    expect(billing).not.toMatch(/cardQ\.isPending/);
    expect(billing).not.toMatch(/if \(cardQ\.isError \|\| !cardQ\.data\)/);
    // a failed refresh never hides a card it already has
    expect(billing).toMatch(/const card = cardQ\.data \?\? null;/);
    // the error sits in the subscription's own slot, inside the page that still draws the invoice details
    expect(billing).toMatch(/\) : cardQ\.isError \? \(\s*<ErrorState what="your subscription"/);
  });
  it("a Shopify-billed subscription has no Cancel subscription button here; the confirm names the exact line", () => {
    expect(billing).toMatch(/canCancelHere = !!card\?\.cancelProductKey && card\.billedBy !== "shopify"/);
    expect(billing).toMatch(/\{canCancelHere \? \(/);
    expect(billing).toMatch(/title=\{`Cancel \$\{cancelTargetName/);
  });
  it("the settings page draws the form when only the country rules failed, with a notice", () => {
    const page = read("src/app/(site)/dashboard/settings/page.tsx");
    expect(page).toMatch(/rulesFailed/);
    expect(page).toMatch(/rules=\{rulesQ\.data \?\? \(rulesFailed \? FALLBACK_COUNTRY_RULES : \[\]\)\}/);
    expect(page).not.toMatch(/failed \|\| !orgQ\.data \|\| !rulesQ\.data/);
  });
  it("an add-on's Cancel hides per add-on by who bills it", () => {
    const card = read("src/app/(site)/dashboard/settings/billing/_components/subscription-card.tsx");
    expect(card).toMatch(/a\.billedBy !== "shopify"/);
  });
});
