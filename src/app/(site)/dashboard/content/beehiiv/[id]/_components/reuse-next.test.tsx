// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const recommend = vi.fn();
const get = vi.fn();
vi.mock("@/lib/api/repurpose", () => ({ recommendPlatforms: (...a: unknown[]) => recommend(...a) }));
vi.mock("@/lib/api", () => ({ api: { get: (...a: unknown[]) => get(...a) } }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => null }));

import { ReuseNext } from "./reuse-next";

const rec = (channel: string, band: "green" | "amber" | "grey", rationale: string) => ({ channel, band, rationale, fitScore: 50, adapterVersion: "x", tier: "rules" as const });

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
  recommend.mockReset();
  get.mockReset();
  recommend.mockResolvedValue({ platformFitId: "p", connectedChannelsCount: 3, recommendations: [rec("instagram", "green", "Posts with people in them do well for you"), rec("linkedin", "green", "Strong fit"), rec("x", "amber", "Long stories get few views")] });
  get.mockResolvedValue({ totalPeaks: 160, channels: [{ channel: "instagram", kind: "post", pieces: 2, peaks: 40 }, { channel: "linkedin", kind: "post", pieces: 2, peaks: 40 }, { channel: "x", kind: "post", pieces: 3, peaks: 80 }] });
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

  it("★a channel already used says Used and is left out of what the button writes", async () => {
    const { host } = await mount([{ channel: "linkedin", state: "posted", at: "2026-11-06T00:00:00Z" }]);
    expect(host.textContent).toContain("Used");
    const write = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Write 1 version"))!;
    expect(write.textContent).toContain("40 Peaks");
  });

  it("★no price means nothing can be written yet, with Try again, never a free button", async () => {
    get.mockRejectedValue(new Error("no price"));
    const { host } = await mount();
    expect(host.textContent).toContain("Couldn't get the price, so nothing can be written yet.");
    const write = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Write 2 versions"))!;
    expect(write.disabled).toBe(true);
  });

  it("a failed fit check is an error, not 'no channels connected'", async () => {
    recommend.mockRejectedValue(new Error("down"));
    const { host } = await mount();
    expect(host.querySelector("[role=alert]")).not.toBeNull();
    expect(host.textContent).not.toContain("No channels connected");
  });

  it("with no channel connected, says so", async () => {
    recommend.mockResolvedValue({ platformFitId: "p", connectedChannelsCount: 0, recommendations: [] });
    const { host } = await mount();
    expect(host.textContent).toContain("No channels connected");
  });
});
