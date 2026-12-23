/**
 * @vitest-environment jsdom
 */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));

const { PLANS_KEY, PLAN_POLL_MS, SLOW_POLL_MS, planRefetchMs, usePlanDrafts, useStartedPlans } = await import("./use-plan-drafts");
const { useStartClock } = await import("./use-start-clock");
const { startedHeadline, START_SLOW_LINE } = await import("@/lib/plan-started");
type CampaignPlan = import("@/lib/api/campaign-plan").CampaignPlan;

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.useRealTimers(); });

const plan = (id: string, status: string, start?: unknown, over: Record<string, unknown> = {}) => ({ id, status, start, ...over }) as unknown as CampaignPlan;

function Lists() {
  const d = usePlanDrafts();
  const s = useStartedPlans();
  return <p>{`drafts:${d.drafts.map((p) => p.id).join(",")}|started:${s.plans.map((p) => p.id).join(",")}`}</p>;
}

describe("B12: a plan whose Start is running is listed as started, never as a draft", () => {
  it("★a starting plan (even one past its deadline) is in the started list only; a draft is a draft whatever its old record says", () => {
    const rec = (outcome: string) => ({ at: "2026-12-22T10:00:00Z", deadline: "2026-12-22T10:15:00Z", outcome, channels: [] });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData([PLANS_KEY, "b1", "list"], { plans: [plan("run", "starting", rec("in_progress")), plan("late", "starting", rec("in_progress"), { serverNow: "2026-12-22T11:00:00Z" }), plan("plain", "draft"), plan("old", "draft", rec("in_progress")), plan("done", "started", { at: "x", outcome: "all_started", channels: [] })] });
    const el = document.createElement("div");
    root = createRoot(el);
    act(() => root!.render(<QueryClientProvider client={qc}><Lists /></QueryClientProvider>));
    expect(el.textContent).toBe("drafts:plain,old|started:run,late,done");
  });
});

describe("B8/B9/B13: the page judges a Start on the SERVER's clock", () => {
  const RECEIVED = () => Date.now();
  it("★says Starting now, then (with no new read) the taking-longer line when the SERVER's deadline passes, whatever the browser's own clock says", () => {
    vi.useFakeTimers();
    // the browser's clock is a day ahead of the server's
    vi.setSystemTime(new Date("2026-12-23T10:00:00Z"));
    const p = plan("p", "starting", { at: "2026-12-22T09:55:00Z", deadline: "2026-12-22T10:15:00Z", outcome: "in_progress", channels: [] }, { serverNow: "2026-12-22T10:00:00Z" });
    const received = RECEIVED();
    function Line() { const clock = useStartClock(p, received); return <p>{startedHeadline(p as never, clock)}</p>; }
    const el = document.createElement("div");
    root = createRoot(el);
    act(() => root!.render(<Line />));
    expect(el.textContent).toContain("Starting now");
    act(() => { vi.advanceTimersByTime(14 * 60_000); });
    expect(el.textContent).toContain("Starting now");
    act(() => { vi.advanceTimersByTime(2 * 60_000); });
    expect(el.textContent).toBe(START_SLOW_LINE);
  });
  it("★a deadline further away than a browser timer can wait is clamped, not fired at once", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T10:00:00Z"));
    const spy = vi.spyOn(globalThis, "setTimeout");
    const p = plan("p", "starting", { at: "2026-12-22T10:00:00Z", deadline: "2027-06-22T10:00:00Z", outcome: "in_progress", channels: [] }, { serverNow: "2026-12-22T10:00:00Z" });
    const received = Date.now();
    function Line() { const clock = useStartClock(p, received); return <p>{startedHeadline(p as never, clock)}</p>; }
    const el = document.createElement("div");
    root = createRoot(el);
    act(() => root!.render(<Line />));
    const delays = spy.mock.calls.map((c) => c[1]).filter((d): d is number => typeof d === "number");
    expect(delays.length).toBeGreaterThan(0);
    expect(Math.max(...delays)).toBeLessThanOrEqual(2 ** 31 - 1);
    spy.mockRestore();
  });
});

describe("B9: the plan is asked again until a final status, slowly once it is late", () => {
  const p = (status: string, over: Record<string, unknown> = {}) => plan("p", status, { at: "2026-12-22T10:00:00Z", deadline: "2026-12-22T10:15:00Z", outcome: "in_progress", channels: [] }, { serverNow: "2026-12-22T10:00:00Z", ...over });
  it("★fast while starting, 30 s once past the server's deadline, and NEVER stopped on a non-final status; a final status or no plan ends it", () => {
    const recv = 1_000_000;
    expect(planRefetchMs(p("starting"), recv, recv + 60_000)).toBe(PLAN_POLL_MS);
    expect(planRefetchMs(p("starting"), recv, recv + 16 * 60_000)).toBe(SLOW_POLL_MS);
    expect(planRefetchMs(p("starting"), recv, recv + 99 * 60 * 60_000)).toBe(SLOW_POLL_MS);
    expect(planRefetchMs(p("started"), recv, recv)).toBe(false);
    expect(planRefetchMs(p("start_failed"), recv, recv)).toBe(false);
    expect(planRefetchMs(p("draft"), recv, recv)).toBe(false);
    expect(planRefetchMs(undefined, recv, recv)).toBe(false);
  });
});
