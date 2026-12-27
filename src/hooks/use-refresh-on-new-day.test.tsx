// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SHIFT_RELOAD_GAP_MS, useRefreshOnNewDay } from "./use-activity";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NEXT = "2026-12-21T18:30:00.000Z";
let root: Root;
let host: HTMLElement;
let qc: QueryClient;
let spy: ReturnType<typeof vi.spyOn>;

function Probe({ at }: { at: string | undefined }) {
  useRefreshOnNewDay(at);
  return null;
}
const render = (at: string | undefined) => act(() => root.render(<QueryClientProvider client={qc}><Probe at={at} /></QueryClientProvider>));
const setVisibility = (v: "visible" | "hidden") => Object.defineProperty(document, "visibilityState", { value: v, configurable: true });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-21T18:00:00.000Z"));
  qc = new QueryClient();
  spy = vi.spyOn(qc, "invalidateQueries");
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  setVisibility("visible");
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("the day-change reload", () => {
  it("fires at the api's exact shift time: not before, and not at the browser's own midnight", () => {
    render(NEXT);
    act(() => void vi.advanceTimersByTime(29 * 60_000 + 59_000));
    expect(spy).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1_000));
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it("does nothing without a shift time (no browser zone, no guess)", () => {
    render(undefined);
    act(() => void vi.advanceTimersByTime(48 * 3600_000));
    expect(spy).not.toHaveBeenCalled();
  });
  it("re-arms when the api names a new shift time, and the old one no longer fires", () => {
    render(NEXT);
    render("2026-12-22T18:30:00.000Z");
    act(() => void vi.advanceTimersByTime(31 * 60_000));
    expect(spy).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(24 * 3600_000));
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it("reloads when the tab comes back after the shift time has passed (a sleeping or throttled tab misses its timer)", () => {
    render(NEXT);
    setVisibility("hidden");
    vi.setSystemTime(new Date("2026-12-21T19:00:00.000Z"));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(spy).not.toHaveBeenCalled();
    setVisibility("visible");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it("a tab that comes back BEFORE the shift reloads nothing", () => {
    render(NEXT);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(spy).not.toHaveBeenCalled();
  });
  it("reloads once for one shift time, even when the timer and the tab both fire, or the browser clock runs ahead", () => {
    render(NEXT);
    act(() => void vi.advanceTimersByTime(30 * 60_000));
    expect(spy).toHaveBeenCalledTimes(1);
    // the tab's own check a moment later is the same reload
    act(() => void vi.advanceTimersByTime(10_000));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(spy).toHaveBeenCalledTimes(1);
    // a browser clock that runs ahead meets the same shift time again: one more look after a minute, never a loop
    act(() => void vi.advanceTimersByTime(SHIFT_RELOAD_GAP_MS));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
