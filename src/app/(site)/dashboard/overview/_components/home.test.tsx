import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { setupSteps } from "@/lib/home-overview";

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/overview", useRouter: () => ({ replace: () => {} }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { preferences: { numberFormat: "en-IN" } } }) }));

const q = <T,>(data?: T, o: { isError?: boolean; isPending?: boolean } = {}) => ({ data, isError: !!o.isError, isPending: o.isPending ?? (data === undefined && !o.isError) });
const state = {
  tiles: q<unknown>(),
  ga: q<unknown>(),
  credits: q<unknown>(),
};
vi.mock("@/hooks/use-home-tiles", () => ({ useHomeTiles: () => state.tiles }));
vi.mock("@/hooks/use-analytics-insights", () => ({ useAnalyticsInsights: () => state.ga }));
vi.mock("@/hooks/use-credits", () => ({ useCreditsBalance: () => state.credits }));

const { HomeTiles } = await import("./home-tiles");
const { SetupCard } = await import("./setup-card");

const part = (now: { valueMinor: number; orders: number } | null, prev: { valueMinor: number; orders: number } | null, reason: string | null = null) => ({ now, prev, reason, prevReason: null });
const tiles = (over: Record<string, unknown> = {}) => ({
  windowDays: 28,
  currency: "INR",
  sales: {
    store: part({ valueMinor: 64200000, orders: 418 }, { valueMinor: 51360000, orders: 300 }),
    ads: { ...part({ valueMinor: 21000000, orders: 120 }, null), decidedThrough: "2026-12-03T12:00:00.000Z" },
    posts: part({ valueMinor: 450000, orders: 9 }, null),
  },
  leads: { now: 17, prev: 10 },
  ...over,
});

describe("HomeTiles", () => {
  it("shows the store's sales with the prior-window change, the ads credited from verdicts, and says why posts are missing", () => {
    state.tiles = q(tiles());
    state.ga = q({ connected: true, pending: false, funnel: { sessions: 9860 }, period: "28 days", digest: { hasComparison: true, trend: { sessions: { now: 9860, prev: 8800 } } } });
    state.credits = q({ unlimited: false, used: 6580, remaining: 18420, windowStartAt: "2026-12-01T00:00:00Z" });
    const html = renderToStaticMarkup(<HomeTiles />);
    expect(html).toContain("6,42,000");
    expect(html).toContain("418 orders");
    expect(html).toContain("25%");
    expect(html).toContain("2,10,000");
    expect(html).toContain("orders to ");
    expect(html).toContain("Posts ");
    expect(html).toContain("4,500");
    expect(html).toContain('href="/dashboard/growth/working"');
    expect(html).toContain('href="/dashboard/content/results"');
    expect(html).toContain('href="/dashboard/commerce"');
    expect(html).toContain("17");
    expect(html).toContain("70%");
    expect(html).toContain("9,860");
    expect(html).toContain("6,580");
    expect(html).toContain("18,420 left this month");
  });

  it("ads is shown in the plan's currency and runs to the last whole day Growth counted", () => {
    state.tiles = q(tiles({ sales: { store: part({ valueMinor: 100, orders: 1 }, null), ads: { ...part({ valueMinor: 123400, orders: 3 }, null), decidedThrough: "2026-12-03T00:00:00.000Z", window: { from: "2026-11-28", to: "2026-12-05" }, currency: "USD" }, posts: part(null, null, "No order has been credited to a post yet.") } }));
    state.ga = q(undefined);
    state.credits = q(undefined);
    const html = renderToStaticMarkup(<HomeTiles />);
    expect(html).toContain("$1,234");
    expect(html).toContain("orders to 4 Dec");
    expect(html).toContain("Posts: not available yet. No order has been credited to a post yet.");
  });

  it("an ads part the api cannot credit is Not available yet with its reason, never 0 or a guess", () => {
    state.tiles = q(tiles({ sales: { store: part({ valueMinor: 100, orders: 1 }, null), ads: { ...part(null, null, "No orders in this window have been matched to ads yet."), decidedThrough: "2026-12-03T00:00:00.000Z" }, posts: part(null, null, "x") } }));
    state.ga = q(undefined);
    state.credits = q(undefined);
    const html = renderToStaticMarkup(<HomeTiles />);
    expect(html).toContain("Ads: not available yet. No orders in this window have been matched to ads yet.");
  });

  it("says why a number is missing and never prints 0", () => {
    state.tiles = q(undefined, { isError: true });
    state.ga = q({ connected: false, pending: false, pages: [], lockedPages: 0, configured: false, isPaid: false });
    state.credits = q(undefined, { isError: true });
    const html = renderToStaticMarkup(<HomeTiles />);
    expect(html).toContain("Couldn&#x27;t read sales");
    expect(html).toContain("Couldn&#x27;t read leads");
    expect(html).toContain("Connect Google Analytics to see visits");
    expect(html).toContain("Couldn&#x27;t read Peaks");
    expect(html).not.toContain(">0<");
  });

  it("shows the api's reason when there is no store, and keeps the Leads tile", () => {
    state.tiles = q(tiles({ currency: null, sales: { store: part(null, null, "No store is connected."), ads: { ...part(null, null, "No store is connected."), decidedThrough: "2026-12-03T00:00:00.000Z" }, posts: part(null, null, "x") } }));
    state.ga = q(undefined);
    state.credits = q(undefined);
    const html = renderToStaticMarkup(<HomeTiles />);
    expect(html).toContain("No store is connected.");
    expect(html).toContain("17");
  });
});

describe("SetupCard", () => {
  it("shows N of 5, Done on finished steps and a button on the rest", () => {
    const html = renderToStaticMarkup(<SetupCard steps={setupSteps({ hasStore: true, hasAccounts: true, hasLeadTest: null, hasLimits: false, hasTeam: false })} />);
    expect(html).toContain("2 of 5 done");
    expect(html).toContain(">Done<");
    expect(html).toContain("Open Autonomy");
    expect(html).toContain("Open Team");
    expect(html).toContain("Open Leads");
  });
});
