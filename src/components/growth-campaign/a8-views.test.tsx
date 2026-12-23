import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/** Console phase 3, lane a8: Tracking, creative insights and customer lists show what the api says, and "Not available yet" where it says nothing. */

const h = vi.hoisted(() => ({
  summary: { data: undefined as unknown, isError: false, refetch: () => {} },
  lists: { data: undefined as unknown, isError: false, refetch: () => {} },
  preview: { data: undefined as unknown, isPending: false, mutate: () => {} },
  refresh: { data: undefined as unknown, isPending: false, mutate: () => {} },
  role: "admin" as string | null,
  signals: { signals: [] as unknown[] },
  site: { state: "firing", lastFiredAt: null as string | null },
}));

vi.mock("@/hooks/use-signals", () => ({
  useSignals: () => ({ data: h.signals, isPending: false, isError: false, refetch: () => {} }),
  useSiteTag: () => ({ data: h.site, isPending: false, isError: false, refetch: () => {} }),
}));
vi.mock("@/hooks/use-tracking-summary", () => ({ useTrackingSummary: () => h.summary }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDateTime: (s: string) => s, formatCurrency: (n: number) => String(n) }) }));
vi.mock("@/components/growth/measurement-health-panel", () => ({ MeasurementHealthPanel: () => null }));
vi.mock("./test-order-button", () => ({ TestOrderButton: () => "TEST-ORDER-STUB" }));
vi.mock("./signals-panel", () => ({ SignalsPanel: () => null }));
vi.mock("./conversion-setup", () => ({ ConversionSetup: () => "CONVERSION-SETUP-STUB" }));
vi.mock("@/hooks/use-autonomy-page", () => ({ useOrgRole: () => h.role }));
vi.mock("@/hooks/use-customer-lists", () => ({
  useCustomerLists: () => h.lists,
  usePreviewCustomerList: () => h.preview,
  useSendCustomerList: () => ({ mutate: () => {}, isPending: false }),
  useRefreshCustomerList: () => h.refresh,
}));

const { TrackingView } = await import("./tracking-view");
const { CustomerListsCard, sendRefusal, refreshLines, refreshRefusal } = await import("./customer-lists-card");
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
    expect(html).toContain("Cannot measure X yet");
    // ★One table, the drawn columns, every channel a row.
    for (const col of ["Channel", "On your site", "Sent from your store", "Last event", "Status"]) expect(html).toContain(`>${col}</th>`);
    expect(html).toContain("Peakhour site tag");
    expect(html).toContain("TEST-ORDER-STUB");
    expect(html).toContain("Why 10 orders could not be placed");
    expect(html).not.toContain("Orders sent back to each channel");
    expect(html).not.toContain("Not available yet");
  });
  it("★the LinkedIn row stays when the summary failed, and says the Insight tag's own state (what the tab badge says); the site tag is 'Installed' only once seen", () => {
    h.summary.data = undefined;
    h.summary.isError = true;
    h.signals = { signals: [{ provider: "linkedin_insight", state: "never_fired", verification: null }] };
    h.site = { state: "never_fired", lastFiredAt: null };
    const html = renderToStaticMarkup(<TrackingView />);
    expect(html).toContain("LinkedIn");
    expect(html).toContain("Insight tag, not seen yet");
    expect(html).toContain("Never seen");
    // The row was made up, so what the store sends back was not read: never "No orders sent yet".
    expect(html).toContain("Could not be read");
    expect(html).not.toContain("No orders sent yet");
    expect(html).not.toContain("Installed");
    h.site = { state: "firing", lastFiredAt: null };
    expect(renderToStaticMarkup(<TrackingView />)).toContain("Installed");
    h.summary.isError = false;
    h.signals = { signals: [] };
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
      placements: [{ placement: "facebook_feed", label: "Facebook Feed", format: "single_image", shape: "1:1", headline: "Fresh coffee", body: null, description: null, fits: false, apps: ["facebook"], issues: ["The headline is 12 characters over"] }],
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
  it("GH-C: Refresh now is a button for an admin, off with the reason for a viewer, and its result lists every channel", () => {
    h.lists.data = { lists: [], platforms: [{ platform: "meta", available: true }] };
    h.role = "admin";
    expect(renderToStaticMarkup(<CustomerListsCard />)).toMatch(/data-testid="refresh-now"(?![^>]*disabled)/);
    h.role = "viewer";
    expect(renderToStaticMarkup(<CustomerListsCard />)).toMatch(/<button[^>]*disabled=""[^>]*data-testid="refresh-now"|<button[^>]*data-testid="refresh-now"[^>]*disabled=""/);
    h.role = "admin";
    h.refresh.data = { source: "store", channels: [{ platform: "meta", supported: true, status: "refreshed", created: false, added: 3, removed: 1, total: 40, excludedForConsent: 6 }, { platform: "linkedin", supported: false, reason: "Not built yet." }] };
    const html = renderToStaticMarkup(<CustomerListsCard />);
    expect(html).toContain('data-testid="refresh-result"');
    expect(html).toContain("40 customers on it (3 added, 1 removed)");
    expect(html).toContain("not available yet. Not built yet.");
    h.refresh.data = undefined;
  });
  it("GH-C: a failed refresh says some channels may already have been updated, or uses the api's own sentence; one customer is singular", () => {
    expect(refreshRefusal(new Error("x"))).toBe("We could not refresh the list. Some channels may already have been updated.");
    expect(refreshRefusal(new ApiError("RATE_LIMITED", "A list was just refreshed. Give it a minute.", 429))).toBe("A list was just refreshed. Give it a minute.");
    const one = refreshLines({ source: "store", channels: [{ platform: "meta", supported: true, status: "refreshed", created: true, added: 1, removed: 0, total: 1, excludedForConsent: 0 }] })[0];
    expect(one).toContain("1 customer on it");
    expect(refreshLines({ source: "store", channels: [{ platform: "meta", supported: true, status: "refreshed", created: false, added: 0, removed: 0, total: 2, excludedForConsent: 0 }] })[0]).toContain("2 customers on it");
  });
  it("GH-C: each refresh status is said in words; a channel that cannot take a list is never dropped", () => {
    const one = (c: unknown) => refreshLines({ source: "store", channels: [c as never] })[0];
    expect(one({ platform: "meta", supported: true, status: "emptied", removed: 9, excludedForConsent: 9 })).toMatch(/nobody agrees/);
    expect(one({ platform: "meta", supported: true, status: "nothing_to_send", excludedForConsent: 0 })).toMatch(/nothing was sent/);
    expect(one({ platform: "meta", supported: true, status: "busy", reason: "x" })).toMatch(/another refresh is running/);
    expect(one({ platform: "meta", supported: true, status: "no_ad_account", reason: "Connect an ad account." })).toMatch(/not refreshed. Connect an ad account./);
    expect(one({ platform: "meta", supported: true, status: "not_recorded", added: 0, removed: 0, total: 1, excludedForConsent: 0, reason: "r" })).toMatch(/could not be saved/);
    expect(refreshLines({ source: "none", reason: "No store is connected.", channels: [] })).toEqual(["No store is connected."]);
  });
  it("a refusal is the api's own sentence, else one that says nothing was sent", () => {
    expect(sendRefusal(new ApiError("TERMS_NOT_ACCEPTED", "Accept the terms in your ad account first.", 409))).toBe("Accept the terms in your ad account first.");
    expect(sendRefusal(new Error("x"))).toMatch(/Nothing was sent/);
  });
});
