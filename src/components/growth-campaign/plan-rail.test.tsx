import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { currency: "INR" } }) }));

const { StartCard, PreflightCard, ForecastCard } = await import("./plan-rail");
type ForecastRead = import("./plan-rail").ForecastRead;
const { draftPlan } = await import("@/lib/api/campaign-plan");
const { tagStatus } = await import("./tracking-view");
const { STARTERS } = await import("./new-campaign-screen");

const plan = draftPlan({ goal: "leads", text: "Sell hampers", budget: 30000 }, { id: "p", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "connected", linkedin: "connected", x: "absent" }, endDate: "2026-12-20" });
const money = (n: number) => `Rs ${n}`;
const ok = [{ id: "limit", state: "ok" as const, text: "Inside your monthly limit" }];
const bad = [{ id: "declaration", state: "fail" as const, text: "Advertising declaration needed" }];

describe("Start card", () => {
  it("states daily and total spend before anything starts", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={ok} money={money} saved={false} onSavePaused={() => {}} />);
    expect(html).toContain("Start this campaign?");
    expect(html).toContain("about Rs 1875 a day");
    expect(html).toContain("never more than Rs 30000 in all");
    expect(html).toContain("Save paused");
  });
  it("keeps Start off for anyone who is not an owner or admin, and says why", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend={false} checks={ok} money={money} saved={false} onSavePaused={() => {}} />);
    expect(html).toMatch(/<button[^>]*\sdisabled(?:=|\s|>)[^>]*>Start campaign/);
    expect(html).toContain("Only the owner or an admin can start or raise spend.");
  });
  it("keeps Start off while something blocks it, and names it", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={bad} money={money} saved={false} onSavePaused={() => {}} />);
    expect(html).toMatch(/<button[^>]*\sdisabled(?:=|\s|>)[^>]*>Start campaign/);
    expect(html).toContain("Fix first: advertising declaration needed");
  });
  it("keeps Start off while the pre-flight is not settled, and says so", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={ok} money={money} saved={false} onSavePaused={() => {}} onStart={() => {}} checking />);
    expect(html).toMatch(/<button[^>]*\sdisabled(?:=|\s|>)[^>]*>Start campaign/);
    expect(html).toContain("Checking what Start would find");
  });
  it("lets Start through once it is settled and nothing blocks", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={ok} money={money} saved={false} onSavePaused={() => {}} onStart={() => {}} />);
    expect(html).not.toMatch(/<button[^>]*\sdisabled(?:=|\s|>)[^>]*>Start campaign/);
  });
  it("shows the previous checks dimmed while they are asked again", () => {
    expect(renderToStaticMarkup(<PreflightCard checks={ok} overlap="keep_both" onOverlap={() => {}} stale />)).toContain("opacity-60");
    expect(renderToStaticMarkup(<PreflightCard checks={ok} overlap="keep_both" onOverlap={() => {}} />)).not.toContain("opacity-60");
  });
  it("says a paused save created nothing on any channel", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={ok} money={money} saved onSavePaused={() => {}} />);
    expect(html).toContain("Nothing was created on any channel.");
  });
  it("shows the api's refusal and says nothing was created", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={ok} money={money} saved={false} onSavePaused={() => {}} onStart={() => {}} error="Meta is not connected. Nothing was created or spent." />);
    expect(html).toContain("Nothing was created or spent.");
    expect(html).toMatch(/<button(?![^>]*\sdisabled(?:=|\s|>))[^>]*>Start campaign/);
  });
  it("keeps Start off while the plan cannot be saved, and says why", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={ok} money={money} saved={false} saveFailed onStart={() => {}} onSavePaused={() => {}} />);
    expect(html).toMatch(/<button[^>]*\sdisabled(?:=|\s|>)[^>]*>Start campaign/);
    expect(html).toContain("could not be saved just now");
  });
  it("keeps Start off with no way to start it", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={ok} money={money} saved={false} onSavePaused={() => {}} />);
    expect(html).toMatch(/<button[^>]*\sdisabled(?:=|\s|>)[^>]*>Start campaign/);
  });
});

describe("rail", () => {
  const read = (over: Partial<ForecastRead>): ForecastRead => ({ data: undefined, isPending: false, isError: false, refetch: () => {}, ...over });
  it("marks the forecast Estimated and says it is not available yet, with no invented range", () => {
    const html = renderToStaticMarkup(<ForecastCard plan={plan} money={money} read={read({ data: { estimated: true, results: null, sales: null, reason: "no_history", basedOn: [], unmeasured: ["meta"] } })} />);
    expect(html).toContain("Estimated");
    expect(html).toContain("Not available yet");
    expect(html).not.toMatch(/\d+\s*(–|-|to)\s*\d+/);
  });
  it("shows the api's range, the channels it rests on, and that it is not a promise", () => {
    const html = renderToStaticMarkup(<ForecastCard plan={plan} money={money} read={read({ data: { estimated: true, results: { low: 12, high: 30 }, sales: { low: 9000, high: 21000, currency: "INR" }, basedOn: [{ channel: "meta", campaigns: 3, results: 40, spend: 5000 }], unmeasured: ["google"] } })} />);
    expect(html).toContain("12 to 30 leads");
    expect(html).toContain("Rs 9000");
    expect(html).toContain("Instagram and Facebook (3 campaigns, 40 results)");
    expect(html).toContain("not a promise");
    expect(html).toContain("Left out for want of enough past results: Google");
  });
  it("does not estimate sales when no channel reports a return", () => {
    const html = renderToStaticMarkup(<ForecastCard plan={plan} money={money} read={read({ data: { estimated: true, results: { low: 1, high: 2 }, sales: null, basedOn: [{ channel: "meta", campaigns: 1, results: 5, spend: 10 }], unmeasured: [] } })} />);
    expect(html).toContain("Sales are not estimated");
  });
  it("says it is loading, and says when it could not be read", () => {
    expect(renderToStaticMarkup(<ForecastCard plan={plan} money={money} read={read({ isPending: true })} />)).toContain("Working out what to expect");
    expect(renderToStaticMarkup(<ForecastCard plan={plan} money={money} read={read({ isError: true })} />)).toContain("what to expect");
  });
  it("counts clear checks and words every state", () => {
    const html = renderToStaticMarkup(<PreflightCard checks={[...ok, { id: "stock", state: "unknown", text: "Stock: not checked yet" }, ...bad]} overlap="pause_old" onOverlap={() => {}} />);
    expect(html).toContain("1 of 3 clear");
    expect(html).toContain("Clear: ");
    expect(html).toContain("Not checked: ");
    expect(html).toContain("Fix first: ");
  });
  it("offers the overlap choice only when a campaign overlaps", () => {
    const withOverlap = renderToStaticMarkup(<PreflightCard checks={[{ id: "overlap:1", state: "warn", text: "Overlaps \"Old\"" }]} overlap="keep_both" onOverlap={() => {}} />);
    expect(withOverlap).toContain("I will pause the old one");
    expect(withOverlap).toContain("does not pause a running campaign for you");
    expect(renderToStaticMarkup(<PreflightCard checks={ok} overlap="pause_old" onOverlap={() => {}} />)).not.toContain("Keep both");
  });
});

describe("new campaign and tracking helpers", () => {
  it("starters fill the box and carry no price", () => {
    expect(STARTERS.length).toBeGreaterThanOrEqual(4);
    for (const s of STARTERS) expect(JSON.stringify(s)).not.toMatch(/Peaks|\d/);
  });
  it("words a tag's state beside its colour", () => {
    expect(tagStatus("firing", true)).toEqual({ tone: "ok", word: "Working" });
    expect(tagStatus("not_seen_recently", true).word).toBe("Not seen recently");
    expect(tagStatus("never_fired", false).word).toBe("Never seen");
    expect(tagStatus(undefined, false).word).toBe("Not checked");
  });
});
