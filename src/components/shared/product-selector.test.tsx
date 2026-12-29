// @vitest-environment jsdom
/**
 * The one product selector against the api's real route paths: what is sent, what is shown, and that nothing is charged unless pressed.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductSearchItem, ProductSearchResult } from "@/lib/api/product-search";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const calls = vi.hoisted(() => ({ get: [] as string[], post: [] as Array<{ path: string; body: unknown; headers?: Record<string, string> }>, answer: null as null | ((path: string) => unknown), understood: {} as object, fail: null as Error | null, keys: 0, postCurrency: "", wait: undefined as Promise<void> | undefined }));
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error { constructor(public code: string, message: string, public status: number) { super(message); } },
  newActionKey: () => ({ "Idempotency-Key": `click-${++calls.keys}` }),
  api: {
    get: async (path: string) => {
      calls.get.push(path);
      return calls.answer!(path);
    },
    post: async (path: string, body: unknown, headers?: Record<string, string>) => {
      calls.post.push({ path, body, headers });
      await calls.wait;
      if (calls.fail) throw calls.fail;
      return { understood: calls.understood, ...(calls.postCurrency ? { currency: calls.postCurrency } : {}) };
    },
  },
}));
let stores: Array<{ merchantId: string; primary?: boolean }> = [];
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => ({ data: stores, isError: false, refetch: () => {} }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o1" }, business: { _id: "b1" } }) }));
vi.mock("@/hooks/use-credits", () => ({ CREDITS_KEY: ["credits"] }));
vi.mock("@/components/shared/media-image", () => ({ MediaImage: () => <span data-img /> }));

const { ProductSelectorBody } = await import("./product-selector");
const { forgetChosen, forgetPresses } = await import("@/hooks/use-product-search");
const { createAgent } = await import("@ui-sdk/react/agent");
const { ProductPicker } = await import("@/components/growth-campaign/setting-editors/products-editor");

const item = (id: string, over: Partial<ProductSearchItem> = {}): ProductSearchItem => ({ productId: `p-${id}`, sourceProductId: `s-${id}`, title: `Gift ${id}`, priceMinor: 79900, currency: "INR", stock: { state: "in", quantity: 42 }, ...over });
const result = (over: Partial<ProductSearchResult> = {}): ProductSearchResult => ({ items: [item("a"), item("b", { stock: { state: "unknown" }, priceMinor: 94900 })], matched: 2, total: 199, understood: {}, leftOver: false, understand: { available: true, peaks: 5, token: "signed" }, currency: "INR", ...over });

let root: Root;
let host: HTMLElement;
let used: Array<[string[], ProductSearchItem[]]> = [];
let cancelled = 0;

const wait = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function mount(props: Partial<React.ComponentProps<typeof ProductSelectorBody>> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ProductSelectorBody idOf={(i) => i.sourceProductId} selected={[]} onUse={(ids, seen) => used.push([ids, seen])} onCancel={() => cancelled++} {...props} />
      </QueryClientProvider>,
    );
  });
  await wait();
}
const text = () => host.textContent ?? "";
const button = (name: string | RegExp) =>
  [...host.querySelectorAll("button")].find((b) => {
    const n = b.getAttribute("aria-label") ?? b.textContent ?? "";
    return typeof name === "string" ? n === name : name.test(n);
  });
const press = async (name: string | RegExp) => {
  const b = button(name);
  if (!b) throw new Error(`no button ${name}: ${[...host.querySelectorAll("button")].map((x) => x.textContent).join(" | ")}`);
  await act(async () => { b.click(); });
  await wait();
};
async function type(value: string) {
  const input = host.querySelector<HTMLInputElement>("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  // Two waits: the pause ends inside the first act, and the read it starts answers in the second.
  await wait(450);
  await wait(50);
}

beforeEach(() => {
  calls.get = [];
  calls.post = [];
  calls.understood = {};
  calls.fail = null;
  calls.keys = 0;
  calls.postCurrency = "";
  calls.wait = undefined;
  forgetPresses();
  forgetChosen();
  stores = [];
  calls.answer = () => result();
  used = [];
  cancelled = 0;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the product selector", () => {
  it("reads the real route, shows price and known stock, and says nothing of unknown stock", async () => {
    await mount({ withPhoto: true });
    expect(calls.get[0]).toBe("/v1/commerce/product-search?withPhoto=1&limit=50");
    expect(text()).toContain("Search your 199 products");
    expect(text()).toContain("₹799 · 42 in stock");
    expect(text()).toContain("₹949");
    expect(text()).not.toMatch(/₹949 ·/);
    expect(text()).toContain("2 of 199 match · 0 chosen");
    expect(calls.post).toEqual([]);
  });

  it("sends the typed sentence, shows what was understood, and a removed chip is not parsed again", async () => {
    calls.answer = () => result({ understood: { words: ["cardamom", "gift"], priceMax: 100000, inStock: true } });
    await mount();
    await type("cardamom gift packs under ₹1,000 in stock");
    expect(calls.get.at(-1)).toContain("?q=cardamom+gift+packs+under+%E2%82%B91%2C000+in+stock");
    expect(text()).toContain("Understood as:");
    expect(text()).toContain("Name: cardamom, gift");
    expect(text()).toContain("Under ₹1,000");
    await press("Remove filter: Under ₹1,000");
    expect(calls.get.at(-1)).toBe("/v1/commerce/product-search?read=0&words=cardamom+gift&inStock=1&currency=INR&limit=50");
    expect(text()).not.toContain("Under ₹1,000");
    await press("Clear all");
    expect(text()).not.toContain("Understood as:");
  });

  it("offers the paid read only when the words were left over and it is available; charged only when pressed", async () => {
    calls.answer = (p) => result({ leftOver: p.includes("q="), understood: {} });
    calls.understood = { priceMax: 50000 };
    await mount();
    expect(button(/Understand this for me/)).toBeUndefined();
    await type("something for a housewarming");
    expect(button(/Understand this for me/)!.textContent).toContain("5 Peaks");
    expect(button(/Understand this for me/)!.querySelector("svg")).not.toBeNull();
    expect(calls.post).toEqual([]);
    await press(/Understand this for me/);
    expect(calls.post).toEqual([{ path: "/v1/commerce/product-search/understand", body: { q: "something for a housewarming" }, headers: { "Idempotency-Key": "click-1", "x-peaks-quote": "signed" } }]);
    expect(calls.get.at(-1)).toBe("/v1/commerce/product-search?read=0&priceMax=50000&currency=INR&limit=50");
    expect(text()).toContain("Under ₹500");
  });

  it("a refused read shows why, adds no filter, and reads the price again", async () => {
    calls.answer = () => result({ leftOver: true });
    const { ApiError } = await import("@/lib/api");
    calls.fail = new ApiError("REQUEST_NOT_READ", "I couldn't read that just now. You weren't charged.", 502);
    await mount();
    await type("something odd");
    const reads = calls.get.length;
    await press(/Understand this for me/);
    expect(text()).toContain("You weren't charged.");
    expect(text()).not.toContain("Understood as:");
    expect(calls.get.length).toBeGreaterThan(reads);
  });

  it("does not offer the paid read when the row is off", async () => {
    calls.answer = () => result({ leftOver: true, understand: { available: false } });
    await mount();
    await type("something for a housewarming");
    expect(button(/Understand this for me/)).toBeUndefined();
  });

  it("a read that understood nothing is said, and the same words are not sold again", async () => {
    calls.answer = () => result({ leftOver: true });
    await mount();
    await type("hmm");
    await press(/Understand this for me/);
    expect(text()).toContain("Nothing more could be read from those words.");
    expect(button(/Understand this for me/)).toBeUndefined();
  });

  it("holds the picks until Use, at most the limit, and Cancel drops them", async () => {
    await mount({ max: 1 });
    await press(/Gift a/);
    await press(/Gift b/);
    expect(text()).toContain("You can pick up to 1.");
    expect(text()).toContain("1 of 1 chosen");
    expect(used).toEqual([]);
    await press("Use 1 product");
    expect(used[0]![0]).toEqual(["s-a"]);
    expect(used[0]![1].map((i) => i.title)).toContain("Gift a");
    await press("Cancel");
    expect(cancelled).toBe(1);
  });

  it("no match names the limits; a failed read is never an empty list and can be tried again", async () => {
    calls.answer = () => result({ items: [], matched: 0, understood: { words: ["saffron"], priceMax: 100000, inStock: true } });
    await mount();
    await type("saffron under 1000 in stock");
    expect(text()).toContain("No product matches");
    expect(text()).not.toContain("No products yet");
    calls.answer = () => { throw new Error("boom"); };
    await type("other");
    expect(text()).toContain("Your products couldn't be read.");
    expect(text()).not.toContain("No product");
    calls.answer = () => result();
    await press("Try again");
    expect(text()).toContain("Gift a");
  });

  it("an empty catalogue says so; with an allow list, only those rows and no server counts", async () => {
    calls.answer = () => result({ items: [], matched: 0, total: 0 });
    await mount({ studio: true });
    expect(text()).toContain("No products yet");
    expect(text()).toContain("Connect your store, or upload a photo of your own.");
    act(() => root.unmount());
    host.remove();
    calls.answer = () => result();
    await mount({ allow: (id) => id === "s-b" });
    expect(text()).toContain("Gift b");
    expect(text()).not.toContain("Gift a");
    expect(text()).not.toContain("match");
  });
});

describe("the field offers, campaigns and Ask use", () => {
  it("opens the selector, stores sourceProductId on Use, and names what was chosen", async () => {
    HTMLElement.prototype.showPopover ??= function () {};
    HTMLElement.prototype.hidePopover ??= function () {};
    HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close ??= function () { this.removeAttribute("open"); };
    Element.prototype.getAnimations ??= () => [];
    const chosen: string[][] = [];
    function Field() {
      const [v, setV] = React.useState<string[]>([]);
      return <ProductPicker label="Products for this campaign" removeName={(n) => `Remove product ${n}`} value={v} onChange={(n) => { chosen.push(n); setV(n); }} max={50} />;
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><Field /></QueryClientProvider>); });
    await wait();
    // the field reads its first choices for the page agent; the selector itself is not opened yet
    expect(calls.get).toEqual(["/v1/commerce/product-search?limit=100"]);
    const at = (name: RegExp | string) => [...document.querySelectorAll("button")].find((b) => { const n = b.getAttribute("aria-label") ?? b.textContent ?? ""; return typeof name === "string" ? n === name : name.test(n); })!;
    const click = async (name: RegExp | string) => { await act(async () => { at(name).click(); }); await wait(50); };
    await click("Choose products: Products for this campaign");
    await click(/Gift b/);
    await click("Use 1 product");
    expect(chosen).toEqual([["s-b"]]);
    expect(host.textContent).toContain("Gift b");
    expect(at("Remove product Gift b")).toBeTruthy();
  });
});

const shim = () => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
};
const hold = () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return { gate, release };
};

describe("review round on b2c#1196", () => {
  const leftOver = () => (calls.answer = () => result({ leftOver: true, understood: { words: ["odd"] } }));

  it("a retry after a lost answer sends the same key and price; the next new press does not", async () => {
    leftOver();
    calls.fail = new TypeError("Failed to fetch");
    await mount();
    await type("odd thing");
    await press(/Understand this for me/);
    calls.answer = () => result({ leftOver: true, understand: { available: true, peaks: 5, token: "newer" } });
    calls.fail = null;
    calls.understood = { priceMax: 500 };
    await press(/Understand this for me/);
    expect(calls.post.map((p) => p.headers)).toEqual([
      { "Idempotency-Key": "click-1", "x-peaks-quote": "signed" },
      { "Idempotency-Key": "click-1", "x-peaks-quote": "signed" },
    ]);
    await type("another thing");
    await press(/Understand this for me/);
    expect(calls.post[2]!.headers).toEqual({ "Idempotency-Key": "click-2", "x-peaks-quote": "newer" });
  });

  it("holds the box, chips and Clear all while the paid read is out", async () => {
    leftOver();
    await mount();
    await type("odd thing");
    const { gate, release } = hold();
    calls.wait = gate;
    await press(/Understand this for me/);
    expect(host.querySelector("input")!.readOnly).toBe(true);
    expect(button("Remove filter: Name: odd")!.disabled).toBe(true);
    expect(button("Clear all")!.disabled).toBe(true);
    await act(async () => release());
    await wait();
    expect(host.querySelector("input")!.readOnly).toBe(false);
  });

  it("names the store on the read and on the paid read", async () => {
    leftOver();
    await mount({ merchantId: "m2" });
    expect(calls.get[0]).toBe("/v1/commerce/product-search?merchantId=m2&limit=50");
    await type("odd thing");
    await press(/Understand this for me/);
    expect(calls.post[0]!.path).toBe("/v1/commerce/product-search/understand?merchantId=m2");
  });

  it("after a chip is removed it says searching, never a false no match", async () => {
    calls.answer = () => result({ items: [], matched: 0, understood: { words: ["x"], inStock: true } });
    await mount();
    await type("x in stock");
    const { gate, release } = hold();
    calls.answer = async () => (await gate, result());
    await press("Remove filter: In stock");
    expect(text()).not.toContain("No product matches");
    expect(host.querySelector('[aria-label="Searching your products"]')).not.toBeNull();
    await act(async () => release());
    await wait();
    expect(text()).toContain("Gift a");
  });

  it("chips cannot be pressed while the text differs from the answer shown", async () => {
    calls.answer = () => result({ understood: { words: ["gift"] } });
    await mount();
    await type("gift");
    const input = host.querySelector("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "gifts for");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(button("Remove filter: Name: gift")!.disabled).toBe(true);
    expect(button("Clear all")!.disabled).toBe(true);
  });

  it("shows Not and Out of stock chips, and sends them back", async () => {
    calls.answer = () => result({ understood: { words: ["gift"], exclude: ["hamper"], inStock: false } });
    await mount();
    await type("gift not hamper out of stock");
    expect(text()).toContain("Not: hamper");
    expect(text()).toContain("Out of stock");
    await press("Remove filter: Name: gift");
    expect(calls.get.at(-1)).toBe("/v1/commerce/product-search?read=0&exclude=hamper&inStock=0&currency=INR&limit=50");
  });

  it("an allow list reads on until it finds one", async () => {
    calls.answer = (p) => (p.includes("after=2") ? result({ items: [item("z")] }) : result({ next: p.includes("after=1") ? "2" : "1" }));
    await mount({ allow: (id) => id === "s-z" });
    await wait(100);
    expect(text()).toContain("Gift z");
  });

  it("an allow list that hides everything is never a blank list: it stops after ten pages and says so, or says none can be added", async () => {
    calls.answer = () => result({ next: "more" });
    await mount({ allow: () => false });
    await wait(400);
    expect(calls.get.length).toBe(10);
    expect(text()).toContain("products can be added here. Search by name to narrow it.");
    act(() => root.unmount());
    host.remove();
    calls.answer = () => result();
    await mount({ allow: () => false });
    expect(text()).toContain("None of these products can be added here.");
  });

  it("looks once more when a store import finishes", async () => {
    function Host() {
      const [importing, setImporting] = React.useState(true);
      return (
        <>
          <button type="button" onClick={() => setImporting(false)}>import done</button>
          <ProductSelectorBody idOf={(i) => i.productId} selected={[]} onUse={() => {}} onCancel={() => {}} importing={importing} />
        </>
      );
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root.render(<QueryClientProvider client={new QueryClient()}><Host /></QueryClientProvider>));
    await wait();
    expect(calls.get.length).toBe(1);
    await press("import done");
    expect(calls.get.length).toBe(2);
  });

  it("the page agent searches the field and picks a product by name; saved choices are named by ids", async () => {
    shim();
    stores = [{ merchantId: "m1", primary: true }, { merchantId: "m2" }];
    calls.answer = (p) => (p.includes("ids=") ? result({ items: [item("saved", { title: "Saved hamper" })] }) : p.includes("q=brass") ? result({ items: [item("brass", { title: "Brass lamp" })] }) : result());
    const chosen: string[][] = [];
    function Field() {
      const [v, setV] = React.useState<string[]>(["s-saved"]);
      return <ProductPicker label="Meta products" removeName={(n) => `Remove ${n}`} value={v} onChange={(n) => { chosen.push(n); setV(n); }} max={2} />;
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root.render(<QueryClientProvider client={new QueryClient()}><Field /></QueryClientProvider>));
    await wait(50);
    expect(calls.get).toContain("/v1/commerce/product-search?ids=s-saved&limit=100");
    expect(host.textContent).toContain("Saved hamper");
    const agent = createAgent();
    const step = async (action: string, ...args: unknown[]) => {
      let out!: Awaited<ReturnType<typeof agent.act>>;
      await act(async () => { out = await agent.act({ steps: [{ ref: "Meta products", action, args }] }); });
      await wait(50);
      return out;
    };
    expect((await step("setQuery", "brass")).ok).toBe(true);
    expect(calls.get).toContain("/v1/commerce/product-search?q=brass&merchantId=m1&limit=100");
    const set = await step("setValue", ["Saved hamper", "Brass lamp"]);
    expect(set.ok, JSON.stringify(set)).toBe(true);
    expect(chosen.at(-1)).toEqual(["s-saved", "s-brass"]);
    expect((await step("setValue", ["Saved hamper", "Brass lamp", "Gift a"])).ok).toBe(false);
    expect(chosen).toHaveLength(1);
  });
});

describe("second review round on b2c#1196", () => {
  const leftOver = (offer = true) => (calls.answer = () => result({ leftOver: true, understood: { words: ["odd"] }, understand: offer ? { available: true, peaks: 5, token: "signed" } : { available: false } }));
  const fieldAt = async (initial: string[]) => {
    let set!: (v: string[]) => void;
    const holder = { set: (v: string[]) => set(v) };
    function Field() {
      const [v, setV] = React.useState<string[]>(initial);
      // eslint-disable-next-line react-hooks/globals
      set = setV;
      return <ProductPicker label="Meta products" removeName={(n) => `Remove ${n}`} value={v} onChange={setV} />;
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const client = new QueryClient();
    await act(async () => root.render(<QueryClientProvider client={client}><Field /></QueryClientProvider>));
    await wait(50);
    return holder;
  };
  const two = [{ merchantId: "m1", primary: true, name: "Main shop" }, { merchantId: "m2", name: "Second shop" }];

  it.each([
    ["no answer", () => new TypeError("Failed to fetch")],
    ["an unknown server error", async () => new (await import("@/lib/api")).ApiError("INTERNAL", "boom", 500)],
  ])("after %s the paid read never says it was not charged", async (_n, make) => {
    leftOver();
    calls.fail = (await make()) as Error;
    await mount();
    await type("odd thing");
    await press(/Understand this for me/);
    expect(text()).toContain("we can't tell if that went through");
    expect(text()).not.toMatch(/weren.t charged/i);
    expect(button("Try again")).toBeTruthy();
  });

  it("removing a chip drops the failed read and its Try again", async () => {
    leftOver();
    calls.fail = new TypeError("Failed to fetch");
    await mount();
    await type("odd thing");
    await press(/Understand this for me/);
    await press("Remove filter: Name: odd");
    expect(text()).not.toContain("we can't tell");
    expect(button("Try again")).toBeUndefined();
  });

  it("Try again is not offered without the priced button", async () => {
    leftOver();
    calls.fail = new TypeError("Failed to fetch");
    await mount();
    await type("odd thing");
    leftOver(false);
    await press(/Understand this for me/);
    expect(text()).toContain("we can't tell");
    expect(button("Try again")).toBeUndefined();
  });

  it("sends back the currency the paid read answered in", async () => {
    leftOver();
    calls.understood = { priceMax: 500 };
    calls.postCurrency = "USD";
    await mount();
    await type("odd thing");
    await press(/Understand this for me/);
    expect(calls.get.at(-1)).toContain("priceMax=500&currency=USD");
  });

  it("keeps names already read when the selection changes, and asks only for the new one", async () => {
    shim();
    calls.answer = (p) => (p.includes("ids=s-one") ? result({ items: [item("one")] }) : p.includes("ids=s-two") ? new Promise(() => {}) : result({ items: [] }));
    const field = await fieldAt(["s-one"]);
    await act(async () => field.set(["s-one", "s-two"]));
    await wait(50);
    expect(host.textContent).toContain("Gift one");
    expect(host.textContent).not.toContain("s-two");
    expect(calls.get.filter((p) => p.includes("ids=")).at(-1)).toBe("/v1/commerce/product-search?ids=s-two&limit=100");
  });

  it("names that cannot be read offer a retry, never bare ids", async () => {
    shim();
    let broken = true;
    calls.answer = (p) => {
      if (p.includes("ids=") && broken) throw new Error("down");
      return result({ items: p.includes("ids=") ? [item("one")] : [] });
    };
    await fieldAt(["s-one"]);
    expect(host.textContent).toContain("Product names couldn't be read.");
    expect(host.textContent).not.toContain("s-one");
    broken = false;
    await press("Try again");
    await wait(50);
    expect(host.textContent).toContain("Gift one");
  });

  it("with no store picker: the primary store, named in the selector; saved ids read across all stores; a pick is read from its own store again", async () => {
    shim();
    stores = two;
    vi.stubGlobal("localStorage", { getItem: () => "m2", setItem: () => {} });
    calls.answer = (p) => result({ items: p.includes("ids=") ? [item("saved")] : [item("a"), item("b")] });
    await fieldAt(["s-saved"]);
    expect(calls.get).toContain("/v1/commerce/product-search?ids=s-saved&limit=100");
    expect(calls.get).toContain("/v1/commerce/product-search?merchantId=m1&limit=100");
    await press("Choose products: Meta products");
    await wait(50);
    expect(document.body.textContent).toContain("Products from Main shop");
    await act(async () => { [...document.querySelectorAll("button")].find((x) => /Gift b/.test(x.textContent ?? ""))!.click(); });
    await act(async () => { [...document.querySelectorAll("button")].find((x) => x.textContent === "Use 2 products")!.click(); });
    act(() => root.unmount());
    host.remove();
    calls.get = [];
    await fieldAt(["s-b"]);
    expect(calls.get).toContain("/v1/commerce/product-search?ids=s-b&merchantId=m1&limit=100");
    vi.unstubAllGlobals();
  });
});
