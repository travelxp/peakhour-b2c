import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const auth = vi.hoisted(() => ({ features: [] as string[], made: { data: undefined as unknown, isError: false, refetch: () => undefined } }));
vi.mock("@/hooks/use-plan-creatives", () => ({ usePlanCreatives: () => auth.made }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ entitlements: { features: auth.features } }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { MoreVersionsRow, moreVersionsHref } = await import("./more-versions");
const { STUDIO_FEATURE } = await import("@/lib/dashboard-nav");
const { DraftBasisCard, readDraftBasis, storeDraftBasis } = await import("./draft-basis");

describe("Make 2 more versions", () => {
  it("opens Studio with two previews and the plan's first three products, and prices nothing itself", () => {
    const href = moreVersionsHref({ productIds: ["a", "b", "c", "d"] });
    expect(href).toBe("/dashboard/studio/new?kind=image&count=2&products=a%2Cb%2Cc");
    auth.features = [STUDIO_FEATURE];
    const html = renderToStaticMarkup(<MoreVersionsRow plan={{ productIds: ["a"] }} />);
    expect(html).toContain("Make 2 more versions");
    expect(html).toContain("in Peaks");
    expect(html).not.toMatch(/[₹$£]/);
  });
  it("the link carries the plan, so Studio stores it and offers the way back", () => {
    expect(moreVersionsHref({ id: "p1", productIds: ["a"] })).toBe("/dashboard/studio/new?kind=image&count=2&plan=p1&products=a");
  });
  it("lists what Studio made for the plan, each opening in Studio with the plan kept; nothing when there is none; a failed read says so", () => {
    auth.features = [STUDIO_FEATURE];
    auth.made = { data: { items: [{ id: "c9", headline: "Linen look", status: "previews_ready", previewsReady: 2 }] }, isError: false, refetch: () => undefined };
    const html = renderToStaticMarkup(<MoreVersionsRow plan={{ id: "p1", productIds: ["a"] }} />);
    expect(html).toContain("Made in Studio for this plan");
    expect(html).toContain('href="/dashboard/studio/new?c=c9&amp;plan=p1"');
    expect(html).toContain("2 previews ready");
    auth.made = { data: { items: [] }, isError: false, refetch: () => undefined };
    expect(renderToStaticMarkup(<MoreVersionsRow plan={{ id: "p1", productIds: ["a"] }} />)).not.toContain("Made in Studio");
    auth.made = { data: undefined, isError: true, refetch: () => undefined };
    expect(renderToStaticMarkup(<MoreVersionsRow plan={{ id: "p1", productIds: ["a"] }} />)).toContain("could not be read");
  });
  it("is hidden without the Studio entitlement", () => {
    auth.features = [];
    expect(renderToStaticMarkup(<MoreVersionsRow plan={{ productIds: ["a"] }} />)).toBe("");
  });
});

describe("how a draft was worked out", () => {
  it("renders nothing without a stored basis, and says Peakhour drafted a weekly plan", () => {
    expect(renderToStaticMarkup(<DraftBasisCard planId="p1" draftedByPeakhour={false} />)).toBe("");
    expect(renderToStaticMarkup(<DraftBasisCard planId="p1" draftedByPeakhour />)).toContain("Peakhour drafted this plan");
  });
  it("round-trips a basis through session storage and rejects a malformed one", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    storeDraftBasis("p9", { split: "s", budget: "b", gaps: ["g"] }, "fact");
    expect(readDraftBasis("p9")).toEqual({ split: "s", budget: "b", gaps: ["g"], fact: "fact" });
    store.set("plan-basis:bad", "{\"split\":1}");
    expect(readDraftBasis("bad")).toBeNull();
    vi.unstubAllGlobals();
  });
});
