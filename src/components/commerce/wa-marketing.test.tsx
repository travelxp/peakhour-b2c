import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Broadcast, WaOverview } from "@/lib/wa-marketing";

// The views are pure given their data; the hook module is replaced so nothing here reaches the api or the auth provider.
const optionsState: { value: unknown } = { value: { isPending: false, isError: false, data: { offers: [{ campaignId: "c1", title: "Winter 10", depthPercent: 10, endsAt: "2027-01-01", allowed: true, why: null }], zone: "Asia/Kolkata", selected: null } } };
const detailState: { value: unknown } = { value: { isPending: true, isError: false, data: undefined } };
const save = { mutate: vi.fn(), isPending: false, isError: false, isSuccess: false, error: null };
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }] }) }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => save,
  useWaOverview: () => ({}),
  useWaFunnel: () => ({ isError: false, data: undefined, refetch: vi.fn() }),
  useBroadcasts: () => ({}),
  useCartList: () => ({ isPending: true }),
  useCartOptions: () => optionsState.value,
  useCartPreview: () => ({ isPending: true }),
  useCancelBroadcast: () => ({}),
  useCreateBroadcast: () => ({}),
  usePreviewBroadcast: () => ({}),
  useWaProducts: () => ({}),
  useWaTemplates: () => ({}),
  useSendCartTest: () => ({ mutate: vi.fn(), isPending: false, isError: false, isSuccess: false, error: null }),
  useCartDryRun: () => ({ isPending: true }),
}));
// The cart reminders view reads the window and the weekly detail; here the detail is "still loading" so the static markup holds only what this test is about.
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZoneState: () => ({ zone: "Asia/Kolkata", ready: true, failed: false, unset: false, retry: () => {} }) }));
vi.mock("@/providers/business-zone-provider", () => ({ useBusinessZoneState: () => ({ zone: "Asia/Kolkata", status: "ready", unset: false, retry: () => {} }), PickZonePrompt: () => null }));
vi.mock("@/hooks/use-commerce-console", () => ({
  useCartsDetail: () => detailState.value,
  useDeletePromoDraft: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
  usePromoDrafts: () => ({ data: [], isError: false }),
  useRewritePromo: () => ({}),
  useSavePromoDraft: () => ({}),
  useSendPromoTest: () => ({}),
}));
vi.mock("@/components/console/window-picker", () => ({
  useWindow: () => ({ compare: true, window: "28d", days: 28, from: "2026-11-07", to: "2026-12-04", compareLabel: "vs the 28 days before" }),
}));
// an api without the every-checkout route: the page keeps the old Carts card, which these tests read (the new card has carts-all.test.tsx)
vi.mock("@/hooks/use-carts-all", () => ({ useAllCarts: () => ({ data: undefined, isPending: false, isError: true, error: { status: 404, code: "NOT_FOUND", message: "Route not found" }, refetch: () => {} }) }));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => undefined }));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({
    formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-US", o).format(n),
    formatDate: (d: string, o?: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(new Date(d)),
    formatDateTime: (d: string) => d,
  }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { WinBackView } = await import("./win-back");
const { BroadcastRow } = await import("./broadcasts");

const overview = (over: Partial<WaOverview> = {}, ready: WaOverview["recovery"]["ready"] = "ready"): WaOverview => ({
  supported: true,
  stopped: false,
  settings: { cartRecovery: { enabled: false, delayMinutes: 60, secondReminder: false, sendWindow: { startHour: 9, endHour: 21 }, secondOfferCampaignId: null, enabledAt: null }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } },
  recovery: { ready, counts: { watching: 2, reminded: 5, recovered: 1 }, recoveredRevenue: [{ currency: "INR", minor: 149900 }], windowDays: 30 },
  ratesAsOf: "2026-11-03",
  currency: "INR",
  ...over,
});

describe("Win back carts", () => {
  it("is OFF by default and offers the second-reminder offer and quiet hours", () => {
    const out = renderToStaticMarkup(<WinBackView data={overview()} />);
    expect(out).toMatch(/role="switch" aria-checked="false"[^>]*id="wb-enabled"/);
    expect(out).toContain("Off until you turn them on.");
    expect(out).toContain("Offer in the second reminder");
    expect(out).toContain("Quiet hours");
    expect(out).toContain("A reminder that comes due then goes out when they end");
    expect(out).toContain('href="/dashboard/commerce/promos"');
    expect(out).not.toContain("role=\"status\" data-tone");
  });

  it("shows Meta's approval as a wait, with the reason nothing is sent", () => {
    const out = renderToStaticMarkup(<WinBackView data={overview({}, "template_not_approved")} />);
    expect(out).toContain("Waiting for Meta to approve the reminder message");
    expect(out).toContain('data-tone="info"');
  });

  it("shows the emergency stop above everything", () => {
    const out = renderToStaticMarkup(<WinBackView data={overview({ stopped: true })} />);
    expect(out).toContain("Your emergency stop is on");
  });

  it("the offer is disabled while the second reminder is off, and says why", () => {
    const out = renderToStaticMarkup(<WinBackView data={overview()} />);
    expect(out).toMatch(/<select id="wb-offer"[^>]*disabled/);
    expect(out).toContain("Turn on the second reminder to add an offer.");
  });

  it("shows On since from the stamped date", () => {
    const d = overview();
    d.settings.cartRecovery = { ...d.settings.cartRecovery, enabled: true, enabledAt: "2026-11-12T08:00:00.000Z" };
    expect(renderToStaticMarkup(<WinBackView data={d} />)).toContain("On since 12 Nov");
  });

  it("while the weekly detail loads, the tiles are a loading state and not zeros", () => {
    const out = renderToStaticMarkup(<WinBackView data={overview()} />);
    expect(out).not.toContain("Carts recovered");
  });

  const tiles = (n: number) => ({ watched: n, reminded: n, recovered: 1, recoveredByCurrency: [{ currency: "INR", minor: 149900 }] });
  const detail = (over: Record<string, unknown> = {}) => ({
    isPending: false,
    isError: false,
    data: { weeks: [], priorWeeks: [], weekStarts: [], priorWeekStarts: [], priorOfWeek: [], byReminder: [], tiles: { current: tiles(40), prior: tiles(20) }, fees: null, insights: [], timeZone: "Asia/Kolkata", coverage: { current: true, prior: true, keptDays: 60, keptSince: "2026-10-23" }, partial: false, ...over },
  });
  const render = (d: unknown, data = overview()) => {
    detailState.value = d;
    const out = renderToStaticMarkup(<WinBackView data={data} />);
    detailState.value = { isPending: true, isError: false, data: undefined };
    return out;
  };

  it("when the api's read hit its cap, the tiles say the figures are a floor, show no change and the count is a floor; a whole read shows the change against the real compare label", () => {
    const whole = render(detail());
    expect(whole).toContain("vs the 28 days before");
    expect(whole).toContain("40 in this window");
    expect(whole).not.toContain("at least 40");
    const cut = render(detail({ partial: true }));
    expect(cut).toContain("newest carts");
    expect(cut).not.toContain("vs the 28 days before");
    expect(cut).toContain("at least 40 in this window");
  });

  it("no prior line on a partial read, and a drop to nothing still draws against the prior", () => {
    const weeks = [{ weekStart: "2026-11-30", currency: "INR", carts: 2, minor: 90000 }];
    const base = { weekStarts: ["2026-11-30"], priorWeekStarts: ["2026-11-02"], priorOfWeek: ["2026-11-02"] };
    const prior = render(detail({ ...base, weeks: [], priorWeeks: [{ ...weeks[0]!, weekStart: "2026-11-02" }] }));
    expect(prior).toContain("dashed: prior 28 days");
    expect(prior).not.toContain("No cart was recovered");
    const cut = render(detail({ ...base, partial: true, weeks, priorWeeks: [] }));
    expect(cut).not.toContain("dashed: prior");
  });

  it("recovered tile: no change at zero, through the number formatter", () => {
    const same = render(detail({ tiles: { current: tiles(40), prior: tiles(20) } }));
    expect(same).toContain("no change");
    const more = render(detail({ tiles: { current: { ...tiles(40), recovered: 1234 }, prior: tiles(20) } }));
    expect(more).toContain("1,233");
  });

  it("an older api (no hours, no offer, no tiles, no coverage) renders without throwing", () => {
    const d = overview();
    d.settings.cartRecovery = { enabled: true, delayMinutes: 60, secondReminder: false };
    const out = render({ isPending: false, isError: false, data: { weeks: [], byReminder: [] } }, d);
    expect(out).toContain("Reminder settings");
    expect(out).toContain("not available from this version");
    expect(out).toContain("No quiet hours set");
  });

  it("a store with no quiet hours says so and offers to set them; one with hours shows the two selects", () => {
    const none = overview();
    none.settings.cartRecovery = { enabled: true, delayMinutes: 60, secondReminder: false, sendWindow: null };
    const noneOut = render(detail(), none);
    expect(noneOut).toContain("No quiet hours set");
    expect(noneOut).toContain("Set quiet hours");
    expect(noneOut).toContain("Reminders go out at any hour");
    expect(noneOut).not.toContain('aria-label="Quiet hours start"');
    const set = render(detail());
    expect(set).toContain('aria-label="Quiet hours start"');
    expect(set).not.toContain("No quiet hours set");
  });

  it("★quiet hours say they follow the shopper's time, and the store's only when the shopper cannot be placed", () => {
    const text = (out: string) => out.replace(/&#x27;/g, "'");
    expect(text(render(detail()))).toContain("in the shopper's local time. When Peakhour cannot tell where a shopper is, it uses your store's time (Asia/Kolkata)");
    const before = optionsState.value;
    optionsState.value = { isPending: false, isError: false, data: { offers: [], zone: null, selected: null } };
    let out = "";
    try {
      out = text(render(detail()));
    } finally {
      optionsState.value = before;
    }
    expect(out).toContain("in the shopper's local time. Peakhour does not know your store's time zone");
    expect(out).not.toContain("quiet hours cannot be applied");
  });

  it("On since is the date in the store's zone through the locale helper", () => {
    const d = overview();
    d.settings.cartRecovery = { ...d.settings.cartRecovery, enabled: true, enabledAt: "2026-11-11T20:00:00.000Z" };
    // 20:00 UTC is already the 12th in India
    expect(render(detail(), d)).toContain("On since 12 Nov");
  });

  it("a saved offer outside the shown list is always an option, in every read state; only the api's answer about that same offer names it or marks it not running", () => {
    const d = overview();
    d.settings.cartRecovery = { ...d.settings.cartRecovery, secondReminder: true, secondOfferCampaignId: "far" };
    // the api's real shape for a stopped selected offer: id, title, depth, ok false, why
    const withSelected = (ok: boolean, why: string | null, id = "far") => ({ isPending: false, isError: false, data: { offers: [], zone: "Asia/Kolkata", selected: ok ? { campaignId: id, title: "Far offer", depthPercent: 12, ok, why } : { campaignId: id, title: "Far offer", depthPercent: 12, ok: false, why } } });
    const html = (v: unknown) => {
      optionsState.value = v;
      const out = renderToStaticMarkup(<WinBackView data={d} />);
      optionsState.value = { isPending: false, isError: false, data: { offers: [{ campaignId: "c1", title: "Winter 10", depthPercent: 10, endsAt: "2027-01-01", allowed: true, why: null }], zone: "Asia/Kolkata", selected: null } };
      return out;
    };
    const running = html(withSelected(true, null));
    const ended = html(withSelected(false, "It ended on 2 Dec."));
    const loading = html({ isPending: true, isError: false, data: undefined });
    const failed = html({ isPending: false, isError: true, data: undefined, refetch: vi.fn() });
    const nullSel = html({ isPending: false, isError: false, data: { offers: [], zone: "Asia/Kolkata", selected: null } });
    const other = html(withSelected(false, "It ended.", "different"));
    expect(running).toContain("Far offer, 12% off");
    expect(running).not.toContain("(not running)");
    expect(ended).toContain("Far offer, 12% off (not running)");
    expect(ended).toContain("It ended on 2 Dec.");
    for (const out of [loading, failed, nullSel, other]) {
      expect(out).toContain('<option value="far"');
      expect(out).toContain("Saved offer");
      expect(out).not.toContain("(not running)");
      expect(out).not.toContain("Far offer");
    }
  });

  it("a zone the browser cannot read does not crash On since, and the date is not cut in the wrong zone", () => {
    const d = overview();
    d.settings.cartRecovery = { ...d.settings.cartRecovery, enabled: true, enabledAt: "2026-11-11T20:00:00.000Z" };
    optionsState.value = { isPending: false, isError: false, data: { offers: [], zone: "Not/AZone", selected: null } };
    let out = "";
    try {
      out = render(detail(), d);
    } finally {
      optionsState.value = { isPending: false, isError: false, data: { offers: [{ campaignId: "c1", title: "Winter 10", depthPercent: 10, endsAt: "2027-01-01", allowed: true, why: null }], zone: "Asia/Kolkata", selected: null } };
    }
    expect(out).toContain("On since 11 Nov");
  });

  it("quiet hours can be turned off: the control is there when hours are set, not when none are", () => {
    const set = render(detail());
    expect(set).toContain("Turn off quiet hours");
    const none = overview();
    none.settings.cartRecovery = { ...none.settings.cartRecovery, sendWindow: null };
    expect(render(detail(), none)).not.toContain("Turn off quiet hours");
  });

  it("the weekly chart draws and totals from the weeks when an older api sent no list of week starts, and the note names only the current weeks' other currencies", () => {
    const weeks = [{ weekStart: "2026-11-30", currency: "INR", carts: 2, minor: 90000 }, { weekStart: "2026-11-30", currency: "USD", carts: 1, minor: 100 }];
    const out = render(detail({ weeks, weekStarts: [], priorWeeks: [{ weekStart: "2026-11-02", currency: "GBP", carts: 1, minor: 50 }], priorWeekStarts: ["2026-11-02"], priorOfWeek: [] }));
    expect(out).not.toContain("No cart was recovered");
    expect(out).toContain("₹900.00 in total");
    expect(out).toContain("Sales in USD are not added in.");
    expect(out).not.toContain("GBP");
  });

  it("a failed detail read is an error with Try again, never None yet", () => {
    detailState.value = { isPending: false, isError: true, data: undefined, refetch: vi.fn() };
    const out = renderToStaticMarkup(<WinBackView data={overview()} />);
    detailState.value = { isPending: true, isError: false, data: undefined };
    expect(out).toContain("Try again");
    expect(out).not.toContain("None yet");
  });

  it("with a detail, the tiles carry the window's numbers and What changed lists the insights", () => {
    const t = (n: number) => ({ watched: n, reminded: n, recovered: 1, recoveredByCurrency: [{ currency: "INR", minor: 149900 }] });
    detailState.value = {
      isPending: false,
      isError: false,
      data: {
        weeks: [],
        priorWeeks: [],
        weekStarts: [],
        priorWeekStarts: [],
        priorOfWeek: [],
        byReminder: [{ step: 1, sent: 10, read: 5, readRate: 0.5, cartsBack: 1, salesByCurrency: [{ currency: "INR", minor: 149900 }] }],
        tiles: { current: t(40), prior: t(20) },
        fees: { currency: "INR", totalMinor: 1200 },
        insights: [{ key: "evening", text: "Evening reminders are read more." }],
        timeZone: "Asia/Kolkata",
        coverage: { current: true, prior: true, keptDays: 60, keptSince: "2026-10-23" },
        partial: false,
      },
    };
    const out = renderToStaticMarkup(<WinBackView data={overview()} />);
    detailState.value = { isPending: true, isError: false, data: undefined };
    expect(out).toContain("Orders after a reminder");
    expect(out).toContain("1,499.00");
    expect(out).toContain("Evening reminders are read more.");
    expect(out).toContain("billed by Meta");
    expect(out).toContain("1 hour after");
  });
});

const row = (over: Partial<Broadcast> = {}): Broadcast => ({
  id: "b1",
  name: "Diwali",
  templateName: "diwali",
  message: "Hi, Acme here. 10% off",
  audience: { kind: "all_opted_in" },
  audienceSize: 120,
  estimate: { currency: "INR", totalMinor: 9480 },
  status: "scheduled",
  scheduledFor: "2026-11-05T10:00:00.000Z",
  startedAt: null,
  finishedAt: null,
  counts: { queued: 120, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, skipped: 0, attributedOrders: 0, attributedMinor: 0 },
  canCancel: true,
  ...over,
});

describe("a broadcast row", () => {
  it("a scheduled one can be cancelled", () => {
    const out = renderToStaticMarkup(<BroadcastRow b={row()} currency="INR" onCancel={() => undefined} />);
    expect(out).toContain("Scheduled");
    expect(out).toContain("Cancel promo");
    expect(out).toContain("120 shoppers");
  });

  it("one that has started cannot be undone, and says so instead of offering Cancel", () => {
    const out = renderToStaticMarkup(
      <BroadcastRow
        b={row({ status: "sending", canCancel: false, counts: { queued: 20, sent: 100, delivered: 90, read: 40, replied: 3, failed: 0, skipped: 0, attributedOrders: 2, attributedMinor: 250000 } })}
        currency="INR"
        onCancel={() => undefined}
      />,
    );
    expect(out).not.toContain("Cancel promo");
    expect(out).toContain("cannot be cancelled or undone");
    expect(out).toContain("90 (90%)");
    expect(out).toContain("20 still waiting");
    expect(out).toContain("2,500.00");
    expect(out).toMatch(/not proof the message caused it/);
  });

  it("shows attributed revenue in the STORE's currency, with or without a cost estimate", () => {
    const counts = { queued: 0, sent: 10, delivered: 10, read: 5, replied: 1, failed: 0, skipped: 0, attributedOrders: 1, attributedMinor: 12000 };
    const out = renderToStaticMarkup(<BroadcastRow b={row({ status: "sent", canCancel: false, estimate: null, counts })} currency="AED" onCancel={() => undefined} />);
    expect(out).toContain("120.00");
    expect(out).toMatch(/AED|\u062F\.\u0625/);
    expect(out).not.toContain("\u20B9");
  });

  it("a cancelled one shows no results", () => {
    const out = renderToStaticMarkup(<BroadcastRow b={row({ status: "cancelled", canCancel: false })} currency="INR" onCancel={() => undefined} />);
    expect(out).toContain("Cancelled");
    expect(out).not.toContain("Delivered");
  });
});

describe("review round 1: the funnel tiles and the readiness banner", () => {
  const t = (n: number) => ({ watched: n, reminded: n, recovered: 1, recoveredByCurrency: [{ currency: "INR", minor: 149900 }] });
  const withDetail = <T,>(run: () => T): T => {
    detailState.value = { isPending: false, isError: false, data: { weeks: [], priorWeeks: [], weekStarts: [], priorWeekStarts: [], priorOfWeek: [], byReminder: [], tiles: { current: t(40), prior: t(20) }, fees: null, insights: [], timeZone: "Asia/Kolkata", coverage: { current: true, prior: true, keptDays: 60, keptSince: "2026-10-23" }, partial: false } };
    try {
      return run();
    } finally {
      detailState.value = { isPending: true, isError: false, data: undefined };
    }
  };
  const funnel = { windowDays: 7, abandoned: 100, reminded: 40, orderedAfterReminder: 8, orderedWithoutReminder: 10, excluded: { held_quiet_hours: 5, over_cap: 3, send_failed: 2, covered_by_cart_button: 1, not_opted_in: 30 }, valueLeft: [], prior: { abandoned: 80, reminded: 30 } };
  const ov = (extras: Record<string, unknown>, enabled = true, ready: WaOverview["recovery"]["ready"] = "ready") => {
    const base = overview({}, ready);
    return { ...base, settings: { ...base.settings, cartRecovery: { ...base.settings.cartRecovery, enabled } }, recovery: { ...base.recovery, ...extras } } as WaOverview;
  };
  it("labels the funnel tiles with the funnel's window, never the page's, and says so when the page differs", () => {
    const out = withDetail(() => renderToStaticMarkup(<WinBackView data={ov({ funnel })} />));
    expect(out).toContain("last 7 days");
    expect(out).toContain("vs the 7 days before");
    expect(out).toContain("Checkout counts: last 7 days");
    expect(out).toContain("Could get a reminder");
  });
  it("could get a reminder counts everyone with a phone and consent (40+5+3+2+1)", () => {
    const out = withDetail(() => renderToStaticMarkup(<WinBackView data={ov({ funnel })} />));
    expect(out).toMatch(/Could get a reminder<\/span><span[^>]*>51</);
  });
  it("orders after a reminder takes both figures from the funnel: 8 of 40 reminded", () => {
    const out = withDetail(() => renderToStaticMarkup(<WinBackView data={ov({ funnel })} />));
    expect(out).toMatch(/Orders after a reminder<\/span><span[^>]*>8</);
    expect(out).toContain("20% of reminded");
  });
  it("the could-get change comes from a full prior, computed the same way; a prior without a breakdown shows no change", () => {
    const prior = { abandoned: 80, reminded: 30, orderedAfterReminder: 2, orderedWithoutReminder: 5, excluded: { held_quiet_hours: 4, over_cap: 1, covered_by_cart_button: 2 }, valueLeft: [] };
    const full = withDetail(() => renderToStaticMarkup(<WinBackView data={ov({ funnel: { ...funnel, prior } })} />));
    // now 51, before 37: up 14 against the 7 days before
    expect(full).toMatch(/Could get a reminder[\s\S]*?14/);
    const thin = withDetail(() => renderToStaticMarkup(<WinBackView data={ov({ funnel: { ...funnel, prior: { abandoned: 80, reminded: 30 } } })} />));
    expect(thin).not.toMatch(/Could get a reminder<\/span><span[^>]*>51<\/span><span[^>]*data-tone/);
  });
  it("an older api (funnel absent) keeps Carts watched and Reminders sent", () => {
    const out = withDetail(() => renderToStaticMarkup(<WinBackView data={ov({})} />));
    expect(out).toContain("Carts watched");
    expect(out).toContain("Reminders sent");
    expect(out).not.toContain("Checkouts left");
  });
  it("reminders off: the funnel tiles say counts start when reminders are on, with no figures", () => {
    const out = withDetail(() => renderToStaticMarkup(<WinBackView data={ov({ funnel }, false)} />));
    expect(out).toContain("Counts start when reminders are on");
    expect(out).not.toMatch(/Checkouts left<\/span><span[^>]*>100</);
  });
  it("a funnel that could not be read says so, never zero", () => {
    const out = withDetail(() => renderToStaticMarkup(<WinBackView data={ov({ funnel: null })} />));
    expect(out).toContain("Could not be read");
    expect(out).not.toMatch(/Checkouts left<\/span><span[^>]*>0</);
  });
  it("ready unknown is a failed read with its own banner and Try again, not 'Connect WhatsApp'", () => {
    const out = renderToStaticMarkup(<WinBackView data={ov({}, true, "unknown")} />);
    expect(out).toContain("We couldn&#x27;t check WhatsApp");
    expect(out).toContain("Try again");
    expect(out).not.toContain("Connect WhatsApp first");
  });
});
