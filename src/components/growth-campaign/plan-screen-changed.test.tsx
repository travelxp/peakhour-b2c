// @vitest-environment jsdom
// FUP (K11 r2): a save that lands after Ask's PATCH is refused (409 PLAN_CHANGED). The page reads the plan again, keeps the edit, takes Ask's setting, says so, and saves with the new stamp.
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { draftPlan, planApi } = await import("@/lib/api/campaign-plan");
const { ApiError } = await import("@/lib/api");
const h = vi.hoisted(() => ({
  plan: undefined as unknown,
  pre: { data: undefined as unknown, isPending: false, isError: false, isFetching: false, refetch: () => undefined },
  sent: [] as Array<{ channelSettings?: unknown; updatedAt?: string; budget?: number; name?: string }>,
  refuse: 0,
  user: "u1",
  logout: undefined as undefined | (() => Promise<void>),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/dashboard", useSearchParams: () => new URLSearchParams("draft=p1") }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { _id: h.user }, business: { _id: "b1" }, org: { _id: "o1", currency: "INR" }, orgs: [{ _id: "o1", role: "owner" }] }) }));
// The app's real sign-out runs in one test below; only its request is a stand-in.
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getMe: () => new Promise(() => {}), logout: () => h.logout!() }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => true }));
vi.mock("./use-plan-context", () => ({ usePlanContext: () => ({ connections: { meta: "connected" }, connectionsLoading: false, connectionsError: false, refetchConnections: () => undefined, currency: "INR", money: (n: number) => `Rs ${n}` }) }));
vi.mock("./use-plan-drafts", () => ({
  usePlan: () => ({ isPending: false, isError: false, data: h.plan }),
  usePlanForecast: () => ({ data: undefined, isPending: true, isError: false }),
  usePlanCover: () => ({ data: undefined, isPending: false, isError: false, refetch: () => {} }),
  usePlanFacts: () => ({ data: undefined, isPending: false, isError: false, refetch: () => {} }),
  usePlanPreflight: () => h.pre,
  useProfitGuard: () => ({ data: undefined, isPending: true, isError: false, refetch: () => undefined }),
  useSavePlan: () => ({ mutateAsync: async (p: { channelSettings?: unknown; updatedAt?: string }) => { h.sent.push(p); if (h.refuse > 0) { h.refuse--; throw new ApiError("PLAN_CHANGED", "changed", 409); } return { ...p, updatedAt: "2026-12-05T01:09:00Z" }; } }),
  useStartPlan: () => ({ isPending: false, mutateAsync: async () => ({}) }),
}));
vi.mock("./plan-words", () => ({ PlanWords: () => null }));
vi.mock("./channel-settings-panel", () => ({ ChannelSettingsPanel: ({ plan, onSetting }: { plan: { channelSettings?: unknown }; onSetting: (c: string, k: string, v: unknown) => void }) => (<><pre data-testid="cs">{JSON.stringify(plan.channelSettings ?? {})}</pre><button type="button" data-testid="set-age-min" onClick={() => onSetting("meta", "age_min", 30)}>age</button></>) }));
vi.mock("./plan-sections", async (orig) => ({
  ...(await orig<typeof import("./plan-sections")>()),
  AdsCard: () => null, GoalCard: () => null, LandCard: () => null, MeasuredCard: () => null, OfferCard: () => null, WhereCard: () => null, WhoCard: () => null,
  BudgetCard: ({ update }: { update: (p: { budget?: number; startDate?: string; endDate?: string }) => void }) => (<><button type="button" data-testid="edit" onClick={() => update({ budget: 777 })}>edit</button><button type="button" data-testid="dates" onClick={() => update({ startDate: "2026-12-25", endDate: "2026-12-30" })}>dates</button><button type="button" data-testid="fixdates" onClick={() => update({ endDate: "2026-12-31" })}>fixdates</button></>),
}));
vi.mock("./plan-rail", async (orig) => ({ ...(await orig<typeof import("./plan-rail")>()), ForecastCard: () => null }));

const { PlanScreen } = await import("./plan-screen");
const { beginScopeChange, abortScopeChange } = await import("@/lib/plan-stash");

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
});

let root: Root | undefined;
afterEach(() => { vi.useRealTimers(); act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });


/** The stash written for plan p1 (one key per visit, `plan-unsaved:p1#<visit>`), or null when there is none. */
const stashKeys = (): string[] => Object.keys(sessionStorage).filter((k) => k.startsWith("plan-unsaved:"));
const stashed = (): string | null => (stashKeys().length ? sessionStorage.getItem(stashKeys()[0]!) : null);
const cs = () => JSON.parse(document.querySelector("[data-testid=cs]")!.textContent!) as Record<string, Record<string, unknown>>;
const base = () => draftPlan({ goal: "leads", text: "Sell hampers", budget: 30000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "absent", linkedin: "absent", x: "absent" } as never });

describe("the plan page when a save is refused as PLAN_CHANGED", () => {
  it("reads the plan again, keeps the person's edit, takes Ask's setting, shows one line, and saves again with the new stamp", async () => {
    h.sent = [];
    h.refuse = 1;
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    vi.spyOn(planApi, "get").mockResolvedValue({ plan: { ...(h.plan as object), updatedAt: "2026-12-05T01:05:00Z", channelSettings: { meta: { age_max: 55 } } } as never });
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    await act(async () => { (document.querySelector("[data-testid=set-age-min]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); }); // the first save: refused
    expect(h.sent[0]!.updatedAt).toBe("2026-12-05T01:00:00Z"); // it sent the stamp it loaded, not a local clock
    expect(host.textContent).toMatch(/changed somewhere else/);
    expect(cs()).toEqual({ meta: { age_min: 30, age_max: 55 } });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); }); // the automatic save after the reload
    expect(h.sent).toHaveLength(2);
    expect(h.sent[1]!.updatedAt).toBe("2026-12-05T01:05:00Z");
    expect(h.sent[1]!.channelSettings).toEqual({ meta: { age_min: 30, age_max: 55 } });
    expect(host.textContent).not.toMatch(/changed somewhere else/);
  });

  it("★FUP: on a 409 the merge is per field: the person's other edit is kept, the server's other field is taken, a field changed on both sides keeps the server's and is named", async () => {
    h.sent = [];
    h.refuse = 1;
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    vi.spyOn(planApi, "get").mockResolvedValue({ plan: { ...(h.plan as object), name: "Server name", budget: 999, updatedAt: "2026-12-05T01:05:00Z" } as never });
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); }); // the person sets budget 777
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(host.textContent).toMatch(/the budget changed in both places/i);
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent[1]).toMatchObject({ budget: 999, name: "Server name", updatedAt: "2026-12-05T01:05:00Z" });
  });

  it("★FUP: a leave-save the api refuses is kept for the next visit and put back with a line", async () => {
    sessionStorage.clear();
    h.sent = [];
    h.refuse = 0;
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    vi.spyOn(planApi, "update").mockRejectedValue(new ApiError("PLAN_CHANGED", "changed", 409));
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    await act(async () => { root!.unmount(); }); // leaves with the edit unsaved
    await act(async () => { await Promise.resolve(); });
    expect(stashed()).not.toBeNull();
    // the next visit
    h.plan = { ...(h.plan as object), updatedAt: "2026-12-05T01:05:00Z" };
    const host2 = document.createElement("div");
    document.body.append(host2);
    root = createRoot(host2);
    await act(async () => { root!.render(<PlanScreen />); });
    expect(host2.textContent).toMatch(/last edits were not saved because this plan changed/);
    expect(stashed()).not.toBeNull(); // only read: it goes when a save has carried it
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent.at(-1)).toMatchObject({ budget: 777, updatedAt: "2026-12-05T01:05:00Z" });
    expect(stashed()).toBeNull();
  });

  it("★ a merge that cannot be saved (the dates no longer fit) saves nothing, keeps the edits, and names the field", async () => {
    h.sent = [];
    h.refuse = 1;
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    h.plan = p0;
    vi.spyOn(planApi, "get").mockResolvedValue({ plan: { ...p0, endDate: p0.startDate, updatedAt: "2026-12-05T01:05:00Z" } as never });
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    await act(async () => { (document.querySelector("[data-testid=dates]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(host.textContent).toMatch(/do not fit your edits to the dates/);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(h.sent).toHaveLength(1); // no second save was made
  });

  it("★ round 3: an invalid merge shows the saved plan's value, adopts the server copy as the base, and fixing the field saves with the server's stamp (no loop)", async () => {
    sessionStorage.clear();
    h.sent = [];
    h.refuse = 1;
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    h.plan = p0;
    vi.spyOn(planApi, "get").mockResolvedValue({ plan: { ...p0, endDate: "2026-12-12", updatedAt: "2026-12-05T01:05:00Z" } as never });
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    await act(async () => { (document.querySelector("[data-testid=dates]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(host.textContent).toMatch(/do not fit your edits to the dates/);
    expect(host.textContent).toMatch(/the dates: the saved plan has \d+ \w+ to 12 Dec/);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(h.sent).toHaveLength(1); // nothing is sent while it does not fit
    await act(async () => { (document.querySelector("[data-testid=fixdates]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent).toHaveLength(2);
    expect(h.sent[1]).toMatchObject({ startDate: "2026-12-25", endDate: "2026-12-31", updatedAt: "2026-12-05T01:05:00Z" }); // the server's stamp, still checked
    expect(host.textContent).not.toMatch(/do not fit/);
  });

  it("★ round 3: edits restored from a stash that do not fit the saved plan are not saved, and say so", async () => {
    sessionStorage.clear();
    h.sent = [];
    h.refuse = 0;
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1", JSON.stringify({ base: p0, mine: { ...p0, startDate: "2026-12-25", endDate: "2026-12-30" }, at: Date.now() }));
    h.plan = { ...p0, endDate: "2026-12-12", updatedAt: "2026-12-05T01:05:00Z" };
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    expect(host.textContent).toMatch(/do not fit your edits to the dates/);
    expect(host.textContent).toMatch(/the saved plan has \d+ \w+ to 12 Dec/);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(h.sent).toHaveLength(0);
    await act(async () => { (document.querySelector("[data-testid=fixdates]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent[0]).toMatchObject({ endDate: "2026-12-31", updatedAt: "2026-12-05T01:05:00Z" });
  });

  it("★ round 3: every successful save clears the plan-unsaved stash", async () => {
    sessionStorage.clear();
    h.sent = [];
    h.refuse = 0;
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1", JSON.stringify({ base: h.plan, mine: h.plan, at: Date.now() })); // an old stash left behind (merged on mount)
    await act(async () => { root!.render(<PlanScreen />); });
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent).toHaveLength(1);
    expect(stashed()).toBeNull();
  });

  it("★ round 4: a held restore survives a reload (the stash is only read), and a save removes only the stashes it merged", async () => {
    sessionStorage.clear();
    h.sent = [];
    h.refuse = 0;
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1#old", JSON.stringify({ base: p0, mine: { ...p0, startDate: "2026-12-25", endDate: "2026-12-30" }, at: Date.now() - 1000 }));
    h.plan = { ...p0, endDate: "2026-12-12", updatedAt: "2026-12-05T01:05:00Z" };
    vi.useFakeTimers();
    const mount = async () => { const host = document.createElement("div"); document.body.append(host); root = createRoot(host); await act(async () => { root!.render(<PlanScreen />); }); return host; };
    let host = await mount();
    expect(host.textContent).toMatch(/do not fit your edits to the dates/);
    expect(stashKeys()).toHaveLength(1); // still there (the held merge is kept under this visit)
    await act(async () => { root!.unmount(); });
    host = await mount(); // a reload: the held edits come back
    expect(host.textContent).toMatch(/do not fit your edits to the dates/);
    // an OLD visit's leave-save fails late and writes its own stash
    sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1#late", JSON.stringify({ base: p0, mine: { ...p0, name: "Late" }, at: Date.now() - 500 }));
    await act(async () => { (document.querySelector("[data-testid=fixdates]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent).toHaveLength(1);
    expect(stashKeys()).toEqual(["plan-unsaved:u1:o1:b1:p1#late"]); // the merged one is gone, the late one is kept
  });

  it("★ round 4: a leave-save that succeeds clears the stash it merged", async () => {
    sessionStorage.clear();
    h.sent = [];
    h.refuse = 0;
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1#old", JSON.stringify({ base: p0, mine: { ...p0, name: "Kept" }, at: Date.now() - 1000 }));
    h.plan = { ...p0, updatedAt: "2026-12-05T01:05:00Z" };
    vi.spyOn(planApi, "update").mockResolvedValue({ plan: { ...p0, updatedAt: "2026-12-05T01:09:00Z" } as never });
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    expect(stashKeys()).toHaveLength(1);
    await act(async () => { root!.unmount(); }); // leaves before the autosave: the leave-save goes out
    await act(async () => { await Promise.resolve(); });
    expect(stashKeys()).toEqual([]);
  });

  const mountPage = async () => { const host = document.createElement("div"); document.body.append(host); root = createRoot(host); await act(async () => { root!.render(<PlanScreen />); }); return host; };
  const stashAt = (sid: string, mine: object, at: number, p0: object) => sessionStorage.setItem(`plan-unsaved:u1:o1:b1:p1#${sid}`, JSON.stringify({ base: p0, mine: { ...p0, ...mine }, at }));

  it("★ round 5: when two stashes clash on a field the NEWER edit wins, whatever order they were written in", async () => {
    sessionStorage.clear();
    h.sent = []; h.refuse = 0; h.user = "u1";
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    stashAt("written-last-edited-first", { name: "Old name" }, Date.now() - 5000, p0);
    stashAt("written-first-edited-last", { name: "New name" }, Date.now() - 1000, p0);
    h.plan = { ...p0, updatedAt: "2026-12-05T01:05:00Z" };
    vi.useFakeTimers();
    const host = await mountPage();
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent[0]).toMatchObject({ name: "New name" });
    expect(host.textContent).not.toMatch(/changed in both places/); // two of the person's own stashes are not "the other version"
  });

  it("★ round 5: a held merge from a live 409 is stashed at once, so a reload keeps it", async () => {
    sessionStorage.clear();
    h.sent = []; h.refuse = 1; h.user = "u1";
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    h.plan = p0;
    vi.spyOn(planApi, "get").mockResolvedValue({ plan: { ...p0, endDate: "2026-12-12", updatedAt: "2026-12-05T01:05:00Z" } as never });
    vi.useFakeTimers();
    await mountPage();
    await act(async () => { (document.querySelector("[data-testid=dates]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(stashKeys()).toHaveLength(1); // the page is still open
  });

  it("★ round 5: another person in the same tab gets none of the previous person's stash", async () => {
    sessionStorage.clear();
    h.sent = []; h.refuse = 0; h.user = "u2";
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    stashAt("v", { name: "Theirs" }, Date.now(), p0); // u1's
    h.plan = p0;
    vi.useFakeTimers();
    const host = await mountPage();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(h.sent).toHaveLength(0);
    expect(host.textContent).not.toMatch(/last edits were not saved/);
    h.user = "u1";
  });

  it("★ round 5: a stash older than a day is ignored", async () => {
    sessionStorage.clear();
    h.sent = []; h.refuse = 0; h.user = "u1";
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    stashAt("v", { name: "Stale" }, Date.now() - 25 * 3600 * 1000, p0);
    h.plan = p0;
    vi.useFakeTimers();
    const host = await mountPage();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(h.sent).toHaveLength(0);
    expect(host.textContent).not.toMatch(/last edits were not saved/);
  });

  it("★ round 6: once a workspace switch has begun, the open page's leave neither sends nor stashes (and a refusal that lands later stashes nothing)", async () => {
    sessionStorage.clear();
    h.sent = []; h.refuse = 0; h.user = "u1";
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    h.plan = p0;
    let refuse!: () => void;
    const update = vi.spyOn(planApi, "update").mockReturnValue(new Promise((_, rej) => { refuse = () => rej(new ApiError("PLAN_CHANGED", "changed", 409)); }));
    update.mockClear();
    vi.useFakeTimers();
    // a leave-save already in flight when the switch begins: its refusal must not stash
    await mountPage();
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    await act(async () => { root!.unmount(); });
    expect(update).toHaveBeenCalledTimes(1); // an ordinary leave sends
    const token = beginScopeChange();
    await act(async () => { refuse(); await Promise.resolve(); });
    expect(stashKeys()).toEqual([]);
    // a page open when the switch begins: not sent, not stashed
    update.mockClear();
    abortScopeChange(token); // (the first switch is over for this test's purposes)
    await mountPage();
    const token2 = beginScopeChange();
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    await act(async () => { root!.unmount(); });
    expect(update).not.toHaveBeenCalled();
    expect(stashKeys()).toEqual([]);
    abortScopeChange(token2);
  });

  it("★ round 6: a held merge on a page that a switch has made stale is not stashed", async () => {
    sessionStorage.clear();
    h.sent = []; h.refuse = 1; h.user = "u1";
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    h.plan = p0;
    vi.spyOn(planApi, "get").mockResolvedValue({ plan: { ...p0, endDate: "2026-12-12", updatedAt: "2026-12-05T01:05:00Z" } as never });
    vi.useFakeTimers();
    await mountPage();
    await act(async () => { (document.querySelector("[data-testid=dates]") as HTMLElement).click(); });
    const token = beginScopeChange();
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent).toHaveLength(0); // nothing went out under the new scope
    expect(stashKeys()).toEqual([]);
    abortScopeChange(token);
  });

  it("★ round 6: a restored stash that fails again is written with the time of that write, so its 24h restarts", async () => {
    sessionStorage.clear();
    h.sent = []; h.refuse = 0; h.user = "u1";
    const p0 = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    stashAt("old", { name: "Back" }, Date.now() - 23 * 3600 * 1000, p0);
    h.plan = { ...p0, updatedAt: "2026-12-05T01:05:00Z" };
    vi.spyOn(planApi, "update").mockRejectedValue(new ApiError("PLAN_CHANGED", "changed", 409));
    vi.useFakeTimers();
    await mountPage();
    await act(async () => { root!.unmount(); }); // leaves with the restored edits unsaved; the leave-save is refused
    await act(async () => { await Promise.resolve(); });
    const kept = JSON.parse(sessionStorage.getItem(stashKeys()[0]!)!) as { at: number };
    expect(Date.now() - kept.at).toBeLessThan(60_000);
  });

  it("★ leaving the page while a 409 is being read: no timer fires afterwards, and the edits are kept for the next visit", async () => {
    sessionStorage.clear();
    h.sent = [];
    h.refuse = 1;
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    let release!: () => void;
    vi.spyOn(planApi, "get").mockReturnValue(new Promise((r) => { release = () => r({ plan: { ...(h.plan as object), name: "Server", updatedAt: "2026-12-05T01:05:00Z" } as never }); }));
    vi.spyOn(planApi, "update").mockRejectedValue(new Error("offline"));
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); }); // the save is refused, the re-read is pending
    await act(async () => { root!.unmount(); });
    await act(async () => { release(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(h.sent).toHaveLength(1);
    expect(stashed()).not.toBeNull();
  });

  it("★ the re-read of a refused save fails: the edits are kept for the next visit", async () => {
    sessionStorage.clear();
    h.sent = [];
    h.refuse = 1;
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    vi.spyOn(planApi, "get").mockRejectedValue(new Error("offline"));
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(stashed()).not.toBeNull();
  });

  it("an edit does not move the stamp the page sends", async () => {
    h.sent = [];
    h.refuse = 0;
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent[0]!.updatedAt).toBe("2026-12-05T01:00:00Z");
  });
});

describe("leaving the plan page while a sign-out is out (review of #1224)", () => {
  it("★still saves, keeps what could not be saved when the sign-out then fails, and the next visit saves too", async () => {
    const { AuthProvider, useAuth } = await vi.importActual<typeof import("@/providers/auth-provider")>("@/providers/auth-provider");
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    let auth!: ReturnType<typeof useAuth>;
    function Grab() {
      const value = useAuth();
      React.useEffect(() => { auth = value; });
      return null;
    }
    const app = createRoot(document.createElement("div"));
    await act(async () => { app.render(<QueryClientProvider client={new QueryClient()}><AuthProvider><Grab /></AuthProvider></QueryClientProvider>); });
    const mountPage = async () => { const host = document.createElement("div"); document.body.append(host); root = createRoot(host); await act(async () => { root!.render(<PlanScreen />); }); };
    let fail!: () => void;
    h.logout = () => new Promise<void>((_, no) => (fail = () => no(new Error("no"))));
    sessionStorage.clear();
    h.sent = []; h.refuse = 0; h.user = "u1";
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    const update = vi.spyOn(planApi, "update").mockRejectedValue(new ApiError("INTERNAL", "down", 503));
    update.mockClear();
    vi.useFakeTimers();
    await mountPage();
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    let leaving!: Promise<void>[];
    await act(async () => { leaving = [auth.logout(), auth.logout()]; });
    await act(async () => { root!.unmount(); await Promise.resolve(); }); // navigates away while the request is out
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0]![0]).toMatchObject({ budget: 777 });
    expect(stashed()).not.toBeNull();
    await act(async () => { fail(); await Promise.all(leaving); });
    expect(stashed()).not.toBeNull();
    update.mockClear();
    await mountPage();
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    await act(async () => { root!.unmount(); await Promise.resolve(); });
    expect(update).toHaveBeenCalledTimes(1);
    act(() => app.unmount());
  });
});
