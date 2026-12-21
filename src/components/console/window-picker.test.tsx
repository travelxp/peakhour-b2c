// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ replace: vi.fn(), query: "window=custom&from=2026-12-01&to=2026-12-10" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: h.replace }),
  usePathname: () => "/x",
  useSearchParams: () => new URLSearchParams(h.query),
}));
const { WindowPicker } = await import("./window-picker");

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  h.replace.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const today = () => new Date().toISOString().slice(0, 10);
const type = (el: HTMLInputElement, v: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });

describe("WindowPicker noFuture", () => {
  it("stops both custom dates at today, and clamps a later `to` to today", async () => {
    await act(async () => root.render(<WindowPicker noFuture />));
    const from = container.querySelector("#window-from") as HTMLInputElement;
    const to = container.querySelector("#window-to") as HTMLInputElement;
    expect(to.max).toBe(today());
    expect(from.max).toBe("2026-12-10");
    type(to, "2999-01-01");
    expect(String(h.replace.mock.calls.at(-1)?.[0])).toContain(`to=${today()}`);
  });
  it("without it the inputs are as before: no cap on `to`", async () => {
    await act(async () => root.render(<WindowPicker />));
    expect((container.querySelector("#window-to") as HTMLInputElement).max).toBe("");
  });
});
