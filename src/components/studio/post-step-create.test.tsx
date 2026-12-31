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
vi.mock("@/components/scheduler/scheduler-composer", () => ({ SchedulerComposer: ({ commit }: { commit: (b: object) => Promise<unknown> }) => <button type="button" onClick={() => void commit({}).catch(() => {})}>composer</button> }));
vi.mock("@/lib/api/creative-studio", async (real) => ({ ...(await real<object>()), studioApi: h }));
vi.mock("next/link", () => ({ default: ({ prefetch, href, children, ...rest }: { prefetch?: boolean; href: string; children: React.ReactNode }) => <a href={href} data-prefetch={String(prefetch)} {...rest}>{children}</a> }));

const { PostStep } = await import("./post-step");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
let run = 0; // ids are new for each test: what may have been sent is remembered for the page's life
const size = (id: string, channel: string, format: "feed" | "story" | "reel" = "feed", label = "Feed post") => ({ id: `${id}${run}`, format, channel, label, width: 1080, height: 1350 });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const createLink = () => [...host.querySelectorAll("a")].find((a) => a.textContent === "Write it in Create");
const postIt = () => press("Post it");

beforeEach(async () => {
  for (const f of Object.values(h)) f.mockReset().mockResolvedValue({});
  run += 1;
  h.handoffOrganic.mockResolvedValue({ caption: { text: "Flat 20% off" }, media: [{ versionId: `a${run}`, url: "https://m/a.png" }, { versionId: `b${run}`, url: "https://m/b.png" }] });
  h.commitPlan.mockResolvedValue({ planId: "p1" });
  h.listItems.mockResolvedValue({ items: [{ _id: "i1", channel: "instagram", status: "queued" }, { _id: "i2", channel: "linkedin", status: "queued" }] });
  host = document.body.appendChild(document.createElement("div"));
  await open();
});
async function open(versions = () => [size("a", "instagram"), size("b", "linkedin")]) {
  root = createRoot(host);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={qc}><PostStep creativeId="c1" versions={versions()} headlineFallback="" chosenUse="post" onBack={() => {}} onClose={() => {}} /></QueryClientProvider>));
  await settle();
}
const press = async (text: string) => {
  const b = [...host.querySelectorAll("button")].find((x) => x.textContent === text)!;
  await act(async () => b.click());
  await settle();
};
const reopen = async () => {
  act(() => root.unmount());
  await open();
};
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
  it("★a refusal after a lost answer does not bring it back: the first press may have been planned", async () => {
    h.commitPlan.mockRejectedValueOnce(new ApiError("GONE", "x", 502));
    await postIt();
    h.commitPlan.mockRejectedValueOnce(new ApiError("NO", "Not now.", 409));
    await postIt();
    expect(h.commitPlan).toHaveBeenCalledTimes(2);
    expect(createLink()).toBeUndefined();
  });
  it("★Back, or closing the sheet, and coming again does not bring it back", async () => {
    h.publishItemNow.mockImplementation(async (id: string) => ({ published: id === "i1" }));
    await postIt();
    await reopen();
    expect(createLink()).toBeUndefined();
  });
  it("★Schedule it is guarded as Post it is: gone once sent or lost, back when refused", async () => {
    await press("Pick a time");
    h.commitPlan.mockRejectedValueOnce(new ApiError("NO", "Not now.", 409));
    await press("composer");
    expect(createLink()).toBeDefined();
    h.commitPlan.mockRejectedValueOnce(new Error("network"));
    await press("composer");
    expect(createLink()).toBeUndefined();
  });
  it("★says why for a Story, and never for a Feed picture whose Create button is only held back because it was sent", async () => {
    await postIt();
    expect(createLink()).toBeUndefined();
    expect(host.textContent).not.toContain("Create takes Feed pictures");
    act(() => root.unmount());
    await open(() => [size("r", "instagram", "reel", "Reel")]);
    expect(createLink()).toBeUndefined();
    expect(host.textContent).toContain("This picture is a Reel");
  });
  it.each([["story", "Story", "Stories"], ["reel", "Reel", "Reel pictures"]] as const)("★a %s offers no Post it, no Schedule it and no caption, and says why; it can still go to an ad (owner 2026-12-28)", async (format, label, plural) => {
    const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent);
    expect(buttons()).toEqual(expect.arrayContaining(["Post it", "Pick a time"]));
    act(() => root.unmount());
    await open(() => [size("a", "instagram", format, label), size("b", "facebook", format, label)]);
    expect(createLink()).toBeUndefined();
    for (const gone of ["Post it", "Pick a time", "Post now", "composer"]) expect(buttons()).not.toContain(gone);
    expect(host.querySelector("textarea")).toBeNull();
    expect(host.textContent!.split(`can't post or schedule ${plural} yet`).length).toBe(2);
    expect(buttons()).toEqual(expect.arrayContaining(["Use in an ad", "Save for later"]));
  });
});
