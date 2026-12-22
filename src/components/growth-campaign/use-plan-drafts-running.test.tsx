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

const { PLANS_KEY, usePlanDrafts, useStartedPlans } = await import("./use-plan-drafts");
const { useStartClock } = await import("./use-start-clock");
const { startedHeadline, START_SLOW_LINE } = await import("@/lib/plan-started");
type CampaignPlan = import("@/lib/api/campaign-plan").CampaignPlan;

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.useRealTimers(); });

const plan = (id: string, status: string, start?: unknown) => ({ id, status, start }) as unknown as CampaignPlan;

function Lists() {
  const d = usePlanDrafts();
  const s = useStartedPlans();
  return <p>{`drafts:${d.drafts.map((p) => p.id).join(",")}|started:${s.plans.map((p) => p.id).join(",")}`}</p>;
}

describe("B12: a plan whose Start is running is listed as started, never as a draft", () => {
  it("★a draft with a fresh in_progress record is in the started list only; a stale one is a draft again; a plain draft stays a draft", () => {
    const fresh = { at: new Date().toISOString(), outcome: "in_progress", channels: [] };
    const old = { at: new Date(Date.now() - 20 * 60_000).toISOString(), outcome: "in_progress", channels: [] };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData([PLANS_KEY, "b1", "list"], { plans: [plan("run", "draft", fresh), plan("plain", "draft"), plan("old", "draft", old), plan("done", "started", { at: "x", outcome: "all_started", channels: [] })] });
    const el = document.createElement("div");
    root = createRoot(el);
    act(() => root!.render(<QueryClientProvider client={qc}><Lists /></QueryClientProvider>));
    expect(el.textContent).toBe("drafts:plain,old|started:run,done");
  });
});

describe("B9: the page re-renders when the ten minutes pass", () => {
  it("★says Starting now, then (with no new read) the taking-longer line once start.at + the limit has passed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T10:00:00Z"));
    const p = plan("p", "starting", { at: "2026-12-22T09:55:00Z", outcome: "in_progress", channels: [] });
    function Line() { const clock = useStartClock(p); return <p>{startedHeadline(p as never, clock)}</p>; }
    const el = document.createElement("div");
    root = createRoot(el);
    act(() => root!.render(<Line />));
    expect(el.textContent).toContain("Starting now");
    act(() => { vi.advanceTimersByTime(4 * 60_000); });
    expect(el.textContent).toContain("Starting now");
    act(() => { vi.advanceTimersByTime(2 * 60_000); });
    expect(el.textContent).toBe(START_SLOW_LINE);
  });
});
