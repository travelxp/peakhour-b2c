import { findPriceWords } from "@/app/(site)/dashboard/content/plan/sources/lib/find-price";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { actionCost, actionCostSentence, actionCostShort, priceUseCases, type ActionCostKey } from "@/lib/action-cost";

/**
 * What a button says it will cost (F3). The number is the rate card's; these pin
 * the four states, the "one act, one charge" rule, and that the places that used
 * to say "Uses Peaks." now say a number.
 */
// Markup only: the rate card hook is replaced, so nothing here reaches the api or the auth provider.
const h = vi.hoisted(() => ({ card: { data: undefined as unknown, isError: false, isPending: false, fetchStatus: "idle" as string } }));
vi.mock("@/hooks/use-credits", () => ({ useCreditsRateCard: () => h.card }));
const { ActionCost, ActionCostShort } = await import("@/components/dashboard/action-cost");

const card = [
  { useCase: "ask_peakhour", creditMultiplier: 8, free: false },
  { useCase: "compose_web_page", creditMultiplier: 150, free: false },
  { useCase: "commerce.pricer.brief", creditMultiplier: 4, free: false },
  { useCase: "commerce.reputation.respond", creditMultiplier: 0, free: true },
  { useCase: "content_editor", creditMultiplier: 150, free: false },
] as const;

describe("actionCost", () => {
  it("reads the price off the rate card, not off a constant", () => {
    expect(actionCost(card, "pricerBrief")).toEqual({ state: "priced", peaks: 4, upTo: false });
    const repriced = card.map((r) => (r.useCase === "commerce.pricer.brief" ? { ...r, creditMultiplier: 12 } : r));
    expect(actionCost(repriced, "pricerBrief")).toEqual({ state: "priced", peaks: 12, upTo: false });
  });

  it("a free row is Free, and a row the card lacks is NOT free", () => {
    expect(actionCost(card, "reviewReply")).toEqual({ state: "free" });
    expect(actionCost(card, "findSources")).toEqual({ state: "unknown" });
  });

  it("a card that has not arrived is loading; one that failed is unknown; neither is a price or Free", () => {
    expect(actionCost(undefined, "pricerBrief")).toEqual({ state: "loading" });
    expect(actionCost(undefined, "pricerBrief", true)).toEqual({ state: "unknown" });
    for (const c of [actionCost(undefined, "pricerBrief"), actionCost(undefined, "pricerBrief", true)]) {
      expect(actionCostSentence(c)).not.toMatch(/\d|free/i);
      expect(actionCostShort(c)).toBe("");
    }
  });

  it("a free row with a leftover multiplier is Free (the `free` flag is authoritative)", () => {
    const rows = [{ useCase: "commerce.reputation.respond", creditMultiplier: 4, free: true }];
    expect(actionCost(rows, "reviewReply")).toEqual({ state: "free" });
  });

  it("several rows: priced at the dearest, 'up to' only when they differ", () => {
    expect(priceUseCases(card, ["ask_peakhour", "compose_web_page"])).toEqual({ state: "priced", peaks: 150, upTo: true });
    expect(priceUseCases(card, ["content_editor", "content_editor"])).toEqual({ state: "priced", peaks: 150, upTo: false });
    // a free row beside a priced one does not change the price, but makes it a ceiling
    expect(priceUseCases(card, ["commerce.reputation.respond", "ask_peakhour"])).toEqual({ state: "priced", peaks: 8, upTo: true });
  });

  it("one missing row among several makes the whole action unknown (a quote that may be too low is worse than none)", () => {
    const partial = card.filter((r) => r.useCase !== "content_editor");
    expect(actionCost(partial, "composerRewrite")).toEqual({ state: "unknown" });
    expect(priceUseCases(card, ["ask_peakhour", "not_a_row"])).toEqual({ state: "unknown" });
  });

  it("a zero price with no free flag (an older api) is Free, never 'Costs 0'", () => {
    expect(priceUseCases([{ useCase: "x", creditMultiplier: 0, free: false }], ["x"])).toEqual({ state: "free" });
    expect(priceUseCases([{ useCase: "x", creditMultiplier: Number.NaN, free: false }], ["x"])).toEqual({ state: "free" });
  });
});

describe("the words", () => {
  it("says the number with the unit, a per-item unit, and Free", () => {
    expect(actionCostSentence({ state: "priced", peaks: 8, upTo: false })).toBe("Costs 8 Peaks.");
    expect(actionCostSentence({ state: "priced", peaks: 1500, upTo: false })).toBe("Costs 1,500 Peaks.");
    expect(actionCostSentence({ state: "priced", peaks: 150, upTo: false }, "for each page")).toBe("Costs 150 Peaks for each page.");
    expect(actionCostSentence({ state: "priced", peaks: 150, upTo: true })).toBe("Costs up to 150 Peaks.");
    expect(actionCostSentence({ state: "free" })).toBe("Free — you are never charged for this.");
    expect(actionCostSentence({ state: "free" }, "for each page")).toBe("Free — you are never charged for this.");
    expect(actionCostSentence({ state: "loading" })).toBe("Checking the price…");
    expect(actionCostSentence({ state: "unknown" })).toBe("The price is on your Peaks page.");
  });

  it("never says AI credits on peakhour.ai", () => {
    for (const c of [{ state: "priced", peaks: 8, upTo: false }, { state: "free" }, { state: "loading" }, { state: "unknown" }] as const) {
      expect(actionCostSentence(c)).not.toMatch(/AI credit/i);
    }
  });
});

describe("the component", () => {
  const html = (action: ActionCostKey, unit?: string) => renderToStaticMarkup(ActionCost({ action, unit }));

  it("renders the rate card's number beside the button", () => {
    h.card = { data: { useCases: [...card] }, isError: false, isPending: false, fetchStatus: "idle" };
    expect(html("pricerBrief")).toContain("Costs 4 Peaks.");
    expect(html("pricerBrief")).toContain('data-cost-state="priced"');
  });

  it("the short form carries its own separator, so no price means no dangling dot", () => {
    h.card = { data: { useCases: [...card] }, isError: false, isPending: false, fetchStatus: "idle" };
    expect(renderToStaticMarkup(ActionCostShort({ action: "pricerBrief", prefix: " · " }))).toBe(" · 4 Peaks");
    h.card = { data: undefined, isError: false, isPending: true, fetchStatus: "fetching" };
    expect(renderToStaticMarkup(ActionCostShort({ action: "pricerBrief", prefix: " · " }))).toBe("");
  });

  it("passes a per-item unit through to the sentence", () => {
    h.card = { data: { useCases: [...card] }, isError: false, isPending: false, fetchStatus: "idle" };
    expect(html("webPages", "for each page")).toContain("Costs 150 Peaks for each page.");
  });

  it("renders Free for a free task and the loading line before the card arrives", () => {
    h.card = { data: { useCases: [...card] }, isError: false, isPending: false, fetchStatus: "idle" };
    expect(html("reviewReply")).toContain("Free — you are never charged for this.");
    h.card = { data: undefined, isError: false, isPending: true, fetchStatus: "fetching" };
    expect(html("pricerBrief")).toContain("Checking the price…");
  });

  it("a card that is not running (signed out, paused) and has no data is not 'about to arrive'", () => {
    h.card = { data: undefined, isError: false, isPending: true, fetchStatus: "idle" };
    expect(html("pricerBrief")).toContain("The price is on your Peaks page.");
    expect(html("pricerBrief")).not.toContain("Checking");
  });
});

describe("the places that said 'Uses Peaks.'", () => {
  const read = (p: string) => readFileSync(resolve(import.meta.dirname, "..", p), "utf8").replace(/\r\n/g, "\n");

  it("no longer say it, and carry the price instead", () => {
    // The Console Commerce pages put the price ON the button (PriceButton), read off the rate card by useCommercePrice, never a literal.
    const pricing = read("components/commerce/pricing-page.tsx");
    const stock = read("components/commerce/stock-page.tsx");
    const reviews = read("components/commerce/reviews-page.tsx");
    for (const t of [pricing, stock, reviews]) expect(t).not.toMatch(/Uses Peaks|uses Peaks/);
    expect(pricing).toContain('useCommercePrice("pricerBrief")');
    expect(stock).toContain('useCommercePrice("replenisherBrief")');
    expect(stock).toContain('useCommercePrice("inventoryDiagnosis")');
    expect(reviews).toContain('useCommercePrice("reviewReply")');
    expect(reviews).toContain('useCommercePrice("reviewAnalysis")');
  });

  it("Ask is FREE by owner decision (2026-12-09): the Ask conversation and its confirms show no price and never say it uses Peaks, and Ask is in no shown-price table", () => {
    expect(read("lib/action-cost.ts")).not.toMatch(/ask_peakhour/);
    const ask = read("components/ask/ask-conversation.tsx");
    expect(ask).not.toMatch(/ActionCost|useActionCost|Peaks/);
    expect(read("components/ask/answer-parts.tsx")).not.toMatch(/uses Peaks/);
  });

  it("Generate pages, Find sources, the Strategist and the LinkedIn composer show a price", () => {
    expect(read("components/website/web-pages-view.tsx")).toContain('<ActionCostShort action="webPages"');
    expect(read("components/website/generate-pages-dialog.tsx")).toContain('<ActionCost action="webPages" unit="for each page"');
    expect(read("app/(site)/dashboard/content/plan/sources/components/add-source-box.tsx")).toContain('useActionCost("findSources")');
    // and the figure on its button is rounded to the nearest 5 (a ceiling rounds up), never the raw rate-card number
    expect(findPriceWords({ state: "priced", peaks: 22, upTo: false })).toBe("20 Peaks");
    expect(findPriceWords({ state: "priced", peaks: 22, upTo: true })).toBe("up to 25 Peaks");
    expect(findPriceWords({ state: "free" })).toBe("free");
    expect(findPriceWords({ state: "unknown" })).toBeNull();
    expect(read("app/(site)/dashboard/strategist/[id]/_components/brief-tab.tsx")).toContain('<ActionCost action="contentBrief"');
    expect(read("app/(site)/dashboard/strategist/[id]/_components/write-tab.tsx")).toContain('<ActionCost action="contentDraft"');
    expect(read("app/(site)/dashboard/content/linkedin/_components/composer-hook-score.tsx")).toContain('<ActionCost action="linkedinRewrite"');
    expect(read("components/composer/ai-compose-toolbar.tsx")).toContain("actionCostSentence(cost)");
    expect(read("app/(site)/dashboard/content/plan/_components/get-ideas-box.tsx")).toContain('<ActionCostShort action="contentIdeas"');
    expect(read("app/(site)/dashboard/content/linkedin/_components/composer-actions.tsx")).toContain('<ActionCost action="linkedinCarousel"');
    // The Repurpose sheet shows the api's binding quote per channel, not a rate-card line (W2-F): see repurpose-sheet.test.tsx.
    expect(read("components/repurpose/repurpose-sheet.tsx")).toContain("useRepurposeQuote(");
    // one rate-card read prices Draft, Check and Suggest a fix: each button carries the price beside it
    const studio = read("components/whatsapp/message-editor.tsx");
    expect(studio.match(/useActionCost\("waTemplateStudio"\)/g)).toHaveLength(1);
    expect(studio.match(/<PriceButton[^>]*price=\{peaks\}/g)).toHaveLength(3);
    expect(read("app/(site)/dashboard/content/comments/_components/comment-detail.tsx")).toContain('useActionCost("xReply")');
  });
});

describe("the shown prices are the ones the routes bill", () => {
  // The api's test (tests/unit/shown-price-matches-billing.test.ts) proves each row is billed by the
  // route the button reaches; this proves the catalog here is exactly the one it proved.
  it("ACTION_USE_CASES equals the shared table, key for key", async () => {
    const { ACTION_USE_CASES } = await import("@/lib/action-cost");
    const shared = (await import("./shown-price-actions.fixture.json")).default as { b2c: Record<string, string[]> };
    expect(Object.fromEntries(Object.entries(ACTION_USE_CASES).map(([k, v]) => [k, [...v]]))).toEqual(shared.b2c);
  });
});
