// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  list: { data: { supported: true, canDecide: true } } as { data?: { supported: boolean; canDecide: boolean } },
  create: { mutate: vi.fn(), isPending: false },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-rails", () => ({ useRails: () => h.list, useCreateRail: () => h.create }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { NewRailButton } = await import("./rails-new");

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<NewRailButton />));
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.list = { data: { supported: true, canDecide: true } };
  h.create = { mutate: vi.fn(), isPending: false };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

describe("New rail", () => {
  it("is drawn only for an owner or admin on a Shopify store", async () => {
    await show();
    expect(btn("New rail")).toBeDefined();
    h.access = { known: true, canDecide: false, canAct: false };
    await show();
    expect(container.textContent).toBe("");
    h.access = { known: true, canDecide: true, canAct: true };
    h.list = { data: { supported: false, canDecide: true } };
    await show();
    expect(container.textContent).toBe("");
    h.list = { data: { supported: true, canDecide: false } };
    await show();
    expect(container.textContent).toBe("");
    h.list = {};
    await show();
    expect(container.textContent).toBe("");
  });

  it("opens only when pressed, says it is free and a draft, and cannot add until a kind is chosen", async () => {
    await show();
    expect(document.querySelector("[role=dialog]")).toBeNull();
    await act(async () => btn("New rail")!.click());
    const dialog = document.querySelector("[role=dialog]")!;
    expect(dialog.textContent).toContain("stays a draft");
    expect(dialog.textContent).toContain("· free");
    expect(btn("Add rail · free")!.disabled).toBe(true);
    expect(h.create.mutate).not.toHaveBeenCalled();
  });

  it("adds the chosen kind with the typed heading as a draft", async () => {
    await show();
    await act(async () => btn("New rail")!.click());
    await act(async () => (document.getElementById("new-rail-trending") as HTMLButtonElement).click());
    const input = document.getElementById("new-rail-title") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "  Hot right now ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => btn("Add rail · free")!.click());
    expect(h.create.mutate).toHaveBeenCalledWith({ railType: "trending", title: "Hot right now" }, expect.anything());
  });

  it("a refused add says why inside the dialog and keeps it open", async () => {
    await show();
    await act(async () => btn("New rail")!.click());
    await act(async () => (document.getElementById("new-rail-bestsellers") as HTMLButtonElement).click());
    await act(async () => btn("Add rail · free")!.click());
    expect(h.create.mutate.mock.calls[0]![0]).toEqual({ railType: "bestsellers" });
    await act(async () => (h.create.mutate.mock.calls[0]![1] as { onError: (e: unknown) => void }).onError({ status: 403 }));
    expect(document.querySelector("[role=dialog] [role=alert]")!.textContent).toContain("Only an owner or admin");
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
  });
});
