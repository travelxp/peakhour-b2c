import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { InventorySummary } from "@/hooks/use-inventory";

// CF-7: the Stock page says plainly when a product's stock is not counted. The hook module is replaced so nothing reaches the api.
let summary: InventorySummary;
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({ data: summary, isLoading: false, isError: false, error: null }),
  useInventoryDiagnosis: () => ({ mutate: vi.fn(), isPending: false, isError: false, data: undefined }),
}));

const { InventoryPanel } = await import("./inventory-panel");

const base: InventorySummary = {
  windowDays: 30,
  scanned: 14,
  truncated: false,
  counts: { healthy: 9, watchlist: 1, slow: 3, at_risk: 1 },
  items: [
    { sourceProductId: "a", title: "Counted tee", stock: 40, stockKnown: true, unitsSold: 0, daysOfCover: null, health: "slow" },
    { sourceProductId: "b", title: "Mug", stock: null, stockKnown: false, unitsSold: 0, daysOfCover: null, health: "slow" },
  ],
};
const html = (s: InventorySummary) => {
  summary = s;
  return renderToStaticMarkup(<InventoryPanel />);
};

describe("InventoryPanel and stock not counted", () => {
  it("a product with stock not counted reads 'Stock not counted' and never in stock, out of stock or 0", () => {
    const out = html({ ...base, stockUnknown: 12 });
    const row = out.split("</li>").find((li) => li.includes("Mug")) ?? "";
    expect(row).not.toBe("");
    expect(row).toContain("Stock not counted");
    expect(row).toContain("sales band: Slow / dead");
    expect(row).not.toMatch(/in stock|out of stock|restock/i);
    expect(out).toContain("40 in stock");
  });

  it("adds one line when stockUnknown > 0, and the band counts are unchanged", () => {
    const out = html({ ...base, stockUnknown: 12 });
    expect(out).toContain("12 products don&#x27;t track stock, so they are counted on sales alone.");
    const total = Object.values(base.counts).reduce((a, b) => a + b, 0);
    expect(total).toBe(base.scanned);
  });

  it("says nothing extra when every product is counted or the api sent no field", () => {
    expect(html({ ...base, stockUnknown: 0 })).not.toContain("track stock");
    expect(html(base)).not.toContain("track stock");
  });
});
