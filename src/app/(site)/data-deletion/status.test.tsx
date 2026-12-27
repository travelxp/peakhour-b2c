import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/shared/header", () => ({ Header: () => null }));
vi.mock("@/components/shared/footer", () => ({ Footer: () => null }));

afterEach(() => vi.unstubAllGlobals());

async function render(status: string | null) {
  process.env.NEXT_PUBLIC_API_URL = "https://api.test";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => (status ? { found: true, status, requestedAt: "2026-12-01T00:00:00Z" } : { found: false }) })),
  );
  const { default: Page } = await import("./page");
  const el = await Page({ searchParams: Promise.resolve({ code: "ABC123" }) });
  return renderToStaticMarkup(el);
}

const block = (html: string) => html.match(/<section class="dd-status[^"]*"/)?.[0] ?? "";

describe("/data-deletion?code= status block", () => {
  it.each([
    ["completed", "bg-success/5"],
    ["failed", "bg-destructive/5"],
    ["processing", "bg-warning/5"],
  ])("%s carries its tint and no white background", async (status, tint) => {
    const html = await render(status);
    expect(block(html)).toContain(tint);
    expect(block(html)).not.toContain("bg-white");
    expect(html).toContain("ABC123");
  });
  it("not found has no tint class but still renders the block", async () => {
    const html = await render(null);
    expect(block(html)).toContain("dd-status");
    expect(block(html)).not.toContain("bg-white");
  });
});
