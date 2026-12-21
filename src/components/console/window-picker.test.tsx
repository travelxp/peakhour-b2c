// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ path: "/x", replace: vi.fn(), query: "window=custom&from=2026-12-01&to=2026-12-10" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: h.replace }),
  usePathname: () => h.path,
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

describe("WindowPicker on the Orders page (Commerce profile)", () => {
  it("offers 7d, 30d and 90d with 30d pressed by default; 28d is not a choice", async () => {
    h.path = "/dashboard/commerce/orders";
    h.query = "";
    await act(async () => root.render(<WindowPicker compare={false} noFuture />));
    const buttons = [...container.querySelectorAll("button")].map((b) => ({ t: b.textContent, on: b.getAttribute("aria-pressed") }));
    expect(buttons.map((b) => b.t)).toEqual(expect.arrayContaining(["7d", "30d", "90d"]));
    expect(buttons.map((b) => b.t)).not.toContain("28d");
    expect(buttons.find((b) => b.t === "30d")?.on).toBe("true");
    h.path = "/x";
    h.query = "window=custom&from=2026-12-01&to=2026-12-10";
  });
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

describe("WindowPicker in a business's zone", () => {
  afterEach(() => vi.useRealTimers());
  it("Custom keeps the business's today when the business is already on the next UTC day", async () => {
    // 12:00 UTC on 10 Dec is 02:00 on 11 Dec in Kiritimati (UTC+14)
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    h.query = "";
    await act(async () => root.render(<WindowPicker noFuture timeZone="Pacific/Kiritimati" />));
    const custom = [...container.querySelectorAll("button")].find((b) => b.textContent === "Custom")!;
    act(() => custom.click());
    expect(String(h.replace.mock.calls.at(-1)?.[0])).toContain("to=2026-12-11");
    h.query = "window=custom&from=2026-12-01&to=2026-12-10";
  });
});

describe("WindowPicker held to what the data can answer", () => {
  it("min on the start date, and a start typed before it is clamped to it", async () => {
    h.query = "window=custom&from=2026-12-01&to=2026-12-10";
    await act(async () => root.render(<WindowPicker minDate="2026-11-20" />));
    const from = container.querySelector("#window-from") as HTMLInputElement;
    expect(from.min).toBe("2026-11-20");
    type(from, "2026-01-01");
    expect(String(h.replace.mock.calls.at(-1)?.[0])).toContain("from=2026-11-20");
  });
  it("a span longer than the maximum is cut: the end moves when the start was typed, the start when the end was", async () => {
    h.query = "window=custom&from=2026-12-01&to=2026-12-10";
    await act(async () => root.render(<WindowPicker maxDays={30} />));
    type(container.querySelector("#window-from") as HTMLInputElement, "2026-01-01");
    expect(String(h.replace.mock.calls.at(-1)?.[0])).toMatch(/from=2026-01-01.*to=2026-01-30/);
    type(container.querySelector("#window-to") as HTMLInputElement, "2026-12-31");
    expect(String(h.replace.mock.calls.at(-1)?.[0])).toMatch(/from=2026-12-02.*to=2026-12-31/);
  });
});
