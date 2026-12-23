// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compile } from "tailwindcss";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const GID = "gid://shopify/TaxonomyCategory/fr-24-1-4";
const h = vi.hoisted(() => ({ quote: vi.fn(), draft: vi.fn(), apply: vi.fn(), items: [] as Array<Record<string, unknown>>, priced: true }));
const idle = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, data: undefined };
vi.mock("@/hooks/use-commerce-console", () => ({
  useListingQuote: () => ({ ...idle, mutate: h.quote, data: h.priced ? { peaks: 10 } : undefined }),
  useListingDraft: () => ({ ...idle, mutate: (v: unknown, o: { onSuccess: (d: unknown) => void }) => { h.draft(v); o.onSuccess([{ items: h.items }]); } }),
  useListingApply: () => ({ ...idle, mutate: h.apply }),
  useListingUndo: () => idle,
}));
vi.mock("@/hooks/use-autonomy-page", () => ({ useOrgRole: () => "owner" }));

const { FixListing } = await import("./fix-listing");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  for (const f of [h.quote, h.draft, h.apply]) f.mockClear();
  h.priced = true;
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const press = (label: string) => act(() => [...container.querySelectorAll("button")].find((b) => b.textContent === label)!.click());

describe("each Fix button writes what it says it writes", () => {
  it("FAILS ON THE FIRST DRAFT: 'Fix description' asked for the search text too (both parts, whatever the button)", () => {
    act(() => root.render(<FixListing productId="p1" intent="details" />));
    expect(h.quote.mock.calls[0]![0]).toEqual({ ref: "p1", parts: ["details"] });
    expect(container.textContent).toContain("writes a new description, photo text and category");
    expect(container.textContent).not.toContain("search title");
    press("Write it");
    expect(h.draft).toHaveBeenCalledWith({ ref: "p1", parts: ["details"] });
  });
  it("'Fix search description' asks for the search text only, and the plain panel for both", () => {
    act(() => root.render(<FixListing productId="p1" intent="seo" />));
    expect(h.quote.mock.calls[0]![0]).toEqual({ ref: "p1", parts: ["seo"] });
    expect(container.textContent).toContain("writes a new search title and search description");
    press("Write it");
    expect(h.draft).toHaveBeenLastCalledWith({ ref: "p1", parts: ["seo"] });
    act(() => root.unmount());
    root = createRoot(container);
    h.priced = false;
    act(() => root.render(<FixListing productId="p1" />));
    press("See the price");
    expect(h.quote).toHaveBeenLastCalledWith({ ref: "p1", parts: ["seo", "details"] });
  });
});

describe("the panel keeps the button it was opened by once the address is cleared", () => {
  it("FAILS ON THE FIRST DRAFT: ?fix= is cleared right after landing, and 'Write it' then drafted both parts at a price quoted for one", () => {
    act(() => root.render(<FixListing productId="p1" intent="details" />));
    // the products page clears the address the moment the intent is used
    act(() => root.render(<FixListing productId="p1" intent={null} />));
    expect(container.textContent).toContain("Fix description with AI");
    expect(container.textContent).toContain("writes a new description, photo text and category");
    press("Write it");
    expect(h.draft).toHaveBeenCalledWith({ ref: "p1", parts: ["details"] });
  });
  it("another product, or Discard, is the plain panel again", () => {
    h.items = [{ field: "description", value: "New", current: "Old" }];
    act(() => root.render(<FixListing productId="p1" intent="details" />));
    act(() => root.render(<FixListing productId="p2" intent={null} />));
    expect(container.textContent).toContain("Fix listing");
    act(() => root.render(<FixListing productId="p1" intent="seo" />));
    act(() => root.render(<FixListing productId="p1" intent={null} />));
    press("Write it");
    press("Discard");
    expect(container.textContent).toContain("Fix listing");
  });
});

describe("the review step shows words, never a store id", () => {
  const draftWith = (items: Array<Record<string, unknown>>) => {
    h.items = items;
    act(() => root.render(<FixListing productId="p1" intent="details" />));
    press("Write it");
  };
  it("shows the proposed description beside what the store says now, and the category by its name with no id and no box to type an id into", () => {
    draftWith([
      { field: "description", value: "A solid teak console table with two drawers.", current: "Table." },
      { field: "category", value: GID, label: "Furniture > Tables > Console Tables", note: "Matches a console table." },
    ]);
    expect(container.textContent).toContain("Now: Table.");
    expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe("A solid teak console table with two drawers.");
    expect(container.querySelectorAll("textarea")).toHaveLength(1);
    const cat = container.querySelector('[data-slot="listing-category-name"]')!;
    expect(cat.textContent).toBe("Furniture > Tables > Console Tables");
    expect(container.textContent).toContain("Matches a console table.");
    expect(container.innerHTML).not.toContain("gid://");
    expect(container.innerHTML).not.toContain("TaxonomyCategory");
  });
  it("a category with no readable name is left out: not shown as an id, and not written unseen", () => {
    draftWith([{ field: "description", value: "New text", current: "Old" }, { field: "category", value: GID }, { field: "category", value: GID, label: "   " }]);
    expect(container.querySelector('[data-slot="listing-category"]')).toBeNull();
    expect(container.innerHTML).not.toContain("gid://");
    press("Apply to my store");
    const sent = h.apply.mock.calls[0]![0] as { items: Array<{ field: string }> };
    expect(sent.items.map((i) => i.field)).toEqual(["description"]);
  });
  it("Apply still sends the id, because the store takes the id", () => {
    draftWith([{ field: "description", value: "New text", current: "Old" }, { field: "category", value: GID, label: "Furniture > Tables" }]);
    press("Apply to my store");
    const sent = h.apply.mock.calls[0]![0] as { ref: string; items: Array<{ field: string; value: string }> };
    expect(sent.items.find((i) => i.field === "category")!.value).toBe(GID);
    expect(sent.items.find((i) => i.field === "description")!.value).toBe("New text");
  });
});

describe("a page that fills the viewport (Ask) is given a column that can be that tall", () => {
  const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
  it("the dashboard's inner column carries a class Tailwind compiles to 'min-height 0 while a PageShell fill is inside', and PageShell marks itself so", async () => {
    const layout = read("src/app/(site)/dashboard/layout.tsx");
    const cls = /className="flex min-w-0 flex-1 flex-col p-4 sm:p-6 (has-\[[^"\s]*:min-h-0)"/.exec(layout)?.[1];
    expect(cls, "the inner column's has-[] class").toBeTruthy();
    const css = (await compile("@theme { --spacing: 0.25rem; }\n@tailwind utilities;")).build([cls!]);
    expect(css).toContain(":has(:is([data-slot=page-shell][data-fill]))");
    expect(css).toMatch(/:has\(:is\(\[data-slot=page-shell\]\[data-fill\]\)\) \{\s*min-height: 0px;/);
    const shell = read("src/components/dashboard/page-shell.tsx");
    expect(shell).toContain('data-slot="page-shell"');
    expect(shell).toContain("data-fill={fill || undefined}");
  });
});
