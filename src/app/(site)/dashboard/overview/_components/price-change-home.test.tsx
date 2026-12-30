import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ q: { data: undefined as unknown, isError: false, refetch: () => {} } }));
vi.mock("@/hooks/use-price-change", () => ({ usePriceChange: () => h.q }));
vi.mock("next/dynamic", () => ({ default: () => (p: { change: { headline: string } }) => <b>{p.change.headline}</b> }));
const { PriceChangeHome } = await import("./price-change-home");

describe("Home's price notice", () => {
  it("shows the change there is", () => {
    h.q = { ...h.q, data: { id: "m1", headline: "HEADLINE" } };
    expect(renderToStaticMarkup(<PriceChangeHome />)).toBe("<b>HEADLINE</b>");
  });
  it("★a failed read, a read in flight and no change all leave Home as it was", () => {
    for (const q of [{ data: undefined, isError: true }, { data: undefined, isError: false }, { data: null, isError: false }]) {
      h.q = { ...h.q, ...q };
      expect(renderToStaticMarkup(<PriceChangeHome />)).toBe("");
    }
  });
});
