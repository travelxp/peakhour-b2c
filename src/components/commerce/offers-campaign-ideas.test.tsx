// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { Recommendation } from "@/hooks/use-commerce-recommendations";

const h = vi.hoisted(() => ({ access: { known: true, canDecide: true, canAct: true }, dismiss: { mutate: vi.fn(), isPending: false, variables: undefined } }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-offers", () => ({ useDismissOfferIdea: () => h.dismiss }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { CampaignIdeas, makePromoHref, cutGraphemes } = await import("./offers-campaign-ideas");

const rec = (o: Partial<Recommendation> = {}): Recommendation => ({ id: "c1", type: "trending_boost", title: "Last week to order Christmas hampers", subtitle: null, suggestedDiscount: 0, suggestedDurationHours: 0, expectedRevenueRange: null, confidenceScore: 1, reasonSummary: "Past hamper buyers", approvalStatus: "pending", productCount: 1, productsPreview: [], peaksCharged: 5, peaksUnits: 1, createdAt: null, ...o });

let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("campaign ideas", () => {
  it("each idea can become a WhatsApp promo (Make a promo, with its title as the promo's name) or an ad campaign (Plan a campaign)", () => {
    act(() => root.render(<CampaignIdeas ideas={[rec()]} />));
    const links = [...container.querySelectorAll("a")];
    const promo = links.find((a) => a.textContent === "Make a promo")!;
    const plan = links.find((a) => a.textContent === "Plan a campaign")!;
    expect(promo.getAttribute("href")).toBe("/dashboard/commerce/promos?new=1&name=Last%20week%20to%20order%20Christmas%20hampers");
    expect(plan.getAttribute("href")).toBe("/dashboard/growth/campaigns/new");
  });

  it("the name handed to the composer is short and safe to put in a link", () => {
    const href = makePromoHref(`${"a".repeat(200)} & more=1`);
    expect(new URL(href, "https://x.test").searchParams.get("name")!.length).toBe(80);
    expect(new URL(makePromoHref("Spice & herbs?"), "https://x.test").searchParams.get("name")).toBe("Spice & herbs?");
  });

  it("shows the Peaks the set cost, and Not now dismisses", () => {
    act(() => root.render(<CampaignIdeas ideas={[rec()]} />));
    expect(container.textContent).toContain("Written by Peakhour · 5 Peaks");
    act(() => ([...container.querySelectorAll("button")].find((b) => b.textContent === "Not now") as HTMLButtonElement).click());
    expect(h.dismiss.mutate.mock.calls[0]![0]).toEqual({ id: "c1" });
  });
});

describe("a long idea never widens the page (OF-B)", () => {
  it("the list and each idea's text can shrink below their content and break an unbroken token", () => {
    act(() => root.render(<CampaignIdeas ideas={[rec({ title: "x".repeat(300), reasonSummary: "y".repeat(300) })]} />));
    expect(container.querySelector("ul")!.className).toContain("min-w-0");
    const text = container.querySelector("li > span")!;
    expect(text.className).toContain("wrap-break-word");
    expect(text.className).toContain("max-w-full");
  });
});

describe("makePromoHref cuts by whole characters", () => {
  it("never splits an emoji at the 80 mark", () => {
    const title = "a".repeat(79) + "🎉🎉";
    const name = decodeURIComponent(makePromoHref(title).split("name=")[1]!);
    expect(Array.from(name)).toHaveLength(80);
    expect(name.endsWith("🎉")).toBe(true);
    expect(name).not.toMatch(/[\uD800-\uDBFF]$/);
  });
});

describe("cutGraphemes", () => {
  it("never splits a flag, a family emoji or a letter with its accent", () => {
    const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}";
    const flag = "\u{1F1EE}\u{1F1F3}";
    const accent = "e\u0301";
    expect(cutGraphemes(`ab${family}cd`, 3)).toBe(`ab${family}`);
    expect(cutGraphemes(`a${flag}b`, 2)).toBe(`a${flag}`);
    expect(cutGraphemes(`${accent}${accent}`, 1)).toBe(accent);
    expect(cutGraphemes("short", 80)).toBe("short");
  });
});
