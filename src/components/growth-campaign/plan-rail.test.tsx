import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { currency: "INR" } }) }));

const { StartCard, PreflightCard, ForecastCard } = await import("./plan-rail");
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
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Start campaign/);
    expect(html).toContain("Only the owner or an admin can start or raise spend.");
  });
  it("keeps Start off while something blocks it, and names it", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={bad} money={money} saved={false} onSavePaused={() => {}} />);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Start campaign/);
    expect(html).toContain("Fix first: advertising declaration needed");
  });
  it("says a paused save created nothing on any channel", () => {
    const html = renderToStaticMarkup(<StartCard plan={plan} canSpend checks={ok} money={money} saved onSavePaused={() => {}} />);
    expect(html).toContain("Nothing was created on any channel.");
  });
});

describe("rail", () => {
  it("marks the forecast Estimated and says it is not available yet, with no invented range", () => {
    const html = renderToStaticMarkup(<ForecastCard />);
    expect(html).toContain("Estimated");
    expect(html).toContain("Not available yet");
    expect(html).not.toMatch(/\d+\s*[–-]\s*\d+/);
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
    expect(withOverlap).toContain("Pause the old one when this starts");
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
