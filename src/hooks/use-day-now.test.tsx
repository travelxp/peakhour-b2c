// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { useDayNow } from "./use-day-now";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * ★NO ZONE, NO DAY TRACKING (owner 2026-12-23): `useDayNow(null)` once fell back to the browser's own zone to decide when the day changed. With no business zone known no date is drawn, so nothing is tracked: no timer, no
 * focus or visibility listener. With a zone it still moves with that zone's day.
 */
function mount(zone: string | null) {
  const Probe = () => <span>{useDayNow(zone)}</span>;
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<Probe />));
  return () => act(() => root.unmount());
}

afterEach(() => vi.restoreAllMocks());

describe("useDayNow", () => {
  it("with no zone it starts no timer and listens to nothing, so it never reads the browser's zone", () => {
    const timer = vi.spyOn(window, "setInterval");
    const listen = vi.spyOn(window, "addEventListener");
    const unmount = mount(null);
    expect(timer).not.toHaveBeenCalled();
    expect(listen.mock.calls.filter(([type]) => type === "focus")).toEqual([]);
    unmount();
  });
  it("with a zone it tracks that zone's day (a timer and a focus listener)", () => {
    const timer = vi.spyOn(window, "setInterval");
    const listen = vi.spyOn(window, "addEventListener");
    const unmount = mount("America/New_York");
    expect(timer).toHaveBeenCalledTimes(1);
    expect(listen.mock.calls.some(([type]) => type === "focus")).toBe(true);
    unmount();
  });
});
