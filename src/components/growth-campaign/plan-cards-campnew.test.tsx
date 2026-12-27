import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1", currency: "INR" }, orgs: [{ _id: "o1", role: "owner" }] }) }));

const insightItems = vi.hoisted(() => ({ current: {} as Record<string, unknown>, failed: false }));
vi.mock("@/hooks/use-creative-insights", () => ({ useCreativeInsights: () => ({ items: insightItems.current, isError: insightItems.failed, refetch: () => {} }) }));

const { GoalCard, BudgetCard, LandCard, OfferCard, WhereCard, WhoCard, AdsCard, adPlatformName, describeSet, placesWords } = await import("./plan-sections");
const { draftPlan } = await import("@/lib/api/campaign-plan");

const plan = draftPlan({ goal: "orders", text: "Sell hampers", budget: 30000 }, { id: "p", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "connected", linkedin: "connected" } as never });
const money = (n: number) => `Rs ${n}`;
const guard = (data: unknown) => ({ data, isPending: false, isError: false, refetch: () => {} }) as never;
const p = (title: string, over = {}) => ({ id: title, title, daysOfCover: 10, inStock: true, stockKnown: true, unitsSold: 30, atRisk: false, ...over });
const cover = (products: unknown[], over = {}) => ({ data: { thresholdDays: 5, guardOn: true, products, missing: [] }, isPending: false, isError: false, hasProducts: products.length > 0, refetch: () => {}, ...over }) as never;

describe("Goal card: the aim, the most, and the products", () => {
  const g = guard({ limitPerOrder: 612, aimPerOrder: 459, currency: "INR", basis: { windowDays: 30, orders: 20, revenue: 43600, margin: 12240, uncostedShare: 0, averageOrder: 2180, costPerOrder: 1568 } });
  it("says what to aim for and the most, with the average order it came from", () => {
    const h = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={g} money={money} />);
    expect(h).toContain("Aim for Rs 459 an order.");
    expect(h).toContain("The most you can pay is Rs 612");
    expect(h).toContain("on an average order of Rs 2180");
    expect(h).toContain("Payment fees are not taken off");
    expect(h).toContain("Delivery cost is not recorded on your orders");
  });
  it("★says a channel above the limit is cut back, for a plan whose result is an order, and for no other goal", () => {
    const h = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={g} money={money} />);
    expect(h).toContain("cuts its daily budget back a step each week");
    const other = { ...plan, brief: { ...plan.brief, goal: "awareness" as const } };
    expect(renderToStaticMarkup(<GoalCard plan={other} update={() => {}} guard={g} money={money} />)).not.toMatch(/cuts its daily budget back/);
  });
  it("★the cut-back line is shown whether or not the weekly move between channels is on (the cut is profit protection)", () => {
    const off = { ...plan, rebalance: false };
    expect(renderToStaticMarkup(<GoalCard plan={off} update={() => {}} guard={g} money={money} />)).toContain("cuts its daily budget back a step each week");
    const winBack = { ...plan, rebalance: false, brief: { ...plan.brief, goal: "win_back" as const } };
    expect(renderToStaticMarkup(<GoalCard plan={winBack} update={() => {}} guard={g} money={money} />)).toContain("cuts its daily budget back");
  });
  it("★round 9 (A11): what is and is not taken off is said even when the answer carries no basis figures", () => {
    const h = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={guard({ limitPerOrder: 500, aimPerOrder: 375, currency: "INR" })} money={money} />);
    expect(h).toContain("Delivery cost is not recorded on your orders");
  });
  it("★a payment fee the merchant set is taken off and named; one not set says it is not taken off", () => {
    const withFee = guard({ limitPerOrder: 500, aimPerOrder: 375, currency: "INR", basis: { windowDays: 30, orders: 20, revenue: 43600, margin: 10000, uncostedShare: 0, averageOrder: 2180, costPerOrder: 1568, paymentFeePct: 2 } });
    const h = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={withFee} money={money} />);
    // ★the fee is named ONCE (in the note), not also in the limit sentence
    expect(h).not.toContain("your payment processor keeps");
    expect(h.match(/2% payment fee/g) ?? []).toHaveLength(1);
    expect(h).toContain("The 2% payment fee is taken off.");
  });
  it("names the plan's products in the goal line, and falls back to the sentence without them", () => {
    const named = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={g} money={money} cover={cover([p("Festive hamper"), p("Corporate box")])} />);
    expect(named).toContain("More orders of Festive hamper and Corporate box");
    // ★for a goal that is not an order, the products are not named: the brief is
    const visits = { ...plan, brief: { ...plan.brief, goal: "visits" as const } };
    const v = renderToStaticMarkup(<GoalCard plan={visits} update={() => {}} guard={g} money={money} cover={cover([p("Festive hamper")])} />);
    expect(v).not.toContain("Festive hamper");
    expect(v).toContain("Sell hampers");
    const none = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={g} money={money} cover={cover([])} />);
    expect(none).toContain("More orders: Sell hampers");
  });
});

describe("Budget card: stock today", () => {
  const upd = () => {};
  it("says the days of stock each product has today", () => {
    const h = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("Festive hamper", { daysOfCover: 41 }), p("Corporate box", { daysOfCover: 26 })])} />);
    expect(h).toContain("Today: 26 days of Corporate box, 41 of Festive hamper.");
  });
  it("★a warning, not a tick, when a product is out of stock, not counted or gone from the catalog", () => {
    const clean = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("A")])} />);
    const out = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("A"), p("B", { inStock: false, atRisk: true })])} />);
    const unknown = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("A", { stockKnown: false })])} />);
    const gone = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={{ ...(cover([p("A")]) as object), data: { thresholdDays: 5, guardOn: true, products: [p("A")], missing: ["x"] } } as never} />);
    const warns = (h: string) => (h.match(/text-warning/g) ?? []).length;
    expect(warns(out)).toBeGreaterThan(warns(clean));
    // ★stock the store does not count is not trouble (the api's atRisk skips it), so it is no warning
    expect(warns(unknown)).toBe(warns(clean));
    expect(warns(gone)).toBeGreaterThan(warns(clean));
  });
  it("★a product the api says is at risk is a warning (the page keeps no days rule of its own), and the note says 'fewer than N days'", () => {
    const warns = (h: string) => (h.match(/text-warning/g) ?? []).length;
    const clean = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("A", { daysOfCover: 20 })])} />);
    const risky = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("A", { daysOfCover: 4, atRisk: true })])} />);
    expect(warns(risky)).toBeGreaterThan(warns(clean));
    // the same days with the api saying no is no warning
    const calm = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("A", { daysOfCover: 4, atRisk: false })])} />);
    expect(warns(calm)).toBe(warns(clean));
    expect(clean).toContain("Peakhour checks stock every day and pauses this campaign when a product has fewer than 5 days of stock left. It pauses; it does not end the campaign, and you can undo it.");
  });
  it("★the goal line names the products from this plan's own stock read; none chosen or a failed read names nothing; the kept answer of a re-read is shown DIMMED and marked, never blanked", () => {
    const g = (c: unknown) => renderToStaticMarkup(<GoalCard plan={{ ...plan, brief: { goal: "orders", text: "" } }} update={() => {}} guard={{ data: undefined, isPending: true, isError: false, refetch: () => {} }} money={money} cover={c as never} />);
    expect(g(cover([p("Festive hamper")]))).toContain("of Festive hamper");
    expect(g(cover([p("Festive hamper")]))).not.toContain("data-stale");
    const kept = g(cover([p("Festive hamper")], { isPlaceholderData: true }));
    expect(kept).toContain("of Festive hamper");
    expect(kept).toContain("data-stale");
    expect(kept).toContain("opacity-60");
    expect(g(cover([p("Festive hamper")], { hasProducts: false }))).not.toContain("Festive hamper");
  });
  it("★a plan with no products says there is no stock to watch, not a calm stock line", () => {
    const h = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([], { hasProducts: false })} />);
    expect(h).toContain("No products are chosen for this plan, so there is no stock to watch.");
    expect(h).not.toContain("Today:");
  });
  it("★a stock read that failed is an error with a retry, never a missing line", () => {
    const h = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("A")], { isError: true, data: undefined })} />);
    expect(h).toContain("your stock");
    expect(h).not.toContain("Today:");
  });
  it("★round 9 (A6): while the stock is read again the KEPT line stays, dimmed and marked (reading again); it is never blanked to Reading", () => {
    const h = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("A", { daysOfCover: 41 })], { isPlaceholderData: true })} />);
    expect(h).toContain("Today: 41 days of A");
    expect(h).toContain("(reading again)");
    expect(h).not.toContain("(after save)");
    expect(h).toContain("data-stale");
    expect(h).not.toContain("Reading your stock");
  });
  it("★round 9 (A7): the landing page's stock line is dimmed and marked while the stock is read again", () => {
    const h = renderToStaticMarkup(<LandCard plan={plan} update={() => {}} cover={cover([p("A")], { isPlaceholderData: true })} />);
    expect(h).toContain("data-stale");
    expect(h).toContain("(reading again)");
    const fresh = renderToStaticMarkup(<LandCard plan={plan} update={() => {}} cover={cover([p("A")])} />);
    expect(fresh).not.toContain("data-stale");
  });
  it("says it is reading while it reads", () => {
    const h = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("A")], { isPending: true, data: undefined })} />);
    expect(h).toContain("Reading your stock");
  });
});

describe("Where people land and Offer", () => {
  const check = (over = {}) => ({ id: "landing", state: "ok", text: "The landing page opens", detail: "It answered in 0.4 s from Peakhour. How fast it loads on a phone is not measured.", ...over }) as never;
  it("shows the landing check as the api worded it, and In stock from the cover", () => {
    const h = renderToStaticMarkup(<LandCard plan={plan} update={() => {}} cover={cover([p("A"), p("B")])} landingCheck={check()} />);
    expect(h).toContain("The landing page opens");
    expect(h).toContain("How fast it loads on a phone is not measured.");
    expect(h).toContain("In stock");
  });
  it("★an out-of-stock product is named, never 'In stock'", () => {
    const h = renderToStaticMarkup(<LandCard plan={plan} update={() => {}} cover={cover([p("A"), p("Gone", { inStock: false })])} landingCheck={check()} />);
    expect(h).toContain("Gone is out of stock");
    expect(h).not.toContain(">In stock<");
  });
  it("\u2605round 6 (5): a check is dimmed and says 'Checked at the last save' while the card's own field has an unsaved change", () => {
    const fresh = renderToStaticMarkup(<LandCard plan={plan} update={() => {}} cover={cover([p("A")])} landingCheck={check()} />);
    expect(fresh).not.toContain("Checked at the last save");
    expect(fresh).not.toContain("data-stale");
    const stale = renderToStaticMarkup(<LandCard plan={plan} update={() => {}} cover={cover([p("A")])} landingCheck={check()} checkStale />);
    expect(stale).toContain("Checked at the last save");
    expect(stale).toContain("opacity-60");
    const offer = renderToStaticMarkup(<OfferCard plan={plan} update={() => {}} checkStale offerCheck={{ id: "offer", state: "ok", text: "The offer is fine", detail: "It leaves margin." } as never} />);
    expect(offer).toContain("Checked at the last save");
  });
  it("shows the offer check line inside the Offer card", () => {
    const h = renderToStaticMarkup(<OfferCard plan={plan} update={() => {}} offerCheck={{ id: "offer", state: "warn", text: "The offer takes most of your margin", detail: "Little is left to pay for the ads." } as never} />);
    expect(h).toContain("The offer takes most of your margin");
    expect(h).toContain("Little is left to pay for the ads.");
  });
});

describe("Where it runs: the shared Meta budget", () => {
  const where = (p2: typeof plan) => renderToStaticMarkup(<WhereCard plan={p2} update={() => {}} money={money} connections={{ meta: "connected", google: "connected" } as never} />);
  it("names the amount Instagram and Facebook share", () => {
    const on = { ...plan, apps: { ...plan.apps, instagram: { ...plan.apps.instagram, on: true }, facebook: { ...plan.apps.facebook, on: true } } };
    expect(where(on)).toMatch(/Instagram and Facebook share one Rs \d+ budget in your Meta ad account/);
  });
  it("★round 7: the line sums EVERY active Meta app (a third one on is in the sum and the name), and shows from two", () => {
    const three = { ...plan, apps: { ...plan.apps, instagram: { ...plan.apps.instagram, on: true }, facebook: { ...plan.apps.facebook, on: true }, messenger: { ...plan.apps.messenger, on: true } } };
    const h = where(three);
    expect(h).toMatch(/Instagram, Facebook and Messenger share one Rs \d+ budget/);
    const two = where({ ...three, apps: { ...three.apps, messenger: { ...three.apps.messenger, on: false } } });
    const sum = (s: string) => Number(/share one Rs (\d+) budget/.exec(s)![1]);
    expect(sum(h)).toBeGreaterThan(sum(two));
  });
  it("★with only one of them on, nothing is shared and the line is not shown", () => {
    const one = { ...plan, apps: { ...plan.apps, instagram: { ...plan.apps.instagram, on: true }, facebook: { ...plan.apps.facebook, on: false } } };
    expect(where(one)).not.toContain("share one");
  });
});

describe("small words", () => {
  it("describes a set in its own words, else the engine's, cut at 140", () => {
    expect(describeSet({ description: "People who looked at hampers", explanation: "x" })).toBe("People who looked at hampers");
    expect(describeSet({ explanation: "  Engine   words " })).toBe("Engine words");
    expect(describeSet({ description: "a".repeat(200) })!.length).toBe(140);
    expect(describeSet({})).toBeNull();
    expect(describeSet(undefined)).toBeNull();
  });
  it("lists the places an ad shows in, with its shape, up to four", () => {
    expect(placesWords([{ label: "Instagram Feed", shape: "1:1" }, { label: "Stories", shape: null }])).toBe("Instagram Feed 1:1, Stories");
    expect(placesWords(Array.from({ length: 6 }, (_, i) => ({ label: `P${i}`, shape: null })))).toBe("P0, P1, P2, P3 and 2 more");
  });
});

describe("Ship-by, audience sizes, policy check and tagged links", () => {
  const facts = (data: unknown, over = {}) => ({ data, isPending: false, isError: false, refetch: () => {}, ...over }) as never;
  const xmasPlan = { ...plan, startDate: "2026-12-10", endDate: "2026-12-24" };
  it("★round 7: the ship-by row is dimmed and marked '(after save)' while the end day has an unsaved edit", () => {
    const shipBy = { occasion: { key: "christmas", name: "Christmas", date: "2026-12-25" }, shipBy: "2026-12-19", dispatchDays: 1, deliveryDays: 5, runsPastShipBy: true };
    const f = facts({ shipBy, shipByFailed: false, audiences: [], audiencesFailed: false });
    const fresh = renderToStaticMarkup(<BudgetCard plan={xmasPlan} update={() => {}} money={money} facts={f} />);
    const stale = renderToStaticMarkup(<BudgetCard plan={xmasPlan} update={() => {}} money={money} facts={f} shipByStale />);
    expect(fresh).not.toContain("data-stale");
    expect(stale).toContain("data-stale");
    expect(stale).toContain("(after save)");
  });
  it("says when orders must be in for the occasion, and warns when the plan runs past it", () => {
    const shipBy = { occasion: { key: "christmas", name: "Christmas", date: "2026-12-25" }, shipBy: "2026-12-19", dispatchDays: 1, deliveryDays: 5, runsPastShipBy: true };
    const h = renderToStaticMarkup(<BudgetCard plan={xmasPlan} update={() => {}} money={money} facts={facts({ shipBy, shipByFailed: false, audiences: [], audiencesFailed: false })} />);
    expect(h).toContain("Christmas is on 25 December.");
    expect(h).toContain("Orders placed after 19 December may not arrive in time");
    expect(h).toContain("past that day");
  });
  it("★with no delivery days it says which fact is missing, never a guessed day", () => {
    const shipBy = { occasion: { key: "christmas", name: "Christmas", date: "2026-12-25" }, shipBy: null, dispatchDays: null, deliveryDays: null, runsPastShipBy: false, missing: "Your shipping policy has no delivery days for this country yet." };
    const h = renderToStaticMarkup(<BudgetCard plan={xmasPlan} update={() => {}} money={money} facts={facts({ shipBy, shipByFailed: false, audiences: [], audiencesFailed: false })} />);
    expect(h).toContain("Your shipping policy has no delivery days for this country yet.");
    expect(h).not.toContain("Orders placed after");
  });
  it("★a whole-answer failure always says the delivery cut-off could not be read, with or without audiences", () => {
    const none = renderToStaticMarkup(<BudgetCard plan={xmasPlan} update={() => {}} money={money} facts={facts(undefined, { isError: true })} />);
    expect(none).toContain("the delivery cut-off");
    const withAud = renderToStaticMarkup(<BudgetCard plan={{ ...xmasPlan, audienceIds: ["a1"] }} update={() => {}} money={money} facts={facts(undefined, { isError: true })} />);
    expect(withAud).toContain("the delivery cut-off");
  });
  it("★round 9 (A11): the first read says 'Reading', never nothing: the ship-by row and the audience sizes", () => {
    const pending = facts(undefined, { isPending: true });
    expect(renderToStaticMarkup(<BudgetCard plan={xmasPlan} update={() => {}} money={money} facts={pending} />)).toContain("Reading the delivery cut-off");
    const h = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={{ ...plan, audienceIds: ["a1"] }} update={() => {}} facts={pending} /></QueryClientProvider>);
    expect(h).toContain("Reading the audience sizes");
  });
  it("★a deleted audience is 'no longer in your library', not 'size known after save'", () => {
    const withAud = { ...plan, audienceIds: ["a1"] };
    const audiences = [{ id: "a1", name: "Old buyers", state: "not_found", reads: [] }];
    const h = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={withAud} update={() => {}} facts={facts({ shipBy: null, shipByFailed: false, audiences, audiencesFailed: false })} /></QueryClientProvider>);
    expect(h).toContain("Old buyers is no longer in your audiences");
    expect(h).not.toContain("size known after save");
  });
  it("★'runs past ship-by' is worked out from the plan's own end day, not the api's stored flag", () => {
    const shipBy = { occasion: { key: "christmas", name: "Christmas", date: "2026-12-25" }, shipBy: "2026-12-19", dispatchDays: 1, deliveryDays: 5, runsPastShipBy: true };
    const early = renderToStaticMarkup(<BudgetCard plan={{ ...xmasPlan, endDate: "2026-12-18" }} update={() => {}} money={money} facts={facts({ shipBy, shipByFailed: false, audiences: [], audiencesFailed: false })} />);
    expect(early).not.toContain("past that day");
  });
  it("★a newly chosen audience with no size entry yet says its size is known after save", () => {
    const withAud = { ...plan, audienceIds: ["a1"] };
    const h = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={withAud} update={() => {}} facts={facts({ shipBy: null, shipByFailed: false, audiences: [], audiencesFailed: false })} /></QueryClientProvider>);
    expect(h).toContain("size known after save");
  });
  it("\u2605round 6 (3): while the answer is being read again, a new audience says it is being read, not 'size known after save'", () => {
    const withAud = { ...plan, audienceIds: ["a1"] };
    const h = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={withAud} update={() => {}} facts={facts({ shipBy: null, shipByFailed: false, audiences: [], audiencesFailed: false }, { isFetching: true, isPlaceholderData: true })} /></QueryClientProvider>);
    expect(h).toContain("reading its size");
    expect(h).not.toContain("size known after save");
  });
  it("★only the audiences this plan chose are sized, not a stale one from an older save", () => {
    const withAud = { ...plan, audienceIds: ["a1"] };
    const audiences = [{ id: "a1", name: "Past buyers", reads: [{ channel: "meta", reach: { kind: "count", value: 5400 } }] }, { id: "a2", name: "Old list", reads: [{ channel: "meta", reach: { kind: "count", value: 10 } }] }];
    const h = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={withAud} update={() => {}} facts={facts({ shipBy: null, shipByFailed: false, audiences, audiencesFailed: false })} /></QueryClientProvider>);
    expect(h).toContain("Past buyers: ");
    expect(h).not.toContain("Old list");
  });
  it("★a ship-by read that failed is an error, not a missing line", () => {
    const h = renderToStaticMarkup(<BudgetCard plan={xmasPlan} update={() => {}} money={money} facts={facts({ shipBy: null, shipByFailed: true, audiences: [], audiencesFailed: false })} />);
    expect(h).toContain("the delivery cut-off");
  });
  it("says each chosen audience's size per channel, and 'size known after start' where there is none", () => {
    const withAud = { ...plan, audienceIds: ["a1"] };
    const audiences = [{ id: "a1", name: "Past buyers", reads: [{ channel: "meta", reach: { kind: "count", value: 5400 } }, { channel: "x", reach: { kind: "unknown" } }] }];
    const h = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={withAud} update={() => {}} facts={facts({ shipBy: null, shipByFailed: false, audiences, audiencesFailed: false })} /></QueryClientProvider>);
    expect(h).toContain("Past buyers: Instagram and Facebook about 5,400 people; X size known after start.");
  });
  it("★an audience-size read that failed is an error with a retry", () => {
    const withAud = { ...plan, audienceIds: ["a1"] };
    const h = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={withAud} update={() => {}} facts={facts({ shipBy: null, shipByFailed: false, audiences: [], audiencesFailed: true })} /></QueryClientProvider>);
    expect(h).toContain("the audience sizes");
  });
  it("★the recent-buyers switch is on by default, names the channels that cannot take a list, and says what turning it off means", () => {
    const withGoogle = { ...plan, apps: { ...plan.apps, google_search: { ...plan.apps.google_search, on: true } } } as unknown as typeof plan;
    const on = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={{ ...withGoogle, excludeRecentBuyers: true } as never} update={() => {}} /></QueryClientProvider>);
    expect(on).toContain("Leave out people who bought in the last 30 days");
    expect(on).toContain("cannot take a customer list yet");
    const off = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={{ ...plan, excludeRecentBuyers: false }} update={() => {}} /></QueryClientProvider>);
    expect(off).toContain("People who bought recently will see these ads too.");
  });
  it("\u2605the switch is locked while starting or started, and after a failed start that left a campaign that may be live; a start that made nothing stays free", () => {
    const html = (p: unknown) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={p as never} update={() => {}} /></QueryClientProvider>);
    // the switch's OWN disabled attribute, not any disabled thing on the card
    const switchLocked = (h: string) => /\sdisabled(=|\s|>)/.test(h.match(/<[^>]*role="switch"[^>]*>/)?.[0] ?? "");
    const started = html({ ...plan, status: "started", start: { at: "x", outcome: "all_started", channels: [{ channel: "meta", state: "started" }] } });
    expect(started).toContain("Start has already run for this plan.");
    expect(switchLocked(started)).toBe(true);
    expect(switchLocked(html({ ...plan, status: "starting" }))).toBe(true);
    const live = html({ ...plan, status: "start_failed", start: { at: "x", outcome: "rolled_back", channels: [{ channel: "meta", state: "rollback_failed" }] } });
    expect(switchLocked(live)).toBe(true);
    const nothing = html({ ...plan, status: "start_failed", start: { at: "x", outcome: "nothing_created", channels: [{ channel: "meta", state: "refused" }] } });
    expect(switchLocked(nothing)).toBe(false);
    expect(nothing).not.toContain("Start has already run for this plan.");
    expect(switchLocked(html(plan))).toBe(false);
    // ★a start record that says it is still running locks the switch even when the plan's own status has not caught up
    expect(switchLocked(html({ ...plan, status: "starting", start: { at: "x", outcome: "in_progress", channels: [] } }))).toBe(true);
  });
  it("\u2605every Meta app counts as able to take a customer list (the exclusion is an ad-set field, so a Messenger-only plan is covered); a plan with no Meta app says nobody is left out", () => {
    const html = (p: unknown) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={p as never} update={() => {}} /></QueryClientProvider>);
    const only = (key: string) => ({ ...plan, excludeRecentBuyers: true, apps: Object.fromEntries(Object.entries(plan.apps).map(([k, v]) => [k, { ...(v as object), on: k === key }])) });
    expect(html(only("messenger"))).not.toContain("Nobody is left out");
    expect(html(only("facebook"))).not.toContain("Nobody is left out");
    expect(html(only("google_search"))).toContain("Nobody is left out");
    // and a Meta app that is not Instagram or Facebook is not named as one that cannot take a list
    expect(html({ ...only("instagram"), apps: { ...only("instagram").apps, messenger: { ...(plan.apps.messenger as object), on: true } } })).not.toContain("Messenger cannot");
  });
  it("\u2605a plan with no excludeRecentBuyers value reads ON (a new plan's default), a saved false reads off, and with no Meta app on the note says nobody is left out", () => {
    const html = (p: unknown) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WhoCard plan={p as never} update={() => {}} /></QueryClientProvider>);
    const { excludeRecentBuyers: _gone, ...bare } = { ...plan } as Record<string, unknown>;
    expect(html(bare)).not.toContain("People who bought recently will see these ads too.");
    expect(html(bare)).toContain("are left out");
    expect(html({ ...plan, excludeRecentBuyers: false })).toContain("People who bought recently will see these ads too.");
    const noMeta = { ...plan, excludeRecentBuyers: true, apps: Object.fromEntries(Object.entries(plan.apps).map(([k, v]) => [k, { ...(v as object), on: k === "google_search" }])) };
    expect(html(noMeta)).toContain("Nobody is left out: none of this plan&#x27;s channels can take a customer list yet.");
  });
  it("says every ad link is tagged on the landing card", () => {
    const h = renderToStaticMarkup(<LandCard plan={plan} update={() => {}} />);
    expect(h).toContain("Every ad link is tagged");
  });
});

describe("Ad card pill follows the policy check", () => {
  const ad = (id: string, decision: "allow" | "warn" | "block") => ({ id, platform: "meta", approvalState: "approved", headlines: [`Ad ${id}`], bodyTexts: [], preflight: { decision, summary: decision === "allow" ? null : "Some wording needs a look" } });
  const render = (creatives: unknown[]) => {
    const qc = new QueryClient();
    qc.setQueryData(["growth-creatives", "approved-by-channel"], { creatives });
    return renderToStaticMarkup(<QueryClientProvider client={qc}><AdsCard plan={plan} /></QueryClientProvider>);
  };
  it("\u2605a warn with no summary still says why", () => {
    const h = render([{ ...ad("w", "warn"), preflight: { decision: "warn", summary: null } }]);
    expect(h).toContain("Some wording needs a look before this ad runs.");
  });
  it("★a place shows only when the api names an app that is ON for it; one with no app is dropped (Messenger places never show on a Facebook-only plan)", () => {
    const qc = new QueryClient();
    qc.setQueryData(["growth-creatives", "approved-by-channel"], { creatives: [ad("x", "allow")] });
    const place = (placement: string, apps: string[]) => ({ placement, label: placement.replace("_", " "), format: "single_image", shape: "1:1", headline: null, body: null, description: null, fits: true, apps, issues: [] });
    insightItems.current = { x: { placements: [place("facebook_feed", ["facebook"]), place("instagram_stories", ["instagram"]), place("messenger_inbox", ["messenger"]), place("mystery_place", [])], tired: { state: "unknown" } } };
    const h = renderToStaticMarkup(<QueryClientProvider client={qc}><AdsCard plan={{ ...plan, apps: { facebook: { on: true } } as never }} /></QueryClientProvider>);
    expect(h).toContain("facebook feed");
    expect(h).not.toContain("instagram stories");
    expect(h).not.toContain("messenger inbox");
    expect(h).not.toContain("mystery place");
    // ★round 8 (A10): the ad row names only the Meta apps that are on
    expect(h).not.toContain("Instagram and Facebook");
    insightItems.current = {};
  });
  it("★round 9 (A9): when the places could not be read the pill says Not checked, never Approved", () => {
    insightItems.failed = true;
    const h = render([ad("a", "allow")]);
    insightItems.failed = false;
    expect(h).toContain("Not checked");
    expect(h).not.toContain(">Approved<");
  });
  it("★round 10 (A9): a failed read shows ONE error row with Try again, and a pill is Not checked only for an ad with no answer read (a failed background refetch keeps the answer already read)", () => {
    insightItems.failed = true;
    insightItems.current = { a: { placements: [], tired: { state: "unknown" } } };
    const h = render([ad("a", "allow"), ad("b", "allow")]);
    insightItems.failed = false;
    insightItems.current = {};
    expect(h).toContain("Couldn&#x27;t load ad sizes.");
    expect(h).toContain("Try again");
    expect(h.split("Not checked").length - 1).toBe(1);
    expect(h).toContain(">Approved<");
  });
  it("★round 9 (A10): a place with NO apps field (an older api) is kept; one whose apps hold none that are on is dropped", () => {
    const qc = new QueryClient();
    qc.setQueryData(["growth-creatives", "approved-by-channel"], { creatives: [ad("x", "allow")] });
    const bare = { placement: "facebook_feed", label: "old place", format: "single_image", shape: "1:1", headline: null, body: null, description: null, fits: true, issues: [] };
    insightItems.current = { x: { placements: [bare, { ...bare, label: "other app", apps: ["instagram"] }], tired: { state: "unknown" } } };
    const h = renderToStaticMarkup(<QueryClientProvider client={qc}><AdsCard plan={{ ...plan, apps: { facebook: { on: true } } as never }} /></QueryClientProvider>);
    insightItems.current = {};
    expect(h).toContain("old place");
    expect(h).not.toContain("other app");
  });
  it("★round 10: an unknown ad platform key reads Other ad platform, never the raw key", () => {
    expect(adPlatformName("pinterest_ads")).toBe("Other ad platform");
    expect(adPlatformName("tiktok")).toBe("TikTok");
    expect(adPlatformName("google_ads")).toBe("Google");
  });
  it("★round 9 (A11): a TikTok ad row says TikTok, not X", () => {
    const qc = new QueryClient();
    qc.setQueryData(["growth-creatives", "approved-by-channel"], { creatives: [{ ...ad("t", "allow"), platform: "tiktok" }] });
    const h = renderToStaticMarkup(<QueryClientProvider client={qc}><AdsCard plan={{ ...plan, apps: { tiktok: { on: true } } as never }} /></QueryClientProvider>);
    expect(h).toContain("Ad t");
    expect(h).toContain("TikTok");
    expect(h).not.toMatch(/<span class="block">X</);
  });
  it("★a warn reads 'Check' and a block reads 'Blocked' in red; only an allow reads 'Approved'", () => {
    const h = render([ad("w", "warn"), ad("b", "block"), ad("a", "allow")]);
    expect(h).toMatch(/data-tone="high"[^>]*>Check</);
    expect(h).toMatch(/data-tone="crit"[^>]*>Blocked</);
    expect(h.match(/>Approved</g)).toHaveLength(1);
  });
});
