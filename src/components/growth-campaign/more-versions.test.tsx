import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const auth = vi.hoisted(() => ({ features: [] as string[] }));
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
