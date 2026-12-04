import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { setupSteps } from "@/lib/home-overview";

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/overview", useRouter: () => ({ replace: () => {} }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { preferences: { numberFormat: "en-IN" } } }) }));

const q = <T,>(data?: T, o: { isError?: boolean; isPending?: boolean } = {}) => ({ data, isError: !!o.isError, isPending: o.isPending ?? (data === undefined && !o.isError) });
const state = {
  commerce: q<unknown>(),
  work: q<unknown>(),
  ga: q<unknown>(),
  credits: q<unknown>(),
};
vi.mock("@/hooks/use-commerce-summary", () => ({ useCommerceSummary: () => state.commerce }));
vi.mock("@/hooks/use-home-work", () => ({ useHomeWork: () => state.work }));
vi.mock("@/hooks/use-analytics-insights", () => ({ useAnalyticsInsights: () => state.ga }));
vi.mock("@/hooks/use-credits", () => ({ useCreditsBalance: () => state.credits }));

const { HomeTiles } = await import("./home-tiles");
const { SetupCard } = await import("./setup-card");

describe("HomeTiles", () => {
  it("shows the store's sales in the store currency, with the ads and posts split linking to their pillars", () => {
    state.commerce = q({ store: { platform: "shopify", currency: "INR" }, ordersConnected: true, orderDerived: { switchingOn: false, windowDays: 30, gmvMinor: 64200000, orderCount: 418, aovMinor: 1 } });
    state.work = q({ totals: { leads_captured: 17 } });
    state.ga = q({ connected: true, pending: false, funnel: { sessions: 9860 }, period: "28 days", digest: { hasComparison: true, trend: { sessions: { now: 9860, prev: 8800 } } } });
    state.credits = q({ unlimited: false, used: 6580, remaining: 18420, windowStartAt: "2026-12-01T00:00:00Z" });
    const html = renderToStaticMarkup(<HomeTiles />);
    expect(html).toContain("6,42,000");
    expect(html).toContain("418 orders");
    expect(html).toContain('href="/dashboard/growth/working"');
    expect(html).toContain('href="/dashboard/content/results"');
    expect(html).toContain('href="/dashboard/commerce"');
    expect(html).toContain("17");
    expect(html).toContain("9,860");
    expect(html).toContain("6,580");
    expect(html).toContain("18,420 left this month");
  });

  it("says why a number is missing and never prints 0", () => {
    state.commerce = q(undefined, { isError: true });
    state.work = q(undefined, { isError: true });
    state.ga = q({ connected: false, pending: false, pages: [], lockedPages: 0, configured: false, isPaid: false });
    state.credits = q(undefined, { isError: true });
    const html = renderToStaticMarkup(<HomeTiles />);
    expect(html).toContain("Couldn&#x27;t read store sales");
    expect(html).toContain("Couldn&#x27;t read leads");
    expect(html).toContain("Connect Google Analytics to see visits");
    expect(html).toContain("Couldn&#x27;t read Peaks");
    expect(html).not.toContain(">0<");
  });
});

describe("SetupCard", () => {
  it("shows N of 5, Done on finished steps and a button on the rest", () => {
    const html = renderToStaticMarkup(<SetupCard steps={setupSteps({ hasStore: true, hasAccounts: true, hasLimits: false, hasTeam: false })} />);
    expect(html).toContain("2 of 5 done");
    expect(html).toContain(">Done<");
    expect(html).toContain("Open Autonomy");
    expect(html).toContain("Open Team");
    expect(html).toContain("Open Leads");
  });
});
