// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** INBOXR: the topic page as drawn: what customers wrote, answered X of Y, where, product pages, Add an answer in place, Not now, the Answered strip. Only the api, the router and the signed-in business are replaced. */

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/inbox/asks" }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post, patch: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, user: { _id: "u1" }, org: { _id: "o1" }, orgs: [], business: { _id: "b1", name: "Shop" } }) }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => ({ days: 28, from: "2026-11-10", to: "2026-12-07", label: "Last 28 days" }) }));
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => ({ data: [{ platform: "shopify", shopDomain: "tablestory.myshopify.com", primary: true }] }) }));

const { AsksView } = await import("./asks-view");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (over: Record<string, unknown> = {}) => ({
  key: "delivery_times", type: "missing_store_info", title: "Delivery before Christmas", count: 41, shopperDays: 38, trend: "up", why: "Shoppers asked and the assistant had nothing written.",
  nextStep: { label: "Add an answer", kind: "knowledge" }, impact: { basis: "conversations", customers: 38, asks: 41, line: "41 times, 38 customers" }, conversations: { count: 0, linkable: false, reason: "No conversation is kept for this yet." },
  priority: { blocked: false, top: false }, dismissible: true, status: "open", evidence: { available: 0, expired: 0 }, surfaces: ["whatsapp", "storefront"], lastAskedAt: "2026-12-06T09:00:00.000Z",
  quotes: [{ text: "If I order the festive hamper today, will it reach Bengaluru before 24 Dec?", surface: "whatsapp" }, { text: "Do you deliver on Sundays in December?", surface: "storefront" }],
  answered: { count: 12, of: 41 }, whereCounts: { whatsapp: 24, storefront: 6 }, productPages: [{ title: "Christmas hamper", adminPath: "/products/777" }], knowledgeRequestId: "req1", ...over,
});
const response = (items: unknown[], over: Record<string, unknown> = {}) => ({ windowDays: 28, since: "2026-11-10T00:00:00.000Z", needsAction: items.length, counts: {}, knowledgeGaps: { count: 0, dismissible: false }, quietCount: 0, items, ...over });

let root: Root | null = null;
let host: HTMLElement;
let client: QueryClient;
beforeEach(() => {
  h.search = "";
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

async function show(data: unknown) {
  h.get.mockResolvedValue(data);
  h.post.mockResolvedValue({});
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<QueryClientProvider client={client}><AsksView /></QueryClientProvider>));
  for (let i = 0; i < 300 && !host.textContent?.includes("Delivery before Christmas") && !host.textContent?.includes("Nothing"); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
}
const click = async (el: Element | null | undefined) => { await act(async () => { (el as HTMLElement).click(); await new Promise((r) => setTimeout(r, 10)); }); };
const button = (label: string) => [...host.querySelectorAll("button, a")].find((b) => b.textContent?.trim() === label);

describe("the topic page as drawn", () => {
  it("asks the api for the store-information topics too", async () => {
    await show(response([item()]));
    expect(h.get).toHaveBeenCalledWith("/v1/insights", { days: "28", storeGaps: "1" });
  });
  it("shows what customers wrote, answered of asked, where, and the product pages", async () => {
    await show(response([item()]));
    const t = host.textContent ?? "";
    expect(t).toContain("The assistant answered only 12 of 41");
    expect(t).toContain("If I order the festive hamper today, will it reach Bengaluru before 24 Dec?");
    expect(t).toContain("Do you deliver on Sundays in December?");
    expect(t).toContain("WhatsApp 24 · Website chat 6");
    expect(t).toContain("Christmas hamper");
    const fix = [...host.querySelectorAll("a")].find((a) => a.textContent?.startsWith("Fix the product page"));
    expect(fix?.getAttribute("href")).toBe("https://admin.shopify.com/store/tablestory/products/777");
  });
  it("shows nothing it was not given: no quotes, no answered line, no pages", async () => {
    await show(response([item({ quotes: undefined, answered: undefined, whereCounts: undefined, productPages: undefined })]));
    const t = host.textContent ?? "";
    expect(t).not.toContain("What customers wrote");
    expect(t).not.toContain("The assistant answered");
    expect(t).not.toContain("Product pages involved");
    expect(host.textContent).not.toContain("Fix the product page");
    // the surfaces list still says where
    expect(t).toContain("Where they asked");
  });
  it("Add an answer opens a box and saves to the topic's own Knowledge request", async () => {
    await show(response([item()]));
    const answerBox = () => host.querySelector("textarea[aria-label^=\"Your answer\"]") as HTMLTextAreaElement | null;
    expect(answerBox()).toBeNull();
    await click(button("Add an answer"));
    const box = answerBox()!;
    expect(box.getAttribute("aria-label")).toContain("Delivery before Christmas");
    // an empty answer is refused where it is typed
    await click(button("Save answer"));
    expect(host.textContent).toContain("Write the answer first.");
    expect(h.post).not.toHaveBeenCalled();
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(box, "Order by 20 Dec for delivery by 24 Dec.");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("Save answer"));
    expect(h.post).toHaveBeenCalledWith("/v1/kb/requests/req1/answer", { content: "Order by 20 Dec for delivery by 24 Dec." });
  });
  it("Not now on a store topic is the topic's own Not now: ONE call, and the api sets its Knowledge request aside with it", async () => {
    await show(response([item()]));
    await click(button("Not now"));
    expect(h.post).toHaveBeenCalledWith("/v1/insights/delivery_times/dismiss");
    expect(h.post).not.toHaveBeenCalledWith(expect.stringContaining("/v1/kb/requests/"));
  });
  it("a set-aside store topic lists under Not now with Bring it back, which restores it through the same path", async () => {
    h.search = "chip=not_now";
    await show(response([item({ status: "dismissed", knowledgeRequestId: undefined })]));
    await click(button("Bring it back"));
    expect(h.post).toHaveBeenCalledWith("/v1/insights/delivery_times/restore");
  });
  it("a product topic's Add an answer is the Knowledge link, and Not now is an insight dismissal", async () => {
    await show(response([item({ key: "size:table", type: "missing_product_info", knowledgeRequestId: undefined, productPages: undefined, nextStep: { label: "Add the size", kind: "knowledge" } })]));
    expect(button("Add an answer")?.getAttribute("href")).toContain("tab=knowledge");
    await click(button("Not now"));
    expect(h.post).toHaveBeenCalledWith("/v1/insights/size%3Atable/dismiss");
  });
  it("the Answered strip lists closed topics with answered of asked; a failed save says so", async () => {
    await show(response([item(), item({ key: "eggless", title: "Is the hamper eggless?", status: "closed", closedNote: "You answered this. The assistant uses your answer.", answered: { count: 23, of: 23 }, knowledgeRequestId: undefined })]));
    const strip = host.querySelector('[data-slot="answered-strip"]');
    expect(strip?.textContent).toContain("Is the hamper eggless?");
    expect(strip?.textContent).toContain("23 of 23");
    h.post.mockRejectedValue(new Error("boom"));
    await click(button("Not now"));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("did not save");
  });
  it("the Knowledge row counts only the questions with no topic of their own", async () => {
    await show(response([item()], { knowledgeGaps: { count: 3, dismissible: false, leftover: 2 } }));
    expect(host.textContent).toContain("2 more questions to answer");
  });
  it("a failed read is an error with Try again, not an empty list", async () => {
    h.get.mockRejectedValue(new Error("down"));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(<QueryClientProvider client={client}><AsksView /></QueryClientProvider>));
    for (let i = 0; i < 100 && !button("Try again"); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
    expect(button("Try again")).toBeDefined();
    expect(host.textContent).not.toContain("Nothing needs an answer");
  });
});

describe("round-1 review", () => {
  const countOf = (label: string) => [...host.querySelectorAll("button, a")].filter((b) => b.textContent?.trim() === label).length;
  const second = () => item({ key: "returns", title: "Returns policy", knowledgeRequestId: "req2" });
  const type = async (el: HTMLTextAreaElement, text: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, text);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("1. a store topic has ONE Add an answer control, not two", async () => {
    await show(response([item()]));
    expect(countOf("Add an answer")).toBe(1);
  });
  it("2. an answer typed for one topic does not follow the merchant to the next topic, and nor does its error", async () => {
    await show(response([item(), second()]));
    await click(button("Add an answer"));
    const box = host.querySelector('textarea[aria-label^="Your answer"]') as HTMLTextAreaElement;
    // an empty save leaves its error showing, and the merchant then types an answer and moves to the next topic without saving
    await click(button("Save answer"));
    expect(host.textContent).toContain("Write the answer first.");
    await type(box, "Order by 20 Dec.");
    h.search = "item=returns";
    act(() => root!.render(<QueryClientProvider client={client}><AsksView /></QueryClientProvider>));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(host.textContent).toContain("Returns policy");
    expect(host.querySelector('textarea[aria-label^="Your answer"]')).toBeNull();
    await click(button("Add an answer"));
    expect((host.querySelector('textarea[aria-label^="Your answer"]') as HTMLTextAreaElement).value).toBe("");
    expect(host.querySelector('[data-slot="answer-box"] [role="alert"]')).toBeNull();
  });
  it("3. an empty request id is no request: the topic is not answered in place and Not now is an insight dismissal", async () => {
    await show(response([item({ key: "size:table", type: "missing_product_info", knowledgeRequestId: "", productPages: undefined, nextStep: { label: "Add the size", kind: "knowledge" } })]));
    expect(host.querySelector('[data-slot="answer-box"]')).toBeNull();
    // its Add an answer is the Knowledge link, not an in-place box on a request that does not exist
    expect(button("Add an answer")?.getAttribute("href")).toContain("tab=knowledge");
    await click(button("Not now"));
    expect(h.post).toHaveBeenCalledWith("/v1/insights/size%3Atable/dismiss");
    expect(h.post).not.toHaveBeenCalledWith(expect.stringContaining("/v1/kb/requests/"));
  });
  it("5. an open store topic WITHOUT a request is not taken off the Knowledge row", async () => {
    await show(response([item({ knowledgeRequestId: undefined })], { knowledgeGaps: { count: 3, dismissible: false } }));
    expect(host.textContent).not.toContain("more questions to answer");
    expect(host.textContent).toContain("3 questions to answer");
  });
  it("8. an answered count that is not a number is not shown, and one past the asks is clamped", async () => {
    await show(response([item({ answered: { count: null, of: 41 } })]));
    expect(host.textContent).not.toContain("The assistant answered");
    await act(async () => root!.unmount());
    document.body.innerHTML = "";
    await show(response([item(), item({ key: "eggless", title: "Is the hamper eggless?", status: "closed", answered: { count: 99, of: 23 }, knowledgeRequestId: undefined }), item({ key: "nuts", title: "Nut free?", status: "closed", answered: { count: null, of: 23 }, knowledgeRequestId: undefined })]));
    const strip = host.querySelector('[data-slot="answered-strip"]')!;
    expect(strip.textContent).toContain("23 of 23");
    expect(strip.textContent).not.toContain("99");
    expect(strip.textContent).not.toContain("null of");
  });
  it("9. two quotes never share a React key (no duplicate-key warning)", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await show(response([item({ quotes: [{ text: "Will it arrive by Christmas?", surface: "whatsapp" }, { text: "Will it arrive by Christmas?", surface: "whatsapp" }] })]));
    expect(err.mock.calls.some((c) => String(c[0]).includes("same key"))).toBe(false);
    err.mockRestore();
  });

  // ── round-2 review ──
  it("1. three chats on ONE topic: the api's leftover is 0, so no phantom row, and the Needs chip says 1", async () => {
    await show(response([item()], { needsAction: 1, knowledgeGaps: { count: 3, dismissible: false, leftover: 0 } }));
    expect(host.textContent).not.toContain("question to answer");
    expect(host.textContent).not.toContain("questions to answer");
    const chip = [...host.querySelectorAll("button, [role='tab'], [role='radio']")].find((b) => b.textContent?.startsWith("Needs an answer"));
    expect(chip?.textContent).toContain("1");
    expect(chip?.textContent).not.toContain("2");
  });
  it("4. on the Needs chip with no topic and a Knowledge row, the 'nothing needs an answer' state is not drawn beside it", async () => {
    await show(response([item({ status: "closed", knowledgeRequestId: undefined })], { needsAction: 1, knowledgeGaps: { count: 4, dismissible: false, leftover: 4 } }));
    expect(host.textContent).toContain("4 questions to answer");
    expect(host.textContent).not.toContain("Nothing needs an answer");
  });
  it("4. with no topic and no row the empty state still says so", async () => {
    await show(response([item({ status: "closed", knowledgeRequestId: undefined })], { needsAction: 0 }));
    expect(host.textContent).toContain("Nothing needs an answer");
  });
  it("6. Fix the product page is not drawn when the second step is the same product link", async () => {
    const same = { label: "Open the product", kind: "product", adminPath: "/products/777" };
    await show(response([item({ key: "size:table", type: "missing_product_info", knowledgeRequestId: undefined, nextStep: { label: "Add the size", kind: "knowledge" }, secondStep: same })]));
    const links = [...host.querySelectorAll("a")].map((x) => x.textContent ?? "");
    expect(links.filter((x) => x.startsWith("Fix the product page") || x.startsWith("Open the product"))).toHaveLength(1);
  });
});
