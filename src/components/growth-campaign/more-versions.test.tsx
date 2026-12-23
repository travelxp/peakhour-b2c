import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const auth = vi.hoisted(() => ({ features: [] as string[], made: { data: undefined as unknown, isError: false, refetch: () => undefined } }));
vi.mock("@/hooks/use-plan-creatives", () => ({ usePlanCreatives: () => auth.made }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ entitlements: { features: auth.features } }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { MoreVersionsRow, moreVersionsHref, madeLine } = await import("./more-versions");
const P1 = "a1b2c3d4e5f60718293a4b5c";
const C9 = "c9c9c9c9c9c9c9c9c9c9c9c9";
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
    expect(moreVersionsHref({ id: P1, productIds: ["a"] })).toBe(`/dashboard/studio/new?kind=image&count=2&plan=${P1}&products=a`);
    // an id that is not an id is not sent
    expect(moreVersionsHref({ id: "p1", productIds: ["a"] })).toBe("/dashboard/studio/new?kind=image&count=2&products=a");
  });
  it("lists what Studio made for the plan: a brief goes back to the plan screen, one past it opens its own page; nothing when there is none; a failed read says so", () => {
    auth.features = [STUDIO_FEATURE];
    auth.made = { data: { items: [{ id: C9, headline: "Linen look", status: "previews_ready", previewsReady: 2 }, { id: "d1d1d1d1d1d1d1d1d1d1d1d1", headline: "Draft", status: "brief", previewsReady: 0 }] }, isError: false, refetch: () => undefined };
    const html = renderToStaticMarkup(<MoreVersionsRow plan={{ id: P1, productIds: ["a"] }} />);
    expect(html).toContain("Made in Studio for this plan");
    expect(html).toContain(`href="/dashboard/studio/c/${C9}"`);
    expect(html).toContain(`href="/dashboard/studio/new?c=d1d1d1d1d1d1d1d1d1d1d1d1&amp;plan=${P1}"`);
    expect(html).toContain("2 previews ready");
    expect(html).toContain("Nothing made yet");
    expect(html).not.toContain("0 previews");
    auth.made = { data: { items: [] }, isError: false, refetch: () => undefined };
    expect(renderToStaticMarkup(<MoreVersionsRow plan={{ id: P1, productIds: ["a"] }} />)).not.toContain("Made in Studio");
    auth.made = { data: undefined, isError: true, refetch: () => undefined };
    expect(renderToStaticMarkup(<MoreVersionsRow plan={{ id: P1, productIds: ["a"] }} />)).toContain("could not be read");
    // a plan id that is not an id is never read
    expect(renderToStaticMarkup(<MoreVersionsRow plan={{ id: "p1", productIds: ["a"] }} />)).not.toContain("could not be read");
  });
  it("the line follows the status, and 'and N more' comes from the api's total", () => {
    expect(madeLine({ status: "brief", previewsReady: 0 })).toBe("Nothing made yet");
    expect(madeLine({ status: "making_previews", previewsReady: 0 })).toBe("Making...");
    expect(madeLine({ status: "previews_failed", previewsReady: 0 })).toBe("Previews failed");
    expect(madeLine({ status: "previews_ready", previewsReady: 1 })).toBe("1 preview ready");
    // ★a finished picture says so BEFORE any count, in the api's real shape (has_final carries its previews: 3)
    expect(madeLine({ status: "has_final", previewsReady: 3 })).toBe("Finished");
    expect(madeLine({ status: "has_final", previewsReady: 0 })).toBe("Finished");
    // previews_ready with none counted is still being made, never "0 previews ready"
    expect(madeLine({ status: "previews_ready", previewsReady: 0 })).toBe("Making...");
    auth.features = [STUDIO_FEATURE];
    auth.made = { data: { items: [{ id: C9, headline: "Linen look", status: "previews_ready", previewsReady: 2 }], total: 23 }, isError: false, refetch: () => undefined };
    expect(renderToStaticMarkup(<MoreVersionsRow plan={{ id: P1, productIds: ["a"] }} />)).toContain("and 22 more");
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
