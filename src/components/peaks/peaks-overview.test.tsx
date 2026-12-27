// @vitest-environment jsdom
/** The Peaks overview when the business's time zone cannot be read: an error with a retry, not "Reading your use…" for ever. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ state: "failed" as string, retry: vi.fn(), win: vi.fn(), winResult: { data: undefined, isError: false, isLoading: true, error: null } as Record<string, unknown>, refetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/hooks/use-inbox-desk", () => ({ useTeamClock: () => ({ zone: "Asia/Kolkata", ready: h.state === "ready", state: h.state, businessKey: "b1", retry: h.retry }) }));
vi.mock("@/hooks/use-credits", () => ({
  spendableCap: (b: { hardCap: number }) => b.hardCap,
  useCreditsBalance: () => ({ data: { unlimited: false, state: "ok", remaining: 100, hardCap: 200, resetAt: null }, isError: false, isLoading: false, refetch: vi.fn() }),
  useCreditsWindow: (w: unknown) => {
    h.win(w);
    return { ...h.winResult, refetch: h.refetch };
  },
}));
const { PeaksOverview } = await import("./peaks-overview");
const { ApiError } = await import("@/lib/api");

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  h.retry.mockReset();
  h.win.mockReset();
  h.refetch.mockReset();
  h.winResult = { data: undefined, isError: false, isLoading: true, error: null };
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
    expect(host.textContent).toContain("Balance"); // the balance does not depend on the zone and stays
    expect(host.textContent).toContain("100");
    const retry = [...host.querySelectorAll("button")].find((b) => /try again|retry/i.test(b.textContent ?? ""))!;
    act(() => retry.click());
    expect(h.retry).toHaveBeenCalled();
  });
  it("a window the api refuses (400) shows the api's own sentence, with no retry", async () => {
    h.state = "ready";
    h.winResult = { data: undefined, isError: true, isLoading: false, error: new ApiError("VALIDATION_ERROR", "Peaks history is kept for 90 days.", 400) };
    await act(async () => root.render(<PeaksOverview />));
    expect(host.textContent).toContain("Peaks history is kept for 90 days.");
    expect([...host.querySelectorAll("button")].some((b) => /try again|retry/i.test(b.textContent ?? ""))).toBe(false);
  });
  it("any other failure still offers a retry", async () => {
    h.state = "ready";
    h.winResult = { data: undefined, isError: true, isLoading: false, error: new ApiError("BOOM", "boom", 500) };
    await act(async () => root.render(<PeaksOverview />));
    const retry = [...host.querySelectorAll("button")].find((b) => /try again|retry/i.test(b.textContent ?? ""))!;
    act(() => retry.click());
    expect(h.refetch).toHaveBeenCalled();
  });
  it("says why there is no compare when the earlier window is past the kept history", async () => {
    h.state = "ready";
    const block = { from: "2026-12-01", to: "2026-12-07", days: [], total: 0, byPillar: [] };
    h.winResult = { data: { timeZone: "Asia/Kolkata", current: block, prior: null, priorUnavailable: "history", historyFrom: "2026-09-24", historyClipped: true, retentionDays: 90, retentionFrom: "2026-09-24", maxWindowDays: 366 }, isError: false, isLoading: false, error: null };
    await act(async () => root.render(<PeaksOverview />));
    expect(host.textContent).toContain("Peaks history is kept for 90 days.");
  });
  it("a business-less session reads the window in the default zone instead of waiting", async () => {
    h.state = "no-business";
    await act(async () => root.render(<PeaksOverview />));
    expect(h.win.mock.calls.at(-1)?.[0]).toMatchObject({ ready: true });
  });
});
