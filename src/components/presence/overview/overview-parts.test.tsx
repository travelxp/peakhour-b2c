import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { PresenceOverviewResponse } from "@/lib/presence-overview";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
const { DidCard, FigureTiles, PlaceSwitcher, ReputationCard, ShopsTable } = await import("./overview-parts");

const kochi = { locationName: "locations/1", title: "Kochi" };
const blr = { locationName: "locations/2", title: "Bengaluru" };
const tot = (cur: number | null, o: Record<string, unknown> = {}) => ({ change: { current: cur === null ? null : cur, notCompared: [] }, through: "b", current: cur, prior: cur === null ? null : 100, days: { window: 28, current: cur === null ? 0 : 28, prior: 28 }, byShop: cur === null ? [] : [{ ...kochi, value: cur - 60 }, { ...blr, value: 60 }], left: [], missingDays: [], ...o });
const place = (p: typeof kochi, o: Record<string, unknown> = {}) => ({ ...p, rating: 4.4, ratedCount: 10, reviewsWaiting: 2, listingScore: 80, callsAndDirections: 50, needs: [], need: { level: "ok", text: "All good" }, ...o });
const base = (o: Partial<PresenceOverviewResponse> = {}): PresenceOverviewResponse => ({
  state: "ready", network: { key: "n", label: "Net" }, window: { from: "a", to: "b", days: 28, prior: { from: "c", to: "d" } }, scope: "all",
  places: [place(kochi, { need: { level: "urgent", text: "3 reviews waiting" } }), place(blr)] as never, allPlaces: [kochi, blr],
  totals: { calls: tot(242) as never, directions: tot(null) as never, websiteClicks: tot(10) as never, views: tot(1000) as never },
  rating: { value: 4.4, reviews: 20 }, listingScore: { average: 80, shops: 2, read: 2, of: 2 }, reviewsWaiting: 4,
  reputation: { newReviews: 3, replies: 2, medianReplyMs: 6 * 3_600_000, repliedWithinDay: { within: 2, timed: 3 } }, did: null, foundBy: null, failed: [], ...o,
});
const fmt = (n: number) => String(n);

describe("the tiles", () => {
  const out = (o: PresenceOverviewResponse, failed = false) => renderToStaticMarkup(<FigureTiles o={o} declared={null} compare compareLabel="vs prior 28 days" formatNumber={fmt} failed={failed} onRetry={() => {}} />);
  it("with several shops name them and the shops behind each total", () => {
    const h = out(base());
    expect(h).toContain("Calls, all 2 shops");
    expect(h).toContain("Kochi 182 · Bengaluru 60");
  });
  it("say no figure, never 0, when a figure is missing", () => {
    const h = out(base());
    expect(h).toContain("sent no figure for this window");
    expect(h).not.toMatch(/Directions[^]*>0</);
  });
  it("only draw the tiles a network declares", () => {
    const h = renderToStaticMarkup(<FigureTiles o={base()} declared={new Set(["calls"])} compare compareLabel="" formatNumber={fmt} failed={false} onRetry={() => {}} />);
    expect(h).toContain("Calls");
    expect(h).not.toContain("Profile views");
  });
  const split = new Set(["calls", "directions", "websiteClicks", "views"]);
  const outD = (o: PresenceOverviewResponse, declared: ReadonlySet<string> | null, viewsSplit = declared === split) => renderToStaticMarkup(<FigureTiles o={o} declared={declared} viewsSplit={viewsSplit} compare compareLabel="" formatNumber={(n) => n.toLocaleString("de-DE")} failed={false} onRetry={() => {}} />);
  it("Profile views say Maps and Search when the network declares the split and the whole window has it", () => {
    const h = outD(base({ scope: "place", totals: { ...base().totals, views: tot(6420, { split: { maps: 4180, search: 2240 } }) as never } }), split);
    expect(h).toContain("Maps 4.180 · Search 2.240"); // the page's own number format
    expect(h).not.toContain("Search and Maps together");
  });
  it("say 'Search and Maps together' when a declared split is missing or partial, never Maps 0", () => {
    for (const s of [null, undefined]) {
      const h = outD(base({ scope: "place", totals: { ...base().totals, views: tot(6420, { split: s }) as never } }), split);
      expect(h).toContain("Search and Maps together");
      expect(h).not.toMatch(/Maps 0|Search 0/);
    }
  });
  it("keep the neutral words where the network does not declare the split, even if a split arrives", () => {
    const h = outD(base({ scope: "place", totals: { ...base().totals, views: tot(6420, { split: { maps: 1, search: 2 } }) as never } }), new Set(["views"]));
    expect(h).toContain("all views of your listing together");
    expect(h).not.toContain("Maps");
  });
  it("with several shops the split and the shops behind the total are both said, in the page's number format", () => {
    const h = outD(base({ totals: { ...base().totals, views: tot(6420, { split: { maps: 4180, search: 2240 } }) as never } }), split);
    expect(h).toContain("Maps 4.180 · Search 2.240. Kochi 6.360 · Bengaluru 60");
  });
  it("show an error with Try again when the figures failed", () => expect(out(base({ failed: ["figures"] }), true)).toContain("Try again"));
});

describe("the shops table", () => {
  const h = renderToStaticMarkup(<ShopsTable o={base()} onPick={() => {}} />);
  it("lists shops in the order the api sent (need first) and ends with an All 2 shops row", () => {
    expect(h.indexOf("Kochi")).toBeLessThan(h.indexOf("Bengaluru"));
    expect(h).toContain("All 2 shops");
    expect(h).toContain("Totals add the shops together");
    expect(h).toContain("3 reviews waiting");
  });
  it("says No rating and Not known, not zero", () => {
    const x = renderToStaticMarkup(<ShopsTable o={base({ places: [place(kochi, { rating: null, reviewsWaiting: null, listingScore: null, callsAndDirections: null }), place(blr)] as never })} onPick={() => {}} />);
    expect(x).toContain("No rating");
    expect(x).toContain("Not known");
    expect(x).toContain("No score");
    expect(x).toContain("No figure");
  });
});

describe("the place switcher", () => {
  it("is not drawn for one shop", () => expect(renderToStaticMarkup(<PlaceSwitcher places={[kochi]} value="all" onChange={() => {}} />)).toBe(""));
  it("offers All N shops and each shop", () => {
    const h = renderToStaticMarkup(<PlaceSwitcher places={[kochi, blr]} value="all" onChange={() => {}} />);
    expect(h).toContain("All 2 shops");
    expect(h).toContain("Bengaluru");
  });
});

describe("reputation and what Peakhour did", () => {
  it("shows the median reply time and replies within a day", () => {
    const h = renderToStaticMarkup(<ReputationCard o={base()} topics={null} onRetry={() => {}} />);
    expect(h).toContain("Median reply time 6 hours");
    expect(h).toContain("2 of 3");
  });
  it("renders without topics, and with them when given", () => {
    expect(renderToStaticMarkup(<ReputationCard o={base()} topics={null} onRetry={() => {}} />)).not.toContain("What people praise");
    expect(renderToStaticMarkup(<ReputationCard o={base()} topics={{ praise: ["staff"], complaints: ["wait"] }} onRetry={() => {}} />)).toContain("What people praise");
  });
  it("says when a read failed, with Try again", () => {
    expect(renderToStaticMarkup(<DidCard o={base({ failed: ["did"] })} onRetry={() => {}} windowLabel="Last 28 days" />)).toContain("Try again");
    expect(renderToStaticMarkup(<ReputationCard o={base({ failed: ["reputation"] })} topics={null} onRetry={() => {}} />)).not.toContain("Median reply time");
  });
  it("an empty did card says nothing happened yet", () => expect(renderToStaticMarkup(<DidCard o={base({ did: { repliesPublished: 0, repliesDrafted: 0, repliesByItself: 0, postsPublished: 0, holidayHoursPrepared: 0, spamMarked: 0, bestOutcome: null } })} onRetry={() => {}} windowLabel="x" />)).toContain("Nothing yet"));
});
