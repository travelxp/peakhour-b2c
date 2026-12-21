// @vitest-environment jsdom
/** The Peaks overview when the business's time zone cannot be read: an error with a retry, not "Reading your use…" for ever. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ state: "failed" as string, retry: vi.fn(), win: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/hooks/use-inbox-desk", () => ({ useTeamClock: () => ({ zone: "Asia/Kolkata", ready: h.state === "ready", state: h.state, businessKey: "b1", retry: h.retry }) }));
vi.mock("@/hooks/use-credits", () => ({
  spendableCap: (b: { hardCap: number }) => b.hardCap,
  useCreditsBalance: () => ({ data: { unlimited: false, state: "ok", remaining: 100, hardCap: 200, resetAt: null }, isError: false, isLoading: false, refetch: vi.fn() }),
  useCreditsWindow: (w: unknown) => {
    h.win(w);
    return { data: undefined, isError: false, isLoading: true, refetch: vi.fn() };
  },
}));
const { PeaksOverview } = await import("./peaks-overview");

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  h.retry.mockReset();
  h.win.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("PeaksOverview and the business's zone", () => {
  it("says the zone could not be read and retries it", async () => {
    h.state = "failed";
    await act(async () => root.render(<PeaksOverview />));
    expect(host.textContent).not.toContain("Reading your use");
    const retry = [...host.querySelectorAll("button")].find((b) => /try again|retry/i.test(b.textContent ?? ""))!;
    act(() => retry.click());
    expect(h.retry).toHaveBeenCalled();
  });
  it("a business-less session reads the window in the default zone instead of waiting", async () => {
    h.state = "no-business";
    await act(async () => root.render(<PeaksOverview />));
    expect(h.win.mock.calls.at(-1)?.[0]).toMatchObject({ ready: true });
  });
});
