// @vitest-environment jsdom
/**
 * The Orders picker draws only once the business zone is KNOWN: a picker built on a pending, failed or unset zone would cap "today" on a guess (the browser's).
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ state: { zone: null as string | null, status: "pending" as "pending" | "ready" | "error", unset: false, retry: () => undefined } }));
vi.mock("@/hooks/use-when-zone", () => ({ useWhenZoneState: () => h.state }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: (p: { timeZone: string | null }) => <div data-slot="picker">{String(p.timeZone)}</div> }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { OrdersWindowPicker } = await import("./orders-window-picker");

function draw(): string {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<OrdersWindowPicker />));
  const html = host.innerHTML;
  act(() => root.unmount());
  return html;
}

describe("OrdersWindowPicker", () => {
  it("draws nothing while the zone is pending, failed or unset", () => {
    h.state = { zone: null, status: "pending", unset: false, retry: () => undefined };
    expect(draw()).toBe("");
    h.state = { zone: null, status: "error", unset: false, retry: () => undefined };
    expect(draw()).toBe("");
    h.state = { zone: null, status: "ready", unset: true, retry: () => undefined };
    expect(draw()).toBe("");
  });
  it("draws with the business zone once it is known", () => {
    h.state = { zone: "Asia/Kolkata", status: "ready", unset: false, retry: () => undefined };
    expect(draw()).toContain("Asia/Kolkata");
  });
});
