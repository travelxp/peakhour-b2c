// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", () => ({ api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => null }));

import { ReuseNext } from "./reuse-next";

const rec = (channel: string, band: "green" | "amber" | "grey", rationale: string) => ({ channel, band, rationale });
const FIT_URL = "/v1/content/newsletter/issues/d1/fit";
const QUOTE = { totalPeaks: 160, channels: [{ channel: "instagram", kind: "post", pieces: 2, peaks: 40 }, { channel: "linkedin", kind: "post", pieces: 2, peaks: 40 }, { channel: "x", kind: "post", pieces: 3, peaks: 80 }] };
let fitReply: () => Promise<unknown>;

async function mountWith(reuseState: "loading" | "error" | "ready") {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ host, root });
  await act(async () => root.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ReuseNext draftId="d1" reused={[]} reuseState={reuseState} onWrite={vi.fn()} /></QueryClientProvider>));
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  return { host };
}

const mounted: Array<{ host: HTMLDivElement; root: Root }> = [];
async function mount(reused: Array<{ channel: string; state: "posted" | "scheduled" | "waiting"; at: string | null }> = [], onWrite = vi.fn()) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ host, root });
  await act(async () => root.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ReuseNext draftId="d1" reused={reused} onWrite={onWrite} /></QueryClientProvider>));
  // the fit is read first, then the price of the channels it names
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  return { host, onWrite };
}

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  fitReply = async () => ({ channels: [rec("instagram", "green", "Posts with people in them do well for you"), rec("linkedin", "green", "Strong fit"), rec("x", "amber", "Long stories get few views")] });
  get.mockImplementation((url: string) => (url === FIT_URL ? fitReply() : Promise.resolve(QUOTE)));
});
afterEach(() => {
  for (const m of mounted.splice(0)) {
    act(() => m.root.unmount());
    m.host.remove();
  }
});

describe("Where to use it next", () => {
  it("lists each channel with its fit and price, and prices the writing of the good fits together", async () => {
    const { host } = await mount();
    expect(host.textContent).toContain("Good fit");
    expect(host.textContent).toContain("Could work");
    expect(host.textContent).toContain("40 Peaks");
    expect(host.textContent).toContain("80 Peaks");
    const write = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Write 2 versions"))!;
    expect(write.textContent).toContain("80 Peaks");
    expect(host.textContent).toContain("Nothing is posted.");
  });

  it("★the page reads the fit with a GET and never POSTs (a POST writes a row and can run a model)", async () => {
    await mount();
    expect(get.mock.calls.map((c) => c[0])).toContain(FIT_URL);
    expect(post).not.toHaveBeenCalled();
  });

  it("★a channel already used says Used and is left out of what the button writes", async () => {
    const { host } = await mount([{ channel: "linkedin", state: "posted", at: "2026-11-06T00:00:00Z" }]);
    expect(host.textContent).toContain("Used");
    const write = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Write 1 version"))!;
    expect(write.textContent).toContain("40 Peaks");
  });

  it("★an article already written from the issue marks its channel Used, even while it waits for approval", async () => {
    const { host } = await mount([{ channel: "instagram", state: "waiting", at: null }]);
    expect(host.textContent).toContain("Used");
    expect(Array.from(host.querySelectorAll("button")).some((b) => b.textContent?.includes("Write 1 version"))).toBe(true);
  });

  it("★the button hands the sheet exactly the channels it priced", async () => {
    const { host, onWrite } = await mount([{ channel: "linkedin", state: "posted", at: null }]);
    const write = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Write 1 version"))!;
    await act(async () => write.click());
    expect(onWrite).toHaveBeenCalledWith(["instagram"]);
  });

  it("★a good-fit channel with no price is left out of the pick and the total, so button, sheet and charge agree", async () => {
    get.mockImplementation((url: string) => (url === FIT_URL ? fitReply() : Promise.resolve({ ...QUOTE, channels: [QUOTE.channels[0], { channel: "linkedin", kind: "none", pieces: 0, peaks: 0 }, QUOTE.channels[2]] })));
    const { host, onWrite } = await mount();
    const write = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Write 1 version"))!;
    expect(write.textContent).toContain("40 Peaks");
    await act(async () => write.click());
    expect(onWrite).toHaveBeenCalledWith(["instagram"]);
  });

  it("★nothing can be written until what the issue was already used for is known; an error says the state is unknown", async () => {
    const host1 = (await mountWith("loading")).host;
    expect((Array.from(host1.querySelectorAll("button")).find((b) => b.textContent?.includes("Write 2 versions")) as HTMLButtonElement).disabled).toBe(true);
    const host2 = (await mountWith("error")).host;
    expect(host2.textContent).toContain("Couldn't check what this issue was already used for");
    expect((Array.from(host2.querySelectorAll("button")).find((b) => b.textContent?.includes("Write 2 versions")) as HTMLButtonElement).disabled).toBe(true);
  });

  it("★no price means nothing can be written yet, with Try again, never a free button", async () => {
    get.mockImplementation((url: string) => (url === FIT_URL ? fitReply() : Promise.reject(new Error("no price"))));
    const { host } = await mount();
    expect(host.textContent).toContain("Couldn't get the price, so nothing can be written yet.");
    const write = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Write 2 versions"))!;
    expect(write.disabled).toBe(true);
  });

  it("a failed fit check is an error, not 'no channels connected'", async () => {
    fitReply = () => Promise.reject(new Error("down"));
    const { host } = await mount();
    expect(host.querySelector("[role=alert]")).not.toBeNull();
    expect(host.textContent).not.toContain("No channels connected");
  });

  it("with no channel connected, says so", async () => {
    fitReply = async () => ({ channels: [] });
    const { host } = await mount();
    expect(host.textContent).toContain("No channels connected");
  });
});
