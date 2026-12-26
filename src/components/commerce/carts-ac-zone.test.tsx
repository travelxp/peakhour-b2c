import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { WaOverview } from "@/lib/wa-marketing";

// ★ EVERY TIME ON THE AC SCREENS IS IN THE BUSINESS'S ZONE, never the person's saved one (review round 2). The REAL useLocale runs here; only its two providers are replaced:
// the business is in New York, the person's own preference says Kolkata. 18:00 UTC is 1:00 pm in New York and 11:30 pm in Kolkata.
vi.mock("@/providers/business-zone-provider", () => ({ useBusinessZoneState: () => ({ status: "ready", zone: "America/New_York", unset: false }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { preferences: { timezone: "Asia/Kolkata", dateLocale: "en-US" } }, org: null, orgs: [], business: null }) }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useCartDryRun: () => ({ isPending: false, isError: false, data: { checkouts: [{ leftAt: "2026-12-23T18:00:00Z", totalMinor: 5000, currency: "USD", phoneMask: null, verdict: "remind_at", at: "2026-12-23T19:00:00Z", firstTime: false }] } }),
  useSendCartTest: () => ({ mutate: vi.fn(), isPending: false, isError: false, isSuccess: false, error: null }),
  useSaveWaSettings: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
  useCartPreview: () => ({ isPending: true }),
  useCartOptions: () => ({ isPending: true }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { DryRunCard } = await import("./carts-ac-parts");
const { SetupView } = await import("./carts-setup");

describe("the AC screens use the business zone", () => {
  it("dry-run times", () => {
    const out = renderToStaticMarkup(<DryRunCard />);
    expect(out).toContain("1:00");
    expect(out).toContain("2:00"); // Remind at 2:00 pm New York (19:00 UTC)
    expect(out).not.toContain("11:30");
    expect(out).not.toContain("12:30 AM");
  });
  it("Sent at (the last test) and Last seen (Shopify consent)", () => {
    const data = {
      supported: true,
      stopped: false,
      settings: { cartRecovery: { enabled: true, delayMinutes: 60, secondReminder: true }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } },
      recovery: { ready: "ready", counts: { watching: 0, reminded: 0, recovered: 0 }, recoveredRevenue: [], windowDays: 30, test: { lastAt: "2026-12-23T18:00:00Z", status: "read", phoneMask: "•••2345" }, shopifyOptIn: { seen: true, lastAt: "2026-12-23T18:00:00Z" } },
      ratesAsOf: "2026-12-23",
      currency: "USD",
    } as unknown as WaOverview;
    const out = renderToStaticMarkup(<SetupView data={data} onRecheck={() => {}} />);
    expect(out).toMatch(/Sent at [^<]*1:00/);
    expect(out).toMatch(/Last seen [^<]*1:00/);
    expect(out).not.toContain("11:30");
  });
});
