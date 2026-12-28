// @vitest-environment jsdom
/** The picker's search line: what is loaded narrows by the api's own rule, and "no match" waits for the catalogue's answer. */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ProductPickerView } from "./product-picker";

const view = (query: string, extra: { searching?: boolean; products?: { id: string; title: string }[] } = {}) =>
  renderToStaticMarkup(
    <ProductPickerView status="ready" products={extra.products ?? [{ id: "1", title: "Linen Shirt, Blue" }]} selected={[]} query={query} searching={extra.searching} onQuery={() => {}} onToggle={() => {}} onRetry={() => {}} />,
  );

describe("ProductPickerView search", () => {
  it("finds a product by its words in any order", () => {
    expect(view("blue shirt")).toContain("Linen Shirt, Blue");
  });
  it("does not say no match, or no products, while the catalogue is still being asked", () => {
    const html = view("teapot", { searching: true, products: [] });
    expect(html).not.toContain("teapot”");
    expect(html).not.toMatch(/No products? (yet|match)/i);
  });
});
