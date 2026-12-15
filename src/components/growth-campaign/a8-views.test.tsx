import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/** Console phase 3, lane a8: Tracking, creative insights and customer lists show what the api says, and "Not available yet" where it says nothing. */

const h = vi.hoisted(() => ({
  summary: { data: undefined as unknown, isError: false, refetch: () => {} },
  lists: { data: undefined as unknown, isError: false, refetch: () => {} },
  preview: { data: undefined as unknown, isPending: false, mutate: () => {} },
  role: "admin" as string | null,
}));

vi.mock("@/hooks/use-signals", () => ({
  useSignals: () => ({ data: { signals: [] }, isPending: false, isError: false, refetch: () => {} }),
  useSiteTag: () => ({ data: { state: "firing", lastFiredAt: null }, isPending: false, isError: false, refetch: () => {} }),
}));
vi.mock("@/hooks/use-tracking-summary", () => ({ useTrackingSummary: () => h.summary }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDateTime: (s: string) => s, formatCurrency: (n: number) => String(n) }) }));
vi.mock("@/components/growth/measurement-health-panel", () => ({ MeasurementHealthPanel: () => null }));
vi.mock("./signals-panel", () => ({ SignalsPanel: () => null }));
vi.mock("./conversion-setup", () => ({ ConversionSetup: () => "CONVERSION-SETUP-STUB" }));
vi.mock("@/hooks/use-autonomy-page", () => ({ useOrgRole: () => h.role }));
vi.mock("@/hooks/use-customer-lists", () => ({
  useCustomerLists: () => h.lists,
  usePreviewCustomerList: () => h.preview,
  useSendCustomerList: () => ({ mutate: () => {}, isPending: false }),
}));

const { TrackingView } = await import("./tracking-view");
const { CustomerListsCard, sendRefusal } = await import("./customer-lists-card");
const { PlacementPreviews, TiredLine } = await import("./creative-insights-panels");
const { ApiError } = await import("@/lib/api");

describe("TrackingView conversions", () => {
  it("★holds where each channel is told about a purchase (moved here from the old per-channel panels), under Tracking", () => {
    h.summary.data = undefined;
    const html = renderToStaticMarkup(<TrackingView />);
    expect(html).toContain("Send purchases back to your ads");
    expect(html).toContain("CONVERSION-SETUP-STUB");
    expect(html).not.toContain("are set up in");
  });
});

describe("TrackingView", () => {
  it("★shows the api's numbers and, for a part that could not be read, its reason instead of a zero", () => {
    h.summary.data = {
      window: "28d",
      attribution: { available: true, windowDays: 28, total: 100, decided: 40, credited: 30, notPlaced: 10, waiting: 60, creditedByChannel: [{ channel: "meta", count: 30 }], reasons: [{ reason: "no_click_id", count: 10 }] },
      eventsLast24h: { available: false, reason: "Events could not be counted" },
      clickCapture: { available: true, platform: "shopify", state: "none_seen", windowDays: 30, ordersChecked: 12, ordersWithClickId: 0, adsRunning: true },
      tags: { available: true, channels: [{ channel: "meta", status: "working", lastSentAt: null }, { channel: "x", status: "cannot_measure", lastSentAt: null }] },
    };
    const html = renderToStaticMarkup(<TrackingView />);
    expect(html).toContain("of 100 in the last 28 days");
    expect(html).toContain("Instagram and Facebook 30");
    expect(html).toContain("60 more still waiting");
    expect(html).toContain("Events could not be counted");
    expect(html).toContain("The order came with no ad click saved");
    expect(html).toContain("None of 12 orders");
    expect(html).toContain("Cannot be checked");
    expect(html).not.toContain("Not available yet");
  });
  it("while it loads or fails, no number is invented", () => {
    h.summary.data = undefined;
    expect(renderToStaticMarkup(<TrackingView />)).toContain("Loading");
    h.summary.isError = true;
    const html = renderToStaticMarkup(<TrackingView />);
    expect(html).toContain("Could not be read");
    expect(html).not.toMatch(/>0</);
    h.summary.isError = false;
  });
});

describe("creative insights", () => {
  it("a placement that does not fit says why; Getting tired says why frequency is missing", () => {
    const insight = {
      placements: [{ placement: "facebook_feed", label: "Facebook Feed", format: "single_image", shape: "1:1", headline: "Fresh coffee", body: null, description: null, fits: false, issues: ["The headline is 12 characters over"] }],
      tired: { state: "tired" as const, ctrDropPct: 31, frequency: null, frequencyReason: "How often each person saw the ad is not stored yet, so only the fall in clicks is shown.", reason: null },
    };
    const html = renderToStaticMarkup(<><PlacementPreviews insight={insight} /><TiredLine insight={insight} /></>);
    expect(html).toContain("Needs a change");
    expect(html).toContain("12 characters over");
    expect(html).toContain("Getting tired");
    expect(html).toContain("down 31%");
    expect(html).toContain("not stored yet");
  });
});

describe("CustomerListsCard", () => {
  it("shows a channel that is not built with its reason, and what was already sent", () => {
    h.lists.data = {
      lists: [{ id: "1", name: "Last year", platform: "meta", status: "sent", counts: { customers: 10, withEmail: 9, agreed: 5, toSend: 5, truncated: false }, createdAt: "2026-12-01T00:00:00Z" }],
      platforms: [{ platform: "meta", available: true }, { platform: "tiktok", available: false, reason: "TikTok customer lists are not built yet." }],
    };
    const html = renderToStaticMarkup(<CustomerListsCard />);
    expect(html).toContain("Send list to Instagram and Facebook");
    expect(html).toContain("TikTok customer lists are not built yet.");
    expect(html).toContain("Last year");
    expect(html).toContain("hashed");
    expect(html).not.toContain("Meta");
  });
  it("★C5: a viewer sees Check and Send disabled, with the reason; an admin does not", () => {
    h.lists.data = { lists: [], platforms: [{ platform: "meta", available: true }] };
    h.role = "viewer";
    const viewer = renderToStaticMarkup(<CustomerListsCard />);
    expect(viewer).toContain("Only an owner or admin can do this.");
    expect((viewer.match(/disabled=""/g) ?? []).length).toBeGreaterThanOrEqual(2);
    h.role = "admin";
    const admin = renderToStaticMarkup(<CustomerListsCard />);
    expect(admin).not.toContain("Only an owner or admin can do this.");
  });
  it("a refusal is the api's own sentence, else one that says nothing was sent", () => {
    expect(sendRefusal(new ApiError("TERMS_NOT_ACCEPTED", "Accept the terms in your ad account first.", 409))).toBe("Accept the terms in your ad account first.");
    expect(sendRefusal(new Error("x"))).toMatch(/Nothing was sent/);
  });
});
