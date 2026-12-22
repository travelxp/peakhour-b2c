import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1", currency: "INR" }, orgs: [{ _id: "o1", role: "owner" }] }) }));

const { GoalCard, BudgetCard, LandCard, OfferCard, WhereCard, describeSet, placesWords } = await import("./plan-sections");
const { draftPlan } = await import("@/lib/api/campaign-plan");

const plan = draftPlan({ goal: "orders", text: "Sell hampers", budget: 30000 }, { id: "p", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "connected", linkedin: "connected" } as never });
const money = (n: number) => `Rs ${n}`;
const guard = (data: unknown) => ({ data, isPending: false, isError: false, refetch: () => {} }) as never;
const p = (title: string, over = {}) => ({ id: title, title, daysOfCover: 10, inStock: true, stockKnown: true, unitsSold: 30, ...over });
const cover = (products: unknown[], over = {}) => ({ data: { thresholdDays: 5, guardOn: true, products, missing: [] }, isPending: false, isError: false, hasProducts: products.length > 0, refetch: () => {}, ...over }) as never;

describe("Goal card: the aim, the most, and the products", () => {
  const g = guard({ limitPerOrder: 612, aimPerOrder: 459, currency: "INR", basis: { windowDays: 30, orders: 20, revenue: 43600, margin: 12240, uncostedShare: 0, averageOrder: 2180, costPerOrder: 1568 } });
  it("says what to aim for and the most, with the average order it came from", () => {
    const h = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={g} money={money} />);
    expect(h).toContain("Aim for Rs 459 an order.");
    expect(h).toContain("The most you can pay is Rs 612");
    expect(h).toContain("on an average order of Rs 2180");
    expect(h).toContain("Delivery and payment fees are not taken off.");
  });
  it("★never says a channel is cut back (nothing cuts one back)", () => {
    const h = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={g} money={money} />);
    expect(h).not.toMatch(/cut back|is cut/i);
  });
  it("names the plan's products in the goal line, and falls back to the sentence without them", () => {
    const named = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={g} money={money} cover={cover([p("Festive hamper"), p("Corporate box")])} />);
    expect(named).toContain("More orders of Festive hamper and Corporate box");
    const none = renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={g} money={money} cover={cover([])} />);
    expect(none).toContain("More orders: Sell hampers");
  });
});

describe("Budget card: stock today", () => {
  const upd = () => {};
  it("says the days of stock each product has today", () => {
    const h = renderToStaticMarkup(<BudgetCard plan={plan} update={upd} money={money} cover={cover([p("Festive hamper", { daysOfCover: 41 }), p("Corporate box", { daysOfCover: 26 })])} />);
    expect(h).toContain("Today: 41 days of Festive hamper, 26 of Corporate box.");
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
