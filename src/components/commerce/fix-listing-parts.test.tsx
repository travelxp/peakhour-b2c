// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compile } from "tailwindcss";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const GID = "gid://shopify/TaxonomyCategory/fr-24-1-4";
const h = vi.hoisted(() => ({ quote: vi.fn(), draft: vi.fn(), apply: vi.fn(), items: [] as Array<Record<string, unknown>>, gaps: [] as string[], needs: [] as Array<{ id: string; label: string; hint: string }>, priced: true, status: undefined as string | undefined, partFailed: undefined as boolean | undefined }));
const idle = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, data: undefined };
vi.mock("@/hooks/use-commerce-console", () => ({
  useListingQuote: () => ({ ...idle, mutate: h.quote, data: h.priced ? { peaks: 10 } : undefined }),
  useListingDraft: () => ({ ...idle, mutate: (v: unknown, o: { onSuccess: (d: unknown) => void }) => { h.draft(v); o.onSuccess([{ items: h.items, gaps: h.gaps, needs: h.needs, status: h.status, partFailed: h.partFailed }]); } }),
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
  h.status = undefined;
  h.partFailed = undefined;
  h.gaps = [];
  h.needs = [];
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

describe("an empty draft says why, never 'nothing to fix' while the api named a reason", () => {
  const GAP = "The description is left blank because the product has only a name, type and tags. Add the material, size and finish, plus any details on how it is built or used.";
  const draftWith = (items: Array<Record<string, unknown>>, gaps: string[]) => {
    h.items = items;
    h.gaps = gaps;
    act(() => root.render(<FixListing productId="p1" intent="details" />));
    press("Write it");
  };
  it("FAILS ON THE FIRST DRAFT: a product with only a name, type and tags got 'Nothing to fix on this listing right now'", () => {
    draftWith([], [GAP, "No images are listed, so there is no alt text. Upload product images and run this again.", GAP]);
    expect(container.textContent).not.toContain("Nothing to fix");
    expect(container.textContent).toContain("Peakhour could not write this yet");
    const items = [...container.querySelectorAll('[data-slot="listing-gaps"] li')].map((l) => l.textContent);
    expect(items).toEqual([GAP, "No images are listed, so there is no alt text. Upload product images and run this again."]);
    expect(container.textContent).toContain("you were not charged");
    expect(([...container.querySelectorAll("button")].find((b) => b.textContent === "Apply to my store") as HTMLButtonElement).disabled).toBe(true);
  });
  it("with no reason from the api it is still 'Nothing to fix'", () => {
    draftWith([], []);
    expect(container.textContent).toContain("Nothing to fix on this listing right now.");
    expect(container.querySelector('[data-slot="listing-gaps"]')).toBeNull();
  });
  it("a draft with text AND a reason shows both: the text to review, and what was left out", () => {
    draftWith([{ field: "description", value: "New text", current: "Old" }], ["No images are listed, so there is no alt text."]);
    expect(container.textContent).toContain("Review the new text");
    expect(container.querySelector('[data-slot="listing-left-out"]')!.textContent).toContain("No images are listed");
    expect(container.querySelector('[data-slot="listing-gaps"]')).toBeNull();
  });
  it("Discard clears the reasons for the next try", () => {
    draftWith([], [GAP]);
    press("Discard");
    expect(container.textContent).not.toContain("only a name, type and tags");
  });
});

describe("a draft that could not run is not a dead end (owner retest 2026-12-24: the only button left was a disabled 'Apply')", () => {
  const OURS = "Peakhour's AI is not available right now. This is a problem on our side, not with your listing. Please try again later.";
  const fail = () => {
    h.items = [];
    h.gaps = [OURS];
    h.status = "failed";
    act(() => root.render(<FixListing productId="p1" intent="details" thinDescription />));
    const box = container.querySelector<HTMLInputElement>('[data-slot="listing-facts"] input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, "Solid oak");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    press("Write it");
  };
  const retry = () => [...container.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Try again"));
  it("says it is on our side, keeps what was typed, and tries again with it at the price shown", () => {
    fail();
    expect(container.textContent).toContain(OURS);
    expect(container.textContent).toContain("What you typed is kept");
    expect(retry()!.textContent).toBe("Try again · up to 10 Peaks");
    const first = h.draft.mock.calls[0]![0] as { facts: Record<string, string> };
    expect(Object.values(first.facts)).toEqual(["Solid oak"]);
    h.status = "drafted";
    h.gaps = [];
    h.items = [{ field: "description", value: "A solid oak console table.", current: "" }];
    act(() => retry()!.click());
    expect(h.draft.mock.calls[1]![0]).toEqual(first);
    expect(container.querySelector("textarea")!.value).toBe("A solid oak console table.");
    expect(retry()).toBeUndefined();
  });
  it("part of it failed: what was edited stays, and the missing part is tried again", () => {
    h.items = [{ field: "seo_title", value: "Kaya console table", current: "" }];
    h.gaps = [OURS];
    h.status = "drafted";
    h.partFailed = true;
    act(() => root.render(<FixListing productId="p1" intent="details" />));
    press("Write it");
    const box = container.querySelector("textarea")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "My own title");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(retry()).toBeUndefined();
    h.items = [{ field: "seo_title", value: "Kaya console table", current: "" }, { field: "description", value: "Solid oak.", current: "" }];
    h.gaps = [];
    h.partFailed = undefined;
    press("Try the missing part again · up to 10 Peaks");
    expect([...container.querySelectorAll("textarea")].map((t) => t.value)).toEqual(["My own title", "Solid oak."]);
  });
  it("a draft that ran and needs facts offers the boxes, not Try again", () => {
    h.items = [];
    h.gaps = ["It needs a few details."];
    h.needs = [{ id: "size", label: "Size or quantity", hint: "x" }];
    act(() => root.render(<FixListing productId="p1" intent="details" />));
    press("Write it");
    expect(retry()).toBeUndefined();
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

describe("a product with too little to write from asks for it in boxes (owner retest 2026-12-24)", () => {
  const type = (label: string, value: string) => {
    const l = [...container.querySelectorAll("label")].find((x) => x.textContent === label)!;
    const input = container.querySelector<HTMLInputElement>(`[id="${l.htmlFor}"]`)!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  it("offers the boxes before writing on a thin description, and sends only what was typed", () => {
    act(() => root.render(<FixListing productId="p1" intent="details" thinDescription />));
    expect(container.textContent).toContain("Tell Peakhour about this product");
    type("Material or ingredients", "  solid teak ");
    type("Care or use", "   ");
    press("Write it");
    expect(h.draft).toHaveBeenCalledWith({ ref: "p1", parts: ["details"], facts: { material: "solid teak" } });
  });
  it("no boxes for a search-text fix, or a description that is long enough", () => {
    act(() => root.render(<FixListing productId="p1" intent="seo" thinDescription />));
    expect(container.querySelector('[data-slot="listing-facts"]')).toBeNull();
    act(() => root.render(<FixListing productId="p2" intent="details" />));
    expect(container.querySelector('[data-slot="listing-facts"]')).toBeNull();
  });
  const again = () => [...container.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Write it with these"))!;
  it("after an empty draft: the boxes, a priced write button that needs one of them", () => {
    h.items = [];
    h.gaps = ["It needs a few details."];
    h.needs = [{ id: "size", label: "Size or quantity", hint: "x" }];
    act(() => root.render(<FixListing productId="p1" intent="details" />));
    press("Write it");
    expect(container.querySelectorAll('[data-slot="listing-facts"] input')).toHaveLength(1);
    expect(again().textContent).toBe("Write it with these · up to 10 Peaks");
    expect(again().disabled).toBe(true);
    type("Size or quantity", "120 cm wide");
    expect(again().disabled).toBe(false);
    h.items = [{ field: "description", value: "A 120 cm table.", current: "" }];
    h.needs = [];
    h.gaps = [];
    act(() => again().click());
    expect(h.draft).toHaveBeenLastCalledWith({ ref: "p1", parts: ["details"], facts: { size: "120 cm wide" } });
    expect(container.querySelector("textarea")!.value).toBe("A 120 cm table.");
  });
  it("FAILS ON THE FIRST DRAFT: a category with no description still shows the boxes beside it", () => {
    h.items = [{ field: "category", value: GID, label: "Furniture > Tables > Console Tables" }];
    h.gaps = ["It needs a few details."];
    h.needs = [{ id: "material", label: "Material or ingredients", hint: "x" }];
    act(() => root.render(<FixListing productId="p1" intent="details" />));
    press("Write it");
    expect(container.querySelector('[data-slot="listing-category"]')).not.toBeNull();
    expect(container.querySelector('[data-slot="listing-needs"] input')).not.toBeNull();
  });
});
