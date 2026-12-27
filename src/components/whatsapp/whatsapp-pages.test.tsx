// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** WhatsApp channel pages: the real pages against the api's answers. Only the api, the router, the toaster and the signed-in business are replaced. */

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), replace: vi.fn(), push: vi.fn(), query: "" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.query), useRouter: () => ({ replace: h.replace, push: h.push }), usePathname: () => "/dashboard/content/whatsapp" }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, user: { _id: "u1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: "owner" }], business: { _id: "b1", name: "Table Story" } }), useOptionalAuth: () => null }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => ({ state: "priced", peaks: 45, upTo: false }) }));
vi.mock("@/components/integrations/whatsapp-embedded-signup", () => ({ WhatsAppEmbeddedSignup: (p: { shop?: string; onDisconnected?: () => void; onConnected?: (r: unknown) => void }) => <><button data-testid="signup" data-shop={p.shop ?? ""} onClick={() => p.onDisconnected?.()}>signup</button><button data-testid="connect" onClick={() => p.onConnected?.({ registrationMessage: "Your number still has to be registered with Meta.", movedFromOtherBusiness: 1, movedFromBusinesses: [{ businessId: "b9", name: "Table Story Kochi" }] })}>connect</button></> }));
vi.mock("@/components/inbox/whatsapp-replies", () => ({ WhatsappRepliesControl: () => <div data-testid="replies">replies</div> }));
vi.mock("@/hooks/use-inbox-desk", () => ({ useDeskSettings: () => ({ isError: false, isPending: false, data: {}, refetch: vi.fn() }) }));
vi.mock("@/hooks/use-autonomy-page", () => ({ useOrgRole: () => "owner" }));

const { WhatsAppOverview } = await import("./whatsapp-overview");
const { MessageTemplatesPage } = await import("./message-templates-page");
const { MessageEditorPage } = await import("./message-editor");
const { ApiError } = await import("@/lib/api");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  h.query = "";
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
  h.get.mockReset();
  h.post.mockReset();
});

const row = (over: Record<string, unknown>) => ({
  key: "yours:x", source: "yours", name: "x", title: "X", kind: "offer", snippet: null, languages: [{ language: "en", languageName: "English", state: "approved", reason: null, id: "t1" }], usedIn: null,
  flags: { needs: false, meta: false, ready: true, draft: false }, bucket: "ready", next: { kind: "add_language", label: "Add a language", id: "t1" }, editable: true, problem: null, changedBy: null, changedAt: null, ...over,
});
const LIST = {
  connected: true, total: 3, languageVersions: 3, truncated: false, counts: { needs: 1, meta: 0, ready: 2, draft: 0 }, peakhour: { ready: 1, total: 1 },
  rows: [
    row({ key: "yours:order_delayed", name: "order_delayed", title: "Order delayed", kind: "service", flags: { needs: true, meta: false, ready: false, draft: false }, bucket: "needs", problem: "A service message can't include an offer", languages: [{ language: "en", languageName: "English", state: "refused", reason: "A service message can't include an offer", id: "t2" }], next: { kind: "fix", label: "Fix", id: "t2" } }),
    row({ key: "yours:hampers", name: "hampers", title: "Christmas hampers", snippet: "Hampers ship until 17 Dec", usedIn: "Promo messages" }),
    row({ key: "peakhour:order_confirmed", source: "peakhour", name: "order_confirmed", title: "Order confirmed", kind: "service", editable: false, usedIn: "Order updates", languages: [{ language: "en", languageName: "English", state: "approved", reason: null }], next: { kind: "peakhour", label: "Peakhour sends it" } }),
  ],
};
const RESULTS = { window: { from: "2026-11-03T00:00:00Z", to: "2026-11-30T00:00:00Z" }, carts: { sent: 512, cameBack: 29 }, promos: { count: 4, sent: 4685, orders: 51 }, fee: { state: "ok", minor: 397000, perMessageMinor: 85, currency: "INR" } };

const HEALTH = { connected: true, state: "ok", quality: "GREEN", tier: "TIER_1K", dailyLimit: 1000, unlimited: false, nameStatus: "APPROVED", flagged: false, checkedAt: "2026-12-21T08:00:00Z", refreshFailed: false };
const STORES = { stores: [{ merchantId: "m1", platform: "shopify", name: "Table Story", shopDomain: "tablestory.in", currency: "INR", primary: true }] };

function serve(over: Record<string, unknown> = {}) {
  h.get.mockImplementation((path: string) => {
    const hit = Object.entries({ "/connection": { connected: true, phoneNumber: "+91 484 000 210" }, "/message-list": LIST, "/results": RESULTS, "/number-health": HEALTH, "/v1/commerce/stores": STORES, ...over }).find(([k]) => String(path).endsWith(k));
    if (!hit) return new Promise(() => {});
    const v = hit[1];
    return v instanceof Error ? Promise.reject(v) : Promise.resolve(v);
  });
}
async function mount(el: React.ReactElement, client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<QueryClientProvider client={client}>{el}</QueryClientProvider>));
  await flush();
}
const flush = async () => { for (let i = 0; i < 4; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 15)))); };
const text = () => host.textContent ?? "";
const btn = (label: string | RegExp) => [...document.querySelectorAll("button")].find((b) => (typeof label === "string" ? b.textContent === label : label.test(b.textContent ?? ""))) as HTMLButtonElement | undefined;
const click = async (el: Element | undefined) => { await act(async () => void (el as HTMLElement).click()); await flush(); };
const type = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
};

describe("WhatsApp page", () => {
  it("connected: what is blocked comes first, then the figures, with the health of the number", async () => {
    serve();
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(text()).toContain("Meta refused “Order delayed”");
    expect(text()).toContain("Meta said: A service message can't include an offer");
    expect(text()).toContain("1 message is not going out");
    expect(text()).toContain("512");
    expect(text()).toContain("29 carts came back");
    expect(text()).toContain("₹3,970");
    expect(text()).toContain("billed by Meta for each message delivered, not by Peakhour");
    expect(text()).toContain("Health of your number");
    expect(text()).not.toContain("Not available");
    expect(text()).toContain("1 of 1 ready");
    expect(host.querySelector('[data-testid="replies"]')).not.toBeNull();
    expect(host.querySelector("details")?.hasAttribute("open")).toBe(false);
  });
  it("not connected: the whole page is the one connect choice", async () => {
    serve({ "/connection": { connected: false } });
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(host.querySelector('[data-testid="signup"]')).not.toBeNull();
    expect(text()).not.toContain("Needs you");
    expect(h.get.mock.calls.some(([p]) => String(p).endsWith("/message-list"))).toBe(false);
  });
  it("an unread figure is an error, never zero; the rest of the page still shows", async () => {
    serve({ "/results": new ApiError("X", "boom", 500) });
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(text()).toContain("Couldn't load your WhatsApp figures");
    expect(text()).toContain("Meta refused “Order delayed”");
  });
  it("an unread message list is an error, not 'all ready'", async () => {
    serve({ "/message-list": new ApiError("X", "boom", 500) });
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(text()).toContain("Couldn't load");
    expect(text()).not.toMatch(/All \d+ messages are ready/);
  });
  it("lost access says Waiting for Meta", async () => {
    serve({ "/connection": { connected: true, needsReauth: true } });
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(text()).toContain("Waiting for Meta");
  });
});

describe("Message templates", () => {
  it("lists blocked first, with each language's state, where it is used and the next step", async () => {
    serve();
    await mount(<MessageTemplatesPage />);
    const items = [...host.querySelectorAll('ul[aria-label="Messages"] > li')].map((li) => li.textContent ?? "");
    expect(items[0]).toContain("Order delayed");
    expect(items[0]).toContain("English · not approved");
    expect(items[0]).toContain("Fix");
    expect(items[1]).toContain("Promo messages");
    expect(items[2]).toContain("Sent by Peakhour");
    expect(text()).toContain("3 messages in 3 language versions.");
  });
  it("a search with no match says so and can be cleared", async () => {
    serve();
    await mount(<MessageTemplatesPage />);
    await type(host.querySelector('input[type="search"]') as HTMLInputElement, "diwali");
    expect(text()).toContain("No message matches “diwali”.");
    await click(btn("Clear search"));
    expect(text()).toContain("Christmas hampers");
  });
  it("an unread list is an error, not empty", async () => {
    serve({ "/message-list": new ApiError("X", "boom", 500) });
    await mount(<MessageTemplatesPage />);
    expect(text()).toContain("Couldn't load your messages");
    expect(text()).not.toContain("No messages yet");
  });
  it("no messages yet is its own state", async () => {
    serve({ "/message-list": { ...LIST, rows: [], total: 0, languageVersions: 0, counts: { needs: 0, meta: 0, ready: 0, draft: 0 }, peakhour: { ready: 0, total: 0 } } });
    await mount(<MessageTemplatesPage />);
    expect(text()).toContain("No messages yet");
  });
  it("not connected: you can still write, and are told Meta can only approve once connected", async () => {
    serve({ "/connection": { connected: false } });
    await mount(<MessageTemplatesPage />);
    expect(text()).toContain("Connect WhatsApp first.");
    expect(text()).toContain("Christmas hampers");
  });
  it("Add a language opens only when pressed", async () => {
    serve();
    await mount(<MessageTemplatesPage />);
    expect(document.body.textContent).not.toContain("Add a language to");
    await click(btn("Add a language"));
    expect(document.body.textContent).toContain("Add a language to “Christmas hampers”");
  });
});

const STORED = (over: Record<string, unknown> = {}) => ({
  template: { _id: "t2", name: "order_delayed", language: "en", category: "UTILITY", status: "rejected", rejectionReason: "A service message can't include an offer", updatedByName: "Meera Nair", updatedAt: "2026-12-02T10:00:00Z", components: { body: { text: "Hi {{1}}, your order is late. Use SORRY10 for 10% off." }, variables: [{ label: "customer name", example: "" }] }, ...over },
});

describe("one message", () => {
  it("shows Meta's refusal and the stored blank by its name, and holds Send until the example is given", async () => {
    serve({ "/studio/templates/t2": STORED() });
    await mount(<MessageEditorPage id="t2" />);
    expect(text()).toContain("Meta refused this on 2 Dec.");
    expect(text()).toContain("A service message can't include an offer");
    expect((host.querySelector("#wa-body") as HTMLTextAreaElement).value).toBe("Hi {customer name}, your order is late. Use SORRY10 for 10% off.");
    expect(text()).toContain("Add an example for “customer name”");
    expect(btn("Send to Meta…")!.disabled).toBe(true);
    expect(btn(/^Suggest a fix/)).toBeDefined();
  });
  it("with every blank sampled, Send opens, asks first, and saves the numbered blank with its example before submitting", async () => {
    serve({ "/studio/templates/t2": STORED() });
    h.post.mockImplementation((path: string) => (String(path).endsWith("/draft") ? Promise.resolve({ template: { _id: "t2" } }) : Promise.resolve({ template: { _id: "t2" } })));
    await mount(<MessageEditorPage id="t2" />);
    await click(host.querySelector("details summary") ?? undefined);
    await type(host.querySelector('input[id="wa-sample-customer name"]') as HTMLInputElement, "Lakshmi");
    expect(btn("Send to Meta…")!.disabled).toBe(false);
    await click(btn("Send to Meta…"));
    expect(h.post).not.toHaveBeenCalled();
    await click(btn("Send to Meta"));
    const [draftPath, draftBody] = h.post.mock.calls[0]!;
    expect(String(draftPath)).toMatch(/templates\/draft$/);
    expect(draftBody).toMatchObject({ id: "t2", name: "order_delayed", category: "UTILITY", components: { body: { text: "Hi {{1}}, your order is late. Use SORRY10 for 10% off." }, variables: [{ label: "customer name", example: "Lakshmi" }] } });
    expect(String(h.post.mock.calls[1]![0])).toMatch(/templates\/t2\/submit$/);
  });
  it("Meta's own warning that the message needs replacing is a question, asked once with the api's sentence", async () => {
    serve({ "/studio/templates/t2": STORED({ components: { body: { text: "Your order is late, sorry for the wait." } }, status: "draft" }) });
    h.post.mockImplementation((path: string, body?: { confirmReplaceApproved?: boolean }) => {
      if (String(path).endsWith("/draft")) return Promise.resolve({ template: { _id: "t2" } });
      return body?.confirmReplaceApproved ? Promise.resolve({ template: { _id: "t2" } }) : Promise.reject(new ApiError("SUBMIT_WOULD_UNPUBLISH", "Meta has this APPROVED and it can be sent right now.", 409));
    });
    await mount(<MessageEditorPage id="t2" />);
    await click(btn("Send to Meta…"));
    await click(btn("Send to Meta"));
    expect(document.body.textContent).toContain("Meta has this APPROVED and it can be sent right now.");
    await click(btn("Replace it and send to Meta"));
    expect(h.post.mock.calls.at(-1)![1]).toEqual({ confirmReplaceApproved: true });
  });
  it("a message with Meta is read-only, and says why", async () => {
    serve({ "/studio/templates/t2": STORED({ status: "submitted", rejectionReason: undefined }) });
    await mount(<MessageEditorPage id="t2" />);
    expect(text()).toContain("You can read it, but not change it until Meta answers.");
    expect((host.querySelector("#wa-body") as HTMLTextAreaElement).closest("fieldset")!.disabled).toBe(true);
  });
  it("a gone message says so, with the way back", async () => {
    serve({ "/studio/templates/zz": new ApiError("NOT_FOUND", "Template not found", 404) });
    await mount(<MessageEditorPage id="zz" />);
    expect(text()).toContain("This message is gone");
    expect(host.querySelector('a[href="/dashboard/content/whatsapp/templates"]')).not.toBeNull();
  });
  it("a read that fails is an error, not 'gone'", async () => {
    serve({ "/studio/templates/t2": new ApiError("X", "boom", 500) });
    await mount(<MessageEditorPage id="t2" />);
    expect(text()).toContain("Couldn't load this message");
    expect(text()).not.toContain("This message is gone");
  });
  it("a new message opens on the question; Draft it is priced and a failed draft keeps the words", async () => {
    serve();
    h.post.mockRejectedValue(new ApiError("AI_ERROR", "Couldn't draft a template right now. Please try again.", 502));
    await mount(<MessageEditorPage />);
    expect(text()).toContain("What do you want to tell your customers?");
    await type(host.querySelector("textarea") as HTMLTextAreaElement, "Tell people about the sale");
    await click(btn(/^Draft it/));
    expect(text()).toContain("Your words are still here");
    expect((host.querySelector("textarea") as HTMLTextAreaElement).value).toBe("Tell people about the sale");
  });
  it("not enough Peaks says writing yourself is free and offers Add Peaks", async () => {
    serve();
    h.post.mockRejectedValue(new ApiError("CREDITS_EXHAUSTED", "Peaks exhausted", 429));
    await mount(<MessageEditorPage />);
    await type(host.querySelector("textarea") as HTMLTextAreaElement, "Tell people about the sale");
    await click(btn(/^Draft it/));
    expect(text()).toContain("Writing it yourself and sending it to Meta are free.");
    expect(host.querySelector('a[href="/dashboard/settings/billing"]')).not.toBeNull();
  });
});

describe("what the editor does not show is kept", () => {
  const RICH = STORED({
    status: "draft",
    components: {
      header: { format: "IMAGE" },
      body: { text: "Your order is late, sorry for the wait." },
      buttons: [{ type: "QUICK_REPLY", text: "Track" }, { type: "QUICK_REPLY", text: "Cancel" }, { type: "PHONE_NUMBER", text: "Call", phone_number: "+911234567890" }, { type: "URL", text: "Open", url: "https://a.example" }, { type: "URL", text: "Second", url: "https://b.example" }],
    },
  });
  it("a body edit saves the picture heading, the quick replies, the phone button and the extra links untouched", async () => {
    serve({ "/studio/templates/t2": RICH });
    h.post.mockImplementation(() => Promise.resolve({ template: { _id: "t2" } }));
    await mount(<MessageEditorPage id="t2" />);
    await type(host.querySelector("#wa-body") as HTMLTextAreaElement, "Your order is running late. Sorry about the wait.");
    await click(btn(/^Save draft/));
    const sent = h.post.mock.calls[0]![1].components;
    expect(sent.header).toEqual({ format: "IMAGE" });
    expect(sent.buttons).toEqual((RICH.template.components as unknown as { buttons: unknown }).buttons);
    expect(sent.body.text).toBe("Your order is running late. Sorry about the wait.");
  });
  it("changing the one link the editor shows changes only that button", async () => {
    serve({ "/studio/templates/t2": RICH });
    h.post.mockImplementation(() => Promise.resolve({ template: { _id: "t2" } }));
    await mount(<MessageEditorPage id="t2" />);
    await type(host.querySelector("#wa-btn-text") as HTMLInputElement, "Track my order");
    await click(btn(/^Save draft/));
    const b = h.post.mock.calls[0]![1].components.buttons;
    expect(b.map((x: { text: string }) => x.text)).toEqual(["Track", "Cancel", "Call", "Track my order", "Second"]);
  });
  it("Suggest a fix changes the words and keeps the rest", async () => {
    serve({ "/studio/templates/t2": STORED({ components: RICH.template.components }) });
    h.post.mockImplementation((path: string) => (String(path).endsWith("/repair") ? Promise.resolve({ repair: { category: "UTILITY", explanation: "ok", components: { body: { text: "Your order is late." }, buttons: [{ type: "QUICK_REPLY", text: "Model" }] } } }) : Promise.resolve({ template: { _id: "t2" } })));
    await mount(<MessageEditorPage id="t2" />);
    await click(btn(/^Suggest a fix/));
    expect((host.querySelector("#wa-body") as HTMLTextAreaElement).value).toBe("Your order is late.");
    await click(btn(/^Save draft/));
    const c = h.post.mock.calls.at(-1)![1].components;
    expect(c.header).toEqual({ format: "IMAGE" });
    expect(c.buttons).toHaveLength(5);
  });
});

describe("sending, refused and retried", () => {
  const DRAFT = STORED({ status: "draft", components: { body: { text: "Your order is late, sorry for the wait." } } });
  it("a confirmed replace that is refused again says so and does not ask again", async () => {
    serve({ "/studio/templates/t2": DRAFT });
    h.post.mockImplementation((path: string) => (String(path).endsWith("/draft") ? Promise.resolve({ template: { _id: "t2" } }) : Promise.reject(new ApiError("SUBMIT_WOULD_UNPUBLISH", "Meta has this APPROVED.", 409))));
    await mount(<MessageEditorPage id="t2" />);
    await click(btn("Send to Meta…"));
    await click(btn("Send to Meta"));
    await click(btn("Replace it and send to Meta"));
    expect(text() + document.body.textContent).toContain("refused it again");
    expect(document.body.textContent).not.toContain("takes a live message off the air");
  });
  it("a new message that was saved but refused stays on that row: the retry saves over it", async () => {
    h.query = "name=late&language=en";
    serve({});
    let submits = 0;
    h.post.mockImplementation((path: string) => {
      if (String(path).endsWith("/draft")) return Promise.resolve({ template: { _id: "n1" } });
      submits += 1;
      return submits === 1 ? Promise.reject(new ApiError("X", "Meta is busy. Try again.", 502)) : Promise.resolve({ template: { _id: "n1" } });
    });
    await mount(<MessageEditorPage />);
    await type(host.querySelector("#wa-body") as HTMLTextAreaElement, "Your order is late, sorry for the wait.");
    await click(btn("Send to Meta…"));
    await click(btn("Send to Meta"));
    await click(btn("Send to Meta…"));
    await click(btn("Send to Meta"));
    const drafts = h.post.mock.calls.filter(([p]) => String(p).endsWith("/draft"));
    expect(drafts[0]![1].id).toBeUndefined();
    expect(drafts[1]![1].id).toBe("n1");
  });
  it("an existing message keeps its stored name; another language of it too", async () => {
    serve({ "/studio/templates/t2": STORED({ status: "draft", name: "order_delayed_v2", components: { body: { text: "Your order is late, sorry for the wait." } } }) });
    h.post.mockImplementation(() => Promise.resolve({ template: { _id: "t2" } }));
    await mount(<MessageEditorPage id="t2" />);
    await click(host.querySelector("details summary") ?? undefined);
    expect((host.querySelector("#wa-name") as HTMLInputElement).disabled).toBe(true);
    await click(btn(/^Save draft/));
    expect(h.post.mock.calls[0]![1].name).toBe("order_delayed_v2");
  });
  it("the category notice is still there after the page moves to the saved message", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    serve({ "/studio/templates/t2": DRAFT });
    h.post.mockImplementation((path: string) => Promise.resolve(String(path).endsWith("/submit") ? { template: { _id: "t2" }, notice: "Meta filed this as an Offer." } : { template: { _id: "t2" } }));
    await mount(<MessageEditorPage id="t2" />, client);
    await click(btn("Send to Meta…"));
    await click(btn("Send to Meta"));
    expect(text()).toContain("Meta filed this as an Offer.");
    await act(async () => root!.unmount());
    root = null;
    document.body.innerHTML = "";
    serve({ "/studio/templates/t2": { template: { ...DRAFT.template, status: "submitted" } } });
    await mount(<MessageEditorPage id="t2" />, client);
    expect(text()).toContain("Meta filed this as an Offer.");
  });
  it("the language row stays usable while the message is with Meta", async () => {
    serve({ "/studio/templates/t2": STORED({ status: "submitted", rejectionReason: undefined }), "/message-list": { ...LIST, rows: [...LIST.rows, row({ key: "yours:order_delayed", name: "order_delayed", title: "Order delayed", languages: [{ language: "en", languageName: "English", state: "waiting", reason: null, id: "t2" }] })] } });
    await mount(<MessageEditorPage id="t2" />);
    const add = btn("+ Add a language")!;
    expect(add.closest("fieldset[disabled]")).toBeNull();
  });
});

describe("health of your number and the store row (WA2)", () => {
  it("the health tile says the rating and the sending limit in plain words", async () => {
    serve();
    await mount(<WhatsAppOverview source="peakhour" />);
    const tile = [...host.querySelectorAll('[data-slot="tile"]')].find((t) => t.textContent?.includes("Health of your number"))!;
    expect(tile.textContent).toContain("High");
    expect(tile.textContent).toContain("Up to 1,000 customers a day");
    expect(tile.textContent).toContain("Name approved by Meta");
  });
  it("a low rating, a flag and an unknown limit are each said, never hidden", async () => {
    serve({ "/number-health": { ...HEALTH, quality: "RED", flagged: true, tier: null, dailyLimit: null } });
    await mount(<WhatsAppOverview source="peakhour" />);
    const t = host.textContent ?? "";
    expect(t).toContain("Low");
    expect(t).toContain("Meta has flagged this number.");
    expect(t).toContain("Meta does not show the daily limit.");
  });
  it("Meta could not be asked: an error with Try again, not 'Not available' and not a rating", async () => {
    serve({ "/number-health": new ApiError("META_UNAVAILABLE", "x", 502) });
    await mount(<WhatsAppOverview source="peakhour" />);
    const tile = [...host.querySelectorAll('[data-slot="tile"]')].find((t) => t.textContent?.includes("Health of your number"))!;
    expect(tile.textContent).toContain("Couldn't ask Meta just now.");
    expect(tile.textContent).not.toContain("High");
    const before = h.get.mock.calls.filter(([p]) => String(p).endsWith("/number-health")).length;
    await click([...tile.querySelectorAll("button")].find((b) => b.textContent === "Try again"));
    expect(h.get.mock.calls.filter(([p]) => String(p).endsWith("/number-health")).length).toBeGreaterThan(before);
  });
  it("lost access says Waiting for Meta in the tile", async () => {
    serve({ "/number-health": new ApiError("NEEDS_REAUTH", "x", 409) });
    await mount(<WhatsAppOverview source="peakhour" />);
    const tile = [...host.querySelectorAll('[data-slot="tile"]')].find((t) => t.textContent?.includes("Health of your number"))!;
    expect(tile.textContent).toContain("Waiting for Meta");
  });
  it("the last answer is shown as the last answer when Meta could not be asked to refresh it", async () => {
    serve({ "/number-health": { ...HEALTH, refreshFailed: true } });
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(text()).toContain("Meta could not be asked just now. Last checked");
  });
  it("Connection settings names the store, the platform and the way to its settings", async () => {
    serve();
    await mount(<WhatsAppOverview source="peakhour" />);
    const d = host.querySelector("details")!;
    expect(d.textContent).toContain("tablestory.in, on Shopify.");
    expect(d.textContent).toContain("Belongs to this business.");
    expect((d.querySelector('a[href="/dashboard/integrations"]') as HTMLAnchorElement | null)?.textContent).toBe("Store settings");
  });
  it("no store, and a store that could not be read, are different sentences", async () => {
    serve({ "/v1/commerce/stores": { stores: [] } });
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(host.querySelector("details")!.textContent).toContain("none linked to this business");
    act(() => root!.unmount());
    root = null;
    document.body.innerHTML = "";
    serve({ "/v1/commerce/stores": new ApiError("X", "boom", 500) });
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(host.querySelector("details")!.textContent).toContain("Couldn't load your store.");
    expect(host.querySelector("details")!.textContent).not.toContain("none linked");
  });
});

describe("the page around the connection", () => {
  it("a disconnect reads the connection again", async () => {
    serve();
    await mount(<WhatsAppOverview source="peakhour" />);
    const before = h.get.mock.calls.filter(([p]) => String(p).endsWith("/connection")).length;
    serve({ "/connection": { connected: false } });
    await click(host.querySelector('[data-testid="signup"]') ?? undefined);
    expect(h.get.mock.calls.filter(([p]) => String(p).endsWith("/connection")).length).toBeGreaterThan(before);
    await flush();
    expect(text()).not.toContain("Needs you");
  });
  it("Needs you names what is waiting when nothing is blocked, and a message with no languages does not crash the page", async () => {
    serve({ "/message-list": { ...LIST, total: 3, counts: { needs: 0, meta: 1, ready: 1, draft: 1 }, rows: [row({ key: "peakhour:z", source: "peakhour", title: "Order on its way", editable: false, languages: [], flags: { needs: false, meta: false, ready: false, draft: false } }), ...LIST.rows.slice(1)] } });
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(text()).toContain("Nothing is blocked.");
    expect(text()).toContain("1 is with Meta, 1 is a draft");
    expect(text()).toContain("Order on its way");
    expect(text()).toContain("Not sent yet");
  });
  it("a lost connection puts Peakhour's waiting messages in Needs you with a reconnect step", async () => {
    serve({ "/message-list": { ...LIST, counts: { needs: 1, meta: 0, ready: 0, draft: 0 }, rows: [row({ key: "peakhour:c", source: "peakhour", title: "Cart reminder", editable: false, problem: "Peakhour can't see Meta's answer until you reconnect WhatsApp.", flags: { needs: true, meta: false, ready: false, draft: false }, bucket: "needs", languages: [{ language: "en", languageName: "English", state: "not_sent", reason: "x" }], next: { kind: "reconnect", label: "Reconnect WhatsApp" } })] } });
    await mount(<WhatsAppOverview source="peakhour" />);
    expect(text()).toContain("until you reconnect WhatsApp");
    expect(host.textContent).toContain("Reconnect WhatsApp");
  });
});


describe("round 2", () => {
  it("with ?shop= only the store's own signup card shows, never this session's Connected view", async () => {
    serve();
    await mount(<WhatsAppOverview shop="table-story.myshopify.com" source="shopify" />);
    expect((host.querySelector('[data-testid="signup"]') as HTMLElement).dataset.shop).toBe("table-story.myshopify.com");
    expect(text()).not.toContain("Needs you");
    expect(text()).not.toContain("Connected");
    expect(h.get.mock.calls.some(([p]) => String(p).endsWith("/message-list"))).toBe(false);
  });
  it("what the connect said stays on the Connected view as a banner", async () => {
    serve({ "/connection": { connected: false } });
    await mount(<WhatsAppOverview source="peakhour" />);
    serve();
    await click(host.querySelector('[data-testid="connect"]') ?? undefined);
    await flush();
    expect(text()).toContain("WhatsApp is connected.");
    expect(text()).toContain("Your number still has to be registered with Meta.");
    expect(text()).toContain("Table Story Kochi");
    await click(btn("Got it"));
    expect(text()).not.toContain("WhatsApp is connected.");
  });
  it("an older message saved without names still has its blank and its example box", async () => {
    serve({ "/studio/templates/t2": STORED({ status: "draft", components: { body: { text: "Hi {{1}}, order {{2}} is late." } } }) });
    await mount(<MessageEditorPage id="t2" />);
    await click(host.querySelector("details summary") ?? undefined);
    expect(host.querySelector('input[id="wa-sample-detail 1"]')).not.toBeNull();
    expect(host.querySelector('input[id="wa-sample-detail 2"]')).not.toBeNull();
  });
  it("a title with no Latin letters is saved under a generated ASCII name", async () => {
    serve();
    h.post.mockResolvedValue({ template: { _id: "t9" } });
    await mount(<MessageEditorPage />);
    await click(btn("Write it myself · free"));
    await click(host.querySelector("details summary") ?? undefined);
    await type(host.querySelector("#wa-name") as HTMLInputElement, "ഓണം");
    await type(host.querySelector("#wa-body") as HTMLTextAreaElement, "Onam wishes from all of us");
    expect(btn(/^Save draft/)!.disabled).toBe(false);
    await click(btn(/^Save draft/));
    expect((h.post.mock.calls[0]![1] as { name: string }).name).toMatch(/^message_[a-z0-9]{8}$/);
  });
  it("a new message titled like one you have warns, and offers to open it or add a language", async () => {
    serve({ "/message-list": { ...LIST, rows: [row({ key: "yours:hampers", name: "hampers", title: "Christmas hampers", languages: [{ language: "ml", languageName: "Malayalam", state: "approved", reason: null, id: "t1" }] })] } });
    await mount(<MessageEditorPage />);
    await click(btn("Write it myself · free"));
    await click(host.querySelector("details summary") ?? undefined);
    await type(host.querySelector("#wa-name") as HTMLInputElement, "hampers");
    expect(text()).toContain("You already have a message called “Christmas hampers”");
    expect(host.querySelector('a[href="/dashboard/content/whatsapp/templates/t1"]')).not.toBeNull();
    await click(btn("Add a language"));
    expect(document.body.textContent).toContain("Add a language to “Christmas hampers”");
  });
  it("past the list's cap, a name already taken is found by asking the api", async () => {
    serve({ "/message-list": { ...LIST, truncated: true }, "/templates/check-existing": { exists: true } });
    await mount(<MessageEditorPage />);
    await click(btn("Write it myself · free"));
    await click(host.querySelector("details summary") ?? undefined);
    await type(host.querySelector("#wa-name") as HTMLInputElement, "Old one");
    await type(host.querySelector("#wa-body") as HTMLTextAreaElement, "Hello there friend");
    await flush();
    expect(text()).toContain("You already have “Old one” in English");
    expect(btn(/^Save draft/)!.disabled).toBe(true);
  });
  it("a half-filled button is a thing to fix and is not drawn in the preview", async () => {
    serve({ "/studio/templates/t2": STORED({ status: "draft", components: { body: { text: "Your order is late, sorry for the wait." } } }) });
    await mount(<MessageEditorPage id="t2" />);
    await click(host.querySelector("details summary") ?? undefined);
    await type(host.querySelector("#wa-btn-text") as HTMLInputElement, "Track my order");
    expect(text()).toContain("Finish the button");
    expect(host.querySelector('[data-testid="wa-preview"]')!.textContent).not.toContain("Track my order");
    await type(host.querySelector("#wa-btn-url") as HTMLInputElement, "https://a.example");
    expect(text()).not.toContain("Finish the button");
    expect(host.querySelector('[data-testid="wa-preview"]')!.textContent).toContain("Track my order");
  });
  it("dismissing the replace question says nothing was sent and the approved one is live", async () => {
    serve({ "/studio/templates/t2": STORED({ components: { body: { text: "Your order is late, sorry for the wait." } }, status: "draft" }) });
    h.post.mockImplementation((path: string) => (String(path).endsWith("/draft") ? Promise.resolve({ template: { _id: "t2" } }) : Promise.reject(new ApiError("SUBMIT_WOULD_UNPUBLISH", "Meta has this APPROVED and it can be sent right now.", 409))));
    await mount(<MessageEditorPage id="t2" />);
    await click(btn("Send to Meta…"));
    await click(btn("Send to Meta"));
    await click(btn("Keep the approved one"));
    expect(text()).toContain("Nothing was sent. The approved version is still live.");
  });
  it("Peakhour's own not-sent messages are in their own filter, not Needs you", async () => {
    serve({ "/message-list": { ...LIST, counts: { needs: 0, meta: 0, ready: 0, draft: 0, working: 1 }, rows: [row({ key: "peakhour:w", source: "peakhour", title: "Cart reminder", editable: false, bucket: "working", flags: { needs: false, meta: false, ready: false, draft: false, working: true }, languages: [{ language: "en", languageName: "English", state: "not_sent", reason: null }], next: { kind: "peakhour", label: "Peakhour will send it" } })] } });
    await mount(<MessageTemplatesPage />);
    expect(text()).toContain("Peakhour is sending");
    expect(text()).toContain("Peakhour will send it");
  });
});

describe("a button link with a gold word", () => {
  const LINK = STORED({ status: "draft", components: { body: { text: "Your order is late, sorry for the wait." }, buttons: [{ type: "URL", text: "Track", url: "https://tablestory.in/o/{{1}}", example: "https://tablestory.in/o/TS-1042" }] } });
  it("shows the example link, and a body edit keeps it", async () => {
    serve({ "/studio/templates/t2": LINK });
    h.post.mockImplementation(() => Promise.resolve({ template: { _id: "t2" } }));
    await mount(<MessageEditorPage id="t2" />);
    await click(host.querySelector("details summary") ?? undefined);
    expect((host.querySelector("#wa-btn-example") as HTMLInputElement).value).toBe("https://tablestory.in/o/TS-1042");
    await type(host.querySelector("#wa-body") as HTMLTextAreaElement, "Your order is running late. Sorry about the wait.");
    await click(btn(/^Save draft/));
    expect(h.post.mock.calls[0]![1].components.buttons).toEqual([{ type: "URL", text: "Track", url: "https://tablestory.in/o/{{1}}", example: "https://tablestory.in/o/TS-1042" }]);
  });
  it("with no example link it is a thing to fix, and Send stays shut; a link with no gold word has no such box", async () => {
    serve({ "/studio/templates/t2": STORED({ status: "draft", components: { body: { text: "Your order is late, sorry for the wait." }, buttons: [{ type: "URL", text: "Track", url: "https://tablestory.in/o/{{1}}" }] } }) });
    await mount(<MessageEditorPage id="t2" />);
    expect(text()).toContain("Add an example link for the button");
    expect(btn("Send to Meta…")!.disabled).toBe(true);
    await click(host.querySelector("details summary") ?? undefined);
    await type(host.querySelector("#wa-btn-url") as HTMLInputElement, "https://tablestory.in/orders");
    expect(host.querySelector("#wa-btn-example")).toBeNull();
    expect(text()).not.toContain("Add an example link");
  });
});
