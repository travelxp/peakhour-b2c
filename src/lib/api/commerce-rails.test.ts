import { describe, expect, it } from "vitest";
import { howPicked, pageWords, railFailure, themeBlockMissing, whereWords, type RailRow } from "./commerce-rails";

const base = { context: "global" as const, zoneId: "z", status: { kind: "live" as const, label: "Live", tone: "success" as const, published: true } };

describe("commerce rails words", () => {
  it("how picked names the strategy and who keeps it fresh", () => {
    expect(howPicked({ rankingStrategy: "price_drops", railType: "x", refresh: { mode: "auto", lastRefreshedAt: null, nextRefreshAt: null } })).toBe("Price drops · refreshed by itself");
    expect(howPicked({ rankingStrategy: null, railType: "hand_picked", refresh: { mode: "manual", lastRefreshedAt: null, nextRefreshAt: null } })).toBe("Picked by you · you choose the products");
    expect(howPicked({ rankingStrategy: "odd_thing", railType: null, refresh: { mode: "auto", lastRefreshedAt: null, nextRefreshAt: null } })).toBe("Odd thing · refreshed by itself");
  });

  it("templates become pages", () => {
    expect(pageWords("index")).toBe("Home page");
    expect(pageWords("product.json")).toBe("Product page");
    expect(pageWords("sections/header-group.json")).toBe("Header");
    expect(pageWords("sections/footer-group")).toBe("Site-wide section");
    expect(pageWords("sections/header-group.json")).toBe("Header");
    expect(pageWords("config/settings_data.json")).toBe("Theme settings");
    expect(pageWords("customers/account")).toBe("Customers account");
    expect(pageWords("page.contact")).toBe("Page");
    expect(pageWords("list-collections")).toBe("List collections");
  });

  it("where: a theme that was not read is never 'not on your store'", () => {
    expect(whereWords(base, null)).toBe("Checking your theme…");
    expect(whereWords(base, { checked: false })).toBe("Could not check your theme");
    const placements = { checked: true as const, zones: [{ zoneId: "z", placements: [{ template: "cart", state: "rendering" }, { template: "index", state: "unbound" }] }], unboundBlocks: [], unresolvedBlocks: [], productContextBlocks: [], editorLinks: {} as never };
    expect(whereWords(base, placements)).toBe("Cart page");
    expect(whereWords({ ...base, zoneId: "other", status: { ...base.status, published: false } }, placements)).toBe("Not on your store");
    const product = { ...base, context: "product" as const };
    expect(whereWords(product, { ...placements, productContextBlocks: [{}] })).toMatch(/product page/);
    expect(whereWords(product, placements)).toBe("Not on a page yet");
    expect(whereWords({ ...product, status: { ...base.status, published: false } }, placements)).toBe("Not on your store");
    expect(whereWords(product, null)).toBe("Checking your theme…");
  });

  it("the theme-block banner needs a read theme and a published rail with no block", () => {
    const r = (kind: RailRow["status"]["kind"], published = true) => ({ ...base, status: { kind, label: "", tone: "warning" as const, published } }) as RailRow;
    const ok = { checked: true as const, zones: [], unboundBlocks: [], unresolvedBlocks: [], productContextBlocks: [], editorLinks: {} as never };
    expect(themeBlockMissing([r("not_placed")], ok)).toBe(true);
    expect(themeBlockMissing([r("not_placed")], { checked: false })).toBe(false);
    expect(themeBlockMissing([r("not_placed")], null)).toBe(false);
    expect(themeBlockMissing([r("live")], ok)).toBe(false);
    const prod = { ...r("live"), context: "product" as const };
    expect(themeBlockMissing([prod], ok)).toBe(true);
    expect(themeBlockMissing([prod], { ...ok, productContextBlocks: [{}] })).toBe(false);
  });

  it("a refusal says why in plain words and that nothing changed", () => {
    expect(railFailure({ status: 403 }, "publish")).toBe("Only an owner or admin can change a Smart rail.");
    expect(railFailure({ status: 409, message: "Nothing to show yet." }, "publish")).toBe("Nothing to show yet.");
    expect(railFailure(new Error("x"), "end")).toBe("We could not end this test just now. Nothing was changed. Try again.");
  });
});
