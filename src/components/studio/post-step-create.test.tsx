// @vitest-environment jsdom
/** Write it in Create beside Post it: once a post may be on its way, Create must not offer the same picture again. The scheduler and Studio clients are replaced. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({ commitPlan: vi.fn(), publishItemNow: vi.fn(), listItems: vi.fn(), cancelPlan: vi.fn(), handoffOrganic: vi.fn(), confirmHandoff: vi.fn() }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZoneState: () => ({ zone: "Asia/Kolkata", ready: true, failed: false, unset: false, retry: () => {} }), useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("@/lib/scheduler/client", () => ({ scheduler: h }));
vi.mock("@/components/scheduler/scheduler-composer", () => ({ SchedulerComposer: () => null }));
vi.mock("@/lib/api/creative-studio", async (real) => ({ ...(await real<object>()), studioApi: h }));
vi.mock("next/link", () => ({ default: ({ prefetch, href, children, ...rest }: { prefetch?: boolean; href: string; children: React.ReactNode }) => <a href={href} data-prefetch={String(prefetch)} {...rest}>{children}</a> }));

const { PostStep } = await import("./post-step");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const size = (id: string, channel: string) => ({ id, key: `${channel}_feed`, channel, label: "Feed post", width: 1080, height: 1350 });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const createLink = () => [...host.querySelectorAll("a")].find((a) => a.textContent === "Write it in Create");
async function postIt() {
  const b = [...host.querySelectorAll("button")].find((x) => x.textContent === "Post it")!;
  await act(async () => b.click());
  await settle();
}

beforeEach(async () => {
  for (const f of Object.values(h)) f.mockReset().mockResolvedValue({});
  h.handoffOrganic.mockResolvedValue({ caption: { text: "Flat 20% off" }, media: [{ versionId: "a", url: "https://m/a.png" }, { versionId: "b", url: "https://m/b.png" }] });
  h.commitPlan.mockResolvedValue({ planId: "p1" });
  h.listItems.mockResolvedValue({ items: [{ _id: "i1", channel: "instagram", status: "queued" }, { _id: "i2", channel: "linkedin", status: "queued" }] });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={qc}><PostStep creativeId="c1" versions={[size("a", "instagram"), size("b", "linkedin")]} headlineFallback="" chosenUse="post" onBack={() => {}} onClose={() => {}} /></QueryClientProvider>));
  await settle();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Write it in Create beside Post it", () => {
  it("is offered before anything is sent, and is never prefetched (its address holds the caption being typed)", () => {
    expect(createLink()!.getAttribute("href")).toContain("channel=instagram");
    expect(createLink()!.getAttribute("data-prefetch")).toBe("false");
  });
  it("★is gone while the post is going out", async () => {
    h.commitPlan.mockReturnValue(new Promise(() => {}));
    await postIt();
    expect(h.commitPlan).toHaveBeenCalledTimes(1);
    expect(createLink()).toBeUndefined();
  });
  it("★stays gone when one channel went out and the other failed: the scheduler may still send that one", async () => {
    h.publishItemNow.mockImplementation(async (id: string) => ({ published: id === "i1" }));
    await postIt();
    expect(host.querySelector("[role=alert]")).not.toBeNull();
    expect(createLink()).toBeUndefined();
  });
  it("comes back when the api refused the post, so nothing was planned; an answer that was lost may have been", async () => {
    h.commitPlan.mockRejectedValueOnce(new ApiError("NO", "Not now.", 409));
    await postIt();
    expect(createLink()).toBeDefined();
    h.commitPlan.mockRejectedValueOnce(new ApiError("GONE", "x", 502));
    await postIt();
    expect(createLink()).toBeUndefined();
  });
});
