// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/x",
  useSearchParams: () => new URLSearchParams(""),
}));
const { WindowPicker } = await import("./window-picker");

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("WindowPicker compare prop", () => {
  it("shows the compare switch by default", async () => {
    await act(async () => root.render(<WindowPicker />));
    expect(container.querySelector("[aria-label='Compare with the window before']")).toBeTruthy();
  });
  it("hides it with compare={false} and keeps the window choices", async () => {
    await act(async () => root.render(<WindowPicker compare={false} />));
    expect(container.querySelector("[aria-label='Compare with the window before']")).toBeNull();
    expect(container.querySelector("[aria-label='Time window']")).toBeTruthy();
  });
});
