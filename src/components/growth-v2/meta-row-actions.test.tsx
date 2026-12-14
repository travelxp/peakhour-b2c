// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-B4: Pause and Switch on on an Instagram and Facebook row of the Campaigns table. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });
const h = vi.hoisted(() => ({ canSpend: true as boolean | undefined, canPause: true as boolean | undefined, setStatus: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => h.canSpend }));
vi.mock("@/components/growth-campaign/use-can-pause", async (orig) => ({ ...(await orig<typeof import("@/components/growth-campaign/use-can-pause")>()), useCanPause: () => h.canPause }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { setStatus: (...a: unknown[]) => h.setStatus(...a) } }));

const { MetaRowActions, MetaRowManage } = await import("./meta-row-actions");
let root: Root | undefined;
async function mount(p: Partial<React.ComponentProps<typeof MetaRowActions>>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><MetaRowActions id="p1" name="Hampers" status="ACTIVE" pauseOnly={false} outside={false} businessId="B1" {...p} /></QueryClientProvider>); });
}
const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")) as HTMLButtonElement | undefined;
beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => { h.canSpend = true; h.canPause = true; h.setStatus.mockReset().mockResolvedValue({}); });
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("MetaRowActions", () => {
  it("Pause calls the campaign status route at once", async () => {
    await mount({});
    await act(async () => { button(/^Pause campaign Hampers/)!.click(); });
    expect(h.setStatus).toHaveBeenCalledWith("campaign", "p1", "PAUSED");
  });
  it("★Switch on asks first (it spends), and only then calls the route", async () => {
    await mount({ status: "PAUSED" });
    await act(async () => { button(/^Switch on campaign Hampers/)!.click(); });
    expect(h.setStatus).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Start campaign "Hampers"?');
    await act(async () => { button(/Yes, start it/)!.click(); });
    expect(h.setStatus).toHaveBeenCalledWith("campaign", "p1", "ACTIVE");
  });
  it("★a pause-only account's paused campaign has no Switch on, but its running one can be paused; a campaign made in Meta Ads Manager has no switch at all", async () => {
    await mount({ status: "PAUSED", pauseOnly: true });
    expect(document.body.textContent).toBe("");
    act(() => root?.unmount()); document.body.replaceChildren();
    await mount({ status: "ACTIVE", pauseOnly: true });
    expect(button(/^Pause campaign/)).toBeTruthy();
    act(() => root?.unmount()); document.body.replaceChildren();
    await mount({ outside: true });
    expect(document.body.textContent).toBe("");
  });
  it("a viewer cannot pause; a non-owner cannot switch on", async () => {
    h.canPause = false;
    await mount({});
    expect(button(/^Pause campaign/)!.disabled).toBe(true);
    act(() => root?.unmount()); document.body.replaceChildren();
    h.canSpend = false;
    await mount({ status: "PAUSED" });
    expect(button(/^Switch on campaign/)!.disabled).toBe(true);
  });
});

describe("MetaRowManage", () => {
  const render = async (el: React.ReactElement) => {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>); });
  };
  it("★a Peakhour campaign Meta did not list (an ad account the business has not enabled) says where to pause it; nothing while loading, and nothing for one made in Meta Ads Manager", async () => {
    await render(<MetaRowManage row={{ id: "1", name: "Hampers" }} live={undefined} liveReady businessId="B1" />);
    expect(document.body.textContent).toBe("Pause it from its page");
    act(() => root?.unmount()); document.body.replaceChildren();
    await render(<MetaRowManage row={{ id: "1", name: "Hampers" }} live={undefined} liveReady={false} businessId="B1" />);
    expect(document.body.textContent).toBe("");
    act(() => root?.unmount()); document.body.replaceChildren();
    await render(<MetaRowManage row={{ id: "m1", name: "Made outside", outside: { account: "a", accountName: "A" } }} live={undefined} liveReady businessId="B1" />);
    expect(document.body.textContent).toBe("");
  });
  it("a row Meta listed gets its Pause button", async () => {
    await render(<MetaRowManage row={{ id: "1", name: "Hampers", platformCampaignId: "p1" }} live={{ status: "ACTIVE", pauseOnly: false }} liveReady businessId="B1" />);
    expect(button(/^Pause campaign Hampers/)).toBeTruthy();
  });
});
