import { describe, expect, it } from "vitest";
import { askActionAllowed, readActions } from "./ask-action-links";
import { readOutput } from "./api/ask";

describe("Ask action allowlist (ASKACT)", () => {
  it("allows the Console routes the api builds, with only the query keys a page takes", () => {
    for (const ok of [
      "/dashboard/commerce/products?item=6750a1b2c3d4e5f607182930&fix=details",
      "/dashboard/commerce/products?item=p1",
      "/dashboard/growth/decisions?item=d1",
      "/dashboard/growth/campaigns/c1",
      "/dashboard/inbox?item=storefront:abc",
      "/dashboard/inbox?channel=whatsapp&status=needs_you",
      "/dashboard/content/needs-ok",
      "/dashboard/presence/requests",
      "/dashboard/settings/billing",
      "/dashboard/website/traffic",
      "/dashboard/studio/learned",
      "/dashboard/content",
      "/dashboard/inbox/asks",
      "/dashboard/growth",
      "/dashboard/growth/campaigns/c1/started",
    ]) expect(askActionAllowed(ok), ok).toBe(true);
  });
  it("drops everything else", () => {
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.com",
      "/dashboard/settings/danger",
      "/dashboard/settings/feedback-admin",
      "/dashboard/settings/tickets",
      "/dashboard/content/repurposed",
      "/dashboard/growth/campaigns/audiences/started",
      "/dashboard/growth/campaigns/new/started",
      "/dashboard/../admin",
      "/dashboard/commerce/products?fix=delete",
      "/dashboard/commerce/products?item=a&fix=seo&tab=x&filter=y",
      "/dashboard/commerce/products?next=https://evil.example",
      "/dashboard/commerce/products#x",
      "/dashboard/inbox?item=whatsapp:1055:919876543210",
      "javascript:alert(1)",
    ]) expect(askActionAllowed(bad), bad).toBe(false);
  });
  it("reads actions defensively: bad labels and hrefs and repeats are dropped, about is kept", () => {
    expect(
      readActions([
        { label: "Fix description with AI", href: "/dashboard/commerce/products?item=p1&fix=details", about: "Kaya Studio Console Table" },
        { label: "Fix description with AI", href: "/dashboard/commerce/products?item=p1&fix=details" },
        { label: "", href: "/dashboard/inbox" },
        { label: "Evil", href: "https://evil.example" },
        "nope",
        null,
      ]),
    ).toEqual([{ label: "Fix description with AI", href: "/dashboard/commerce/products?item=p1&fix=details", about: "Kaya Studio Console Table" }]);
    expect(readActions(undefined)).toEqual([]);
  });
  it("readOutput carries the actions of a helper envelope (the real Table Story shape) and of a card-only output", () => {
    const o = readOutput({
      label: "Reading your product listings",
      data: { weakestListings: [{ title: "Kaya Studio Console Table", gaps: ["thin_description"] }] },
      source: { label: "Catalog", href: "/dashboard/commerce/catalog" },
      actions: [
        { label: "Fix description with AI", href: "/dashboard/commerce/products?item=p1&fix=details", about: "Kaya Studio Console Table" },
        { label: "Open product", href: "/dashboard/commerce/products?item=p1", about: "Kaya Studio Console Table" },
        { label: "Sneaky", href: "/dashboard/billing" },
      ],
    });
    expect(o.type).toBe("answer");
    if (o.type === "answer") expect(o.actions.map((a) => a.label)).toEqual(["Fix description with AI", "Open product"]);
    const p = readOutput({ cards: [], actions: [{ label: "Open requests", href: "/dashboard/presence/requests" }] });
    expect(p.type === "answer" && p.actions).toHaveLength(1);
  });
});

describe("Ask action allowlist mirror (review)", () => {
  it("refuses an empty query or an empty value", () => {
    for (const bad of ["/dashboard/commerce/products?", "/dashboard/commerce/products?item=", "/dashboard/commerce/products?item=&fix=seo", "/dashboard/commerce/products?item"]) expect(askActionAllowed(bad), bad).toBe(false);
  });
  it("refuses a value that changes when decoded", () => {
    for (const bad of ["/dashboard/commerce/products?item=a%41", "/dashboard/commerce/products?item=a%2Fb", "/dashboard/commerce/products?item=%E0%A4%A"]) expect(askActionAllowed(bad), bad).toBe(false);
  });
  it("refuses a repeated key", () => {
    expect(askActionAllowed("/dashboard/commerce/products?item=a&item=b")).toBe(false);
  });
  it("never links a WhatsApp thread id, in any letter case", () => {
    for (const bad of ["/dashboard/inbox?item=whatsapp:1:2", "/dashboard/inbox?item=WhatsApp:1:2"]) expect(askActionAllowed(bad), bad).toBe(false);
  });
  it("allows the catalog route and rejects an unknown commerce route", () => {
    expect(askActionAllowed("/dashboard/commerce/catalog")).toBe(true);
    expect(askActionAllowed("/dashboard/commerce/secrets")).toBe(false);
  });
  it("shares one id rule with the one-product read", async () => {
    const { ASK_ITEM_ID, ASK_ACTION_QUERY } = await import("./ask-action-links");
    expect(ASK_ACTION_QUERY.item).toBe(ASK_ITEM_ID);
  });
});
