import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { MemoryRead } from "@/lib/api/creative";
import type { WhyLine } from "@/lib/api/creative-studio";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }, ApiError: class extends Error {}, API_BASE_URL: "https://api.example" }));

const { WhyCard } = await import("./shortlist-page");

const lines: WhyLine[] = [
  { title: "Built around your words", because: "You asked for: “warm light”", source: "brief" },
  { title: "No people in the picture", because: "Your Studio setting keeps made-up people out of pictures.", source: "setting" },
  { title: "Your logo is added on top", because: "Brand Kit rule: the logo is placed over the finished picture.", source: "brand_kit" },
];
const memory = (data?: Partial<MemoryRead>) => ({ status: "ready" as const, data: data as MemoryRead | undefined, retry: () => {} });
const render = (why: WhyLine[], m = memory({ lines: [], rules: [{ text: "Health claims follow IN rules.", changeIn: null }], totalLines: 0 })) => renderToStaticMarkup(<WhyCard why={why} memory={m} />);

describe("Why Studio made it this way", () => {
  it("lists the reasons recorded for the preview, each with where it came from", () => {
    const html = render(lines);
    expect(html).toContain("Built around your words");
    expect(html).toContain("From what you asked for: You asked for: “warm light”");
    expect(html).toContain("From your Studio settings: Your Studio setting keeps made-up people out of pictures.");
    expect(html).toContain("Brand Kit rule, always wins: Brand Kit rule: the logo is placed");
  });
  it("with reasons recorded it does not also claim every preview's rules, nor say nothing was recorded", () => {
    const html = render(lines);
    expect(html).not.toContain("Health claims follow IN rules.");
    expect(html).not.toContain("wasn&#x27;t recorded");
  });
  it("a preview made before the api kept reasons falls back to what Studio holds for every preview, and says it cannot tell which shaped this one", () => {
    const html = render([]);
    expect(html).toContain("Health claims follow IN rules.");
    expect(html).toContain("wasn&#x27;t recorded when it was made");
  });
  it("a failed read of what Studio learned still shows the recorded reasons", () => {
    const html = renderToStaticMarkup(<WhyCard why={lines} memory={{ status: "error", data: undefined, retry: () => {} }} />);
    expect(html).toContain("Built around your words");
    expect(html).not.toContain("Couldn&#x27;t load");
  });
});
