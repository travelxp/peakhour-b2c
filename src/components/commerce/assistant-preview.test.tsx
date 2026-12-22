import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ messages: [] as Array<Record<string, unknown>> }));
vi.mock("@/hooks/use-commerce-preview", () => ({ useCommercePreview: () => ({ messages: h.messages, isLoading: false, sendMessage: vi.fn() }) }));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => 5 }));
vi.mock("@/hooks/use-commerce-summary", () => ({ useCommerceSummary: () => ({ data: { inventory: { scanned: 142 } } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { name: "Table Story", shopDomain: "table-story.myshopify.com" } }) }));

const { CommerceAssistantPreview } = await import("./assistant-preview");
const at = "2026-12-21T10:00:00Z";

describe("Try it as a shopper", () => {
  it("names the store it answers from and the price of one test message", () => {
    h.messages = [];
    const out = renderToStaticMarkup(<CommerceAssistantPreview />);
    expect(out).toContain("Table Story \u00b7 table-story.myshopify.com");
    expect(out).toContain("142 products");
    expect(out).toContain("Each test message");
    expect(out).toContain("5 Peaks");
  });

  it("prints what an answer was written from under it, and nothing under an answer that named nothing", () => {
    h.messages = [
      { role: "user", content: "Can I pay cash on delivery?", timestamp: at },
      { role: "assistant", content: "Yes, up to 3,000.", timestamp: at, used: ["Payment policy", "Christmas festive hamper"] },
      { role: "user", content: "Hello", timestamp: at },
      { role: "assistant", content: "Hi there.", timestamp: at },
    ];
    const out = renderToStaticMarkup(<CommerceAssistantPreview />);
    expect(out).toContain("Used: Payment policy \u00b7 Christmas festive hamper");
    expect(out.match(/Used:/g)).toHaveLength(1);
  });
});
