// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/dashboard/overview",
}));
const { useWindow, DAY_TICK_MS } = await import("./window-picker");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let box: HTMLElement;
const seen: Array<{ from: string; to: string; days: number }> = [];
function Probe({ zone }: { zone: string | null }) {
  const w = useWindow(zone);
  seen.push({ from: w.from, to: w.to, days: w.days });
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  seen.length = 0;
  box = document.createElement("div");
  document.body.appendChild(box);
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe("FIGS: the window follows the business's day", () => {
  it("★across the business-zone midnight the window is recut: from moves with to (never 31 days), in the business zone not UTC", async () => {
    // Kolkata: 2026-12-05 23:59:40 local is 18:29:40Z; midnight local is 18:30Z
    vi.setSystemTime(new Date("2026-12-05T18:29:40.000Z"));
    await act(async () => root.render(<Probe zone="Asia/Kolkata" />));
    const before = seen[seen.length - 1]!;
    expect(before.to).toBe("2026-12-05");
    expect(before.days).toBe(30);
    await act(async () => {
      vi.advanceTimersByTime(DAY_TICK_MS + 20_000);
    });
    const after = seen[seen.length - 1]!;
    expect(after.to).toBe("2026-12-06");
    const span = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000 + 1;
    expect(span(after.from, after.to)).toBe(30);
    expect(after.from).not.toBe(before.from);
  });

  it("the zone, not UTC, decides today: Kolkata is already on the next day at 20:00Z", async () => {
    vi.setSystemTime(new Date("2026-12-05T20:00:00.000Z"));
    await act(async () => root.render(<Probe zone="Asia/Kolkata" />));
    expect(seen[seen.length - 1]!.to).toBe("2026-12-06");
  });
});
