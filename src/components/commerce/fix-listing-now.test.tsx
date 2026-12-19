// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({
  items: [] as Array<Record<string, unknown>>,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const idle = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, data: undefined };
vi.mock("@/hooks/use-commerce-console", () => ({
  useListingQuote: () => ({ ...idle, data: { peaks: 5 } }),
  useListingDraft: () => ({ ...idle, mutate: (_ref: string, o: { onSuccess: (d: unknown) => void }) => o.onSuccess([{ items: h.items }]) }),
  useListingApply: () => idle,
  useListingUndo: () => idle,
}));
vi.mock("@/hooks/use-autonomy-page", () => ({ useOrgRole: () => "owner" }));

const { FixListing } = await import("./fix-listing");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Fix listing shows what the store says now", () => {
  it("puts Now beside each suggested field that has a current value, and says Empty when there is none", () => {
    h.items = [
      { field: "seo_title", value: "New title", current: "Old title" },
      { field: "description", value: "New text", current: null },
      { field: "category", value: "gid://c/1", label: "Home > Jars" },
    ];
    act(() => root.render(<FixListing productId="p1" />));
    act(() => [...container.querySelectorAll("button")].find((b) => b.textContent === "Write it")!.click());
    const nows = [...container.querySelectorAll('[data-slot="listing-now"]')].map((n) => n.textContent);
    expect(nows).toEqual(["Now: Old title", "Now: Empty"]);
    const ta = container.querySelector("textarea")!;
    expect(ta.getAttribute("aria-describedby")).toBe(container.querySelector('[data-slot="listing-now"]')!.id);
    expect(container.querySelector("label")!.getAttribute("for")).toBe(ta.id);
  });
});
