// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ quote: vi.fn(), draft: vi.fn() }));
const idle = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, data: undefined };
vi.mock("@/hooks/use-commerce-console", () => ({
  useListingQuote: () => ({ ...idle, mutate: h.quote }),
  useListingDraft: () => ({ ...idle, mutate: h.draft }),
  useListingApply: () => idle,
  useListingUndo: () => idle,
}));
vi.mock("@/hooks/use-autonomy-page", () => ({ useOrgRole: () => "owner" }));

const { FixListing } = await import("./fix-listing");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  h.quote.mockClear();
  h.draft.mockClear();
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Fix listing landed on from an Ask button (?fix=)", () => {
  it("asks for the price once and says what it is, but writes nothing", () => {
    act(() => root.render(<FixListing productId="src1" intent="details" />));
    expect(h.quote).toHaveBeenCalledTimes(1);
    expect(h.quote.mock.calls[0]![0]).toEqual({ ref: "src1", parts: ["details"] });
    expect(container.textContent).toContain("Fix description with AI");
    // the paid step is never started by landing
    expect(h.draft).not.toHaveBeenCalled();
  });
  it("does nothing on its own without the intent (the page as it always was)", () => {
    act(() => root.render(<FixListing productId="src1" />));
    expect(h.quote).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Fix listing");
  });
  it("tells the page once that the intent was used, and fires again for a fresh intent", () => {
    const used = vi.fn();
    act(() => root.render(<FixListing productId="src1" intent="details" onIntentUsed={used} />));
    expect(used).toHaveBeenCalledTimes(1);
    act(() => root.render(<FixListing productId="src1" intent="details" onIntentUsed={used} />));
    expect(h.quote).toHaveBeenCalledTimes(1);
    act(() => root.render(<FixListing productId="src1" intent={null} onIntentUsed={used} />));
    act(() => root.render(<FixListing productId="src1" intent="details" onIntentUsed={used} />));
    expect(h.quote).toHaveBeenCalledTimes(2);
    expect(used).toHaveBeenCalledTimes(2);
  });
});
