// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { draftPlan } = await import("@/lib/api/campaign-plan");
const h = vi.hoisted(() => ({ plan: undefined as unknown, canSpend: true as boolean | undefined, retry: vi.fn(), pending: false }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => h.canSpend }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("./use-plan-context", () => ({ usePlanContext: () => ({ money: (n: number) => `Rs ${n}` }) }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: {}, isPending: false, isError: false, refetch: () => {} }) }));
vi.mock("./use-campaign-detail", () => ({ useCampaignDetail: () => ({ kind: "loading" }) }));
vi.mock("./use-plan-drafts", () => ({
  usePlanEvents: () => ({ data: [] }),
  useUndoPlanEvent: () => ({ isPending: false, mutate: () => {} }),
  usePlan: () => ({ isPending: false, isError: false, data: h.plan }),
  useRetryChannel: () => ({ isPending: h.pending, variables: undefined, mutate: (c: string, o?: { onSuccess?: (r: unknown) => void }) => { h.retry(c); o?.onSuccess?.({ plan: h.plan }); } }),
}));

const { StartedScreen } = await import("./started-screen");
const { toast } = await import("sonner");

const base = draftPlan({ goal: "orders", text: "Sell hampers", budget: 10000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected" } });
const failed = (channels: unknown[], status = "start_failed") => ({ ...base, status, start: { at: "2026-12-05T10:00:00Z", outcome: "rolled_back", channels } });

let root: Root | undefined;
beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => { h.canSpend = true; h.retry.mockReset(); h.pending = false; });
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });
async function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<StartedScreen id="p1" />); });
}
const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")) as HTMLButtonElement | undefined;
const section = (ch: string) => document.querySelector(`section[data-channel=${ch}]`) as HTMLElement;

const channels = () => [
  { channel: "meta", state: "rolled_back", message: "Paused again: LinkedIn was refused.", campaignId: "row1", platformCampaignId: "555", budget: 8500, retryable: true },
  { channel: "linkedin", state: "refused", code: "GROUP_ID", source: "platform", message: "The group is its number in Campaign Manager.", budget: 1500, retryable: true, fix: { target: "settings", settingKey: "group" } },
];

describe("the Started page, per channel", () => {
  it("shows what was made, the channel's own refusal and a Fix link to the setting", async () => {
    h.plan = failed(channels());
    await mount();
    const li = section("linkedin");
    expect(li.textContent).toContain("LinkedIn says: The group is its number in Campaign Manager.");
    expect([...li.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain("/dashboard/growth/campaigns/new/plan?draft=p1&tab=linkedin&setting=group#plan-settings");
    const meta = section("meta");
    expect(meta.textContent).toContain("1 campaign, paused again");
    expect(meta.textContent).not.toContain("Review:"); // paused again: nothing is in review
    expect(meta.querySelector("a[href='/dashboard/growth/campaigns/555?channel=meta']")).not.toBeNull();
  });

  it("★Retry belongs to the channel it is on: it asks first, then retries that one channel only", async () => {
    h.plan = failed(channels());
    await mount();
    await act(async () => { section("linkedin").querySelector<HTMLButtonElement>("button")!.click(); });
    expect(h.retry).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("The other channels are not touched");
    await act(async () => { button(/^start this channel$/i)!.click(); });
    expect(h.retry).toHaveBeenCalledTimes(1);
    expect(h.retry).toHaveBeenCalledWith("linkedin");
    expect(toast.error).toHaveBeenCalled(); // the fake answer still shows it refused: the page says so
  });

  it("★only an owner or admin can retry: others see it disabled, with the reason", async () => {
    h.canSpend = false;
    h.plan = failed(channels());
    await mount();
    expect(button(/linkedin retry/i)!.disabled).toBe(true);
    expect(document.body.textContent).toContain("Only the owner or an admin can start a channel");
  });

  it("no Retry on a channel that is running, may still be live, or on a plan that is not a failed start", async () => {
    h.plan = failed([{ channel: "meta", state: "started", campaignId: "r", retryable: false }, { channel: "linkedin", state: "rollback_failed", message: "It could not be paused.", retryable: false }]);
    await mount();
    expect(button(/retry/i)).toBeUndefined();
    act(() => root?.unmount());
    document.body.replaceChildren();
    h.plan = failed(channels(), "started");
    await mount();
    expect(button(/retry/i)).toBeUndefined();
  });

  it("a channel with no known fix shows its sentence and Retry, but no Fix link", async () => {
    h.plan = failed([{ channel: "google", state: "refused", code: "ADS_HALTED", source: "platform", message: "Ads are paused for this business.", retryable: true }]);
    await mount();
    const g = section("google");
    expect(g.textContent).toContain("Google says: Ads are paused for this business.");
    expect(g.querySelector("a[href*='plan']")).toBeNull();
    expect(button(/google retry/i)).toBeDefined();
  });

  it("Google's several campaigns each get an Open link", async () => {
    h.plan = failed([{ channel: "google", state: "started", campaignIds: ["g1", "g2"], reviewState: "PENDING_REVIEW", retryable: false }, { channel: "tiktok", state: "created_paused", campaignId: "t1", retryable: false }], "started");
    await mount();
    const g = section("google");
    expect(g.textContent).toContain("2 campaigns, running");
    expect(g.textContent).toContain("Review: In review. It cannot show until the channel approves it");
    expect(section("tiktok").textContent).toContain("Review: the channel has not reported one yet");
    expect(g.querySelectorAll("a[href*='?channel=google']")).toHaveLength(2);
  });
});
