import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/** G1b: the Ads tab of a running Instagram and Facebook campaign shows each ad's review state, and who may pause, switch on and add. */

const h = vi.hoisted(() => ({ approved: { data: undefined as unknown, isLoading: false } }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => h.approved,
  useMutation: () => ({ mutate: () => {}, isPending: false }),
  useQueryClient: () => ({ invalidateQueries: () => {} }),
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "B1" } }) }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/api/campaign-ads", () => ({ campaignAdsApi: { approved: async () => [], add: async () => ({}) } }));
vi.mock("./meta-ad-sets", () => ({ MetaAdSets: ({ detail }: { detail: { adSets: unknown[] } }) => <div data-testid="ad-sets">{detail.adSets.length} ad sets</div> }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { setStatus: async () => {} } }));

const { MetaAdsTab } = await import("./meta-ads-tab");

const detail = (over: Record<string, unknown> = {}) =>
  ({
    channel: "meta", id: "C1", account: "act_1", adSetId: "111", name: "c", status: "active", current: {},
    ads: [
      { id: "1", name: "Hamper one", status: "active", effectiveStatus: "ACTIVE" },
      { id: "2", name: "Hamper two", status: "active", effectiveStatus: "PENDING_REVIEW" },
      { id: "3", name: "Hamper three", status: "active", effectiveStatus: "DISAPPROVED", reviewFeedback: ["global: Policy"] },
      { id: "4", name: "Hamper four", status: "paused", effectiveStatus: "PAUSED" },
      { id: "5", name: "Hamper five", status: "active", effectiveStatus: "CAMPAIGN_PAUSED" },
      { id: "6", name: "Hamper six", status: "active", effectiveStatus: "ADSET_PAUSED" },
    ],
    ...over,
  }) as never;

beforeEach(() => {
  h.approved = { data: undefined, isLoading: false };
});

describe("MetaAdsTab", () => {
  it("★shows each ad's review state, Meta's own lines, and Pause only on an ad that can serve", () => {
    const html = renderToStaticMarkup(<MetaAdsTab detail={detail()} canSpend={true} onChanged={() => {}} />);
    expect(html).toContain("Running");
    expect(html).toContain("In review");
    expect(html).toContain("Not approved");
    expect(html).toContain("global: Policy");
    expect(html).toContain('aria-label="Pause ad Hamper one"');
    expect(html).not.toContain('aria-label="Pause ad Hamper two"');
    expect(html).not.toContain('aria-label="Pause ad Hamper three"');
    expect(html).toContain('aria-label="Switch on ad Hamper four"');
  });
  it("★Switch on shows only on an ad that is itself paused, not one held back by its campaign or ad set", () => {
    const html = renderToStaticMarkup(<MetaAdsTab detail={detail()} canSpend={true} onChanged={() => {}} />);
    expect(html).not.toContain('aria-label="Switch on ad Hamper five"');
    expect(html).not.toContain('aria-label="Switch on ad Hamper six"');
    expect(html).toContain("Paused above it");
  });
  it("★a member who cannot spend can still see Pause, but Switch on and Add an ad are disabled and say why", () => {
    const html = renderToStaticMarkup(<MetaAdsTab detail={detail()} canSpend={false} onChanged={() => {}} />);
    expect(html).toContain('aria-label="Pause ad Hamper one"');
    expect(html).toMatch(/aria-label="Switch on ad Hamper four"[^>]* disabled=""/);
    expect(html).toMatch(/aria-label="Add an ad"[^>]* disabled=""/);
    expect(html).toContain("needs the owner or an admin");
  });
  it("an owner can add an ad; switching on carries the confirm cue", () => {
    const html = renderToStaticMarkup(<MetaAdsTab detail={detail()} canSpend={true} onChanged={() => {}} />);
    expect(html).not.toMatch(/aria-label="Add an ad"[^>]* disabled=""/);
    expect(html).toContain('data-agent-confirm="Switches this ad on, so it can spend"');
  });
  it("a campaign with no ad set Peakhour knows cannot take a new ad", () => {
    const html = renderToStaticMarkup(<MetaAdsTab detail={detail({ adSetId: undefined })} canSpend={true} onChanged={() => {}} />);
    expect(html).toMatch(/aria-label="Add an ad"[^>]* disabled=""/);
  });
  it("no ads says so", () => {
    expect(renderToStaticMarkup(<MetaAdsTab detail={detail({ ads: [] })} canSpend={true} onChanged={() => {}} />)).toContain("No ads listed");
  });
  it("RV-B4: a campaign with its ad sets read shows the ad sets list (their ads sit under them), not one flat list", () => {
    const html = renderToStaticMarkup(<MetaAdsTab detail={detail({ adSets: [{ id: "111", name: "One" }, { id: "222", name: "Two" }] })} canSpend={true} onChanged={() => {}} />);
    expect(html).toContain("2 ad sets");
    expect(html).not.toContain('aria-label="Pause ad Hamper one"');
  });
});
