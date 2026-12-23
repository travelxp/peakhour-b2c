// @vitest-environment jsdom
/**
 * CAMPSET: the page asks the api to check the channel's own manager for changes in the background, once, and says so when the check could not be made. A failed check is never shown as "no changes".
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { sync } = vi.hoisted(() => ({ sync: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(""), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({ ...(await orig<typeof import("@/lib/api/campaign-edit")>()), campaignEditApi: { sync, changes: vi.fn(async () => ({ entries: [], more: false })) } }));

const { SyncFailedLine, useNativeSync } = await import("./campaign-edit-screen");

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });
beforeEach(() => sync.mockReset());

type Detail = { channel: string; id: string; account?: string };
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
/** Mounts the hook and exposes its latest value. */
async function mount(detail: Detail, qc = new QueryClient(), opts: { busyRetryMs?: number } = {}) {
  const out: { current?: ReturnType<typeof useNativeSync> } = {};
  function Probe() { const v = useNativeSync(detail as never, opts); React.useEffect(() => { out.current = v; }); return null; }
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
  await flush();
  return { out, qc };
}

describe("useNativeSync", () => {
  it("asks once when the page opens, with the ad account, and re-reads the changes when it answers", async () => {
    sync.mockResolvedValue({ outcome: "changed", settings: ["dailyBudget"] });
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { out } = await mount({ channel: "meta", id: "120", account: "act_1" }, qc);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync).toHaveBeenCalledWith("meta", "120", "act_1");
    expect(spy).toHaveBeenCalledWith({ queryKey: ["growth-campaign-changes", "meta", "120"] });
    expect(out.current!.failed).toBe(false);
  });
  it("a check the api could not make is failed (never no changes), and Retry asks again", async () => {
    sync.mockResolvedValue({ outcome: "unreadable", reason: "timeout" });
    const { out } = await mount({ channel: "meta", id: "120", account: "act_1" });
    expect(out.current!.failed).toBe(true);
    sync.mockResolvedValue({ outcome: "unchanged" });
    await act(async () => { out.current!.retry(); });
    await flush();
    expect(sync).toHaveBeenCalledTimes(2);
    expect(out.current!.failed).toBe(false);
  });
  it("a busy answer is asked once more, and a second busy is a failed check", async () => {
    sync.mockResolvedValueOnce({ outcome: "busy" }).mockResolvedValueOnce({ outcome: "unchanged" });
    const ok = await mount({ channel: "meta", id: "1", account: "act_1" }, new QueryClient(), { busyRetryMs: 2 });
    expect(sync).toHaveBeenCalledTimes(2);
    expect(ok.out.current!.failed).toBe(false);
    act(() => root?.unmount());
    sync.mockReset();
    sync.mockResolvedValue({ outcome: "busy" });
    const still = await mount({ channel: "google", id: "2" }, new QueryClient(), { busyRetryMs: 2 });
    await flush();
    expect(sync).toHaveBeenCalledTimes(2);
    expect(still.out.current!.failed).toBe(true);
  });
  it("a channel whose values are not read from the channel is never asked", async () => {
    const { out } = await mount({ channel: "linkedin", id: "9" });
    expect(sync).not.toHaveBeenCalled();
    expect(out.current!.failed).toBe(false);
  });
});

// NOTE: a request that itself throws (m.isError) is not simulated here. Tried a rejected promise, an async throw, a sync throw and a timer reject: vitest reports the mock's error as an unhandled test error even though the hook handles it (failed was true). The unreadable outcome above covers the failed path.
describe("one name for the app's manager on the Changes tab", () => {
  it("the Changes row and the failed line both use SYNC_NAME (Facebook Ads Manager, never Meta Ads Manager)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/components/growth-campaign/campaign-edit-screen.tsx", "utf8");
    expect(src).toContain("`Changed in ${SYNC_NAME[detail.channel] ?? manager}: ");
    expect(src).not.toContain("Meta Ads Manager");
  });
});

describe("SyncFailedLine", () => {
  it("names the app's manager, not 'Meta', and offers Retry", async () => {
    const retry = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<SyncFailedLine channel="meta" manager="Meta Ads Manager" onRetry={retry} />); });
    const line = host.querySelector("[role=status]")!;
    expect(line.textContent).toContain("Couldn’t check Facebook Ads Manager for changes");
    expect(line.textContent).not.toMatch(/no changes/i);
    act(() => { (host.querySelector("button") as HTMLButtonElement).click(); });
    expect(retry).toHaveBeenCalled();
  });
});
