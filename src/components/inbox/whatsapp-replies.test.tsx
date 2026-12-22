// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { doneToast, handoverAction, type Channel } from "@/lib/inbox-view";
import { handBackToast, RESUME_DRAFT_BODY_NO_ASSISTANT } from "@/lib/wa-inbox-reply";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** "WhatsApp replies" (Order messages only), driven through the real hooks with only the api and the signed-in business replaced. */

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [], business: { _id: "b1" } }) }));

// the page description's "On for shoppers" pill reads the assistant's own status; this file is about WhatsApp wording, so that read is held back
vi.mock("@/hooks/use-commerce-console", () => ({ useAssistantWhere: () => ({ data: undefined }) }));

const { WhatsappRepliesControl } = await import("./whatsapp-replies");
const { AssistantPageDescription } = await import("@/components/commerce/assistant-page-description");
const { useChatAssistant } = await import("@/hooks/use-inbox-desk");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const copy = { title: "TITLE-API", on: "ON-API", off: "OFF-API", keepOutTitle: "KEEP-TITLE-API", keepOut: "KEEP-API", note: "NOTE-API" };
let server: { on: boolean; keepOtherChatsOut: boolean; autoAddressChanges?: boolean };
const answer = () => ({ settings: { aiPaused: false }, whatsappOrderOnly: { ...server }, whatsappOrderOnlyCopy: copy });

let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  server = { on: false, keepOtherChatsOut: false };
  h.get.mockImplementation(async () => answer());
  h.post.mockImplementation(async (_url: string, patch: Partial<typeof server>) => {
    server = { ...server, ...patch };
    return { whatsappOrderOnly: { ...server } };
  });
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
async function mount(el: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<QueryClientProvider client={client}>{el}</QueryClientProvider>));
  await settle();
}
const switches = () => Array.from(host.querySelectorAll<HTMLElement>('[role="switch"]'));
const checked = () => switches().map((s) => s.getAttribute("aria-checked"));
const press = async (i: number) => {
  act(() => switches()[i]!.click());
  await settle();
};
const text = () => host.textContent ?? "";

describe("WhatsApp replies", () => {
  it("shows the api's words, and the second switch only while the first is on", async () => {
    await mount(<WhatsappRepliesControl role="owner" />);
    for (const w of ["WhatsApp replies", "TITLE-API", "OFF-API", "NOTE-API"]) expect(text()).toContain(w);
    expect(text()).not.toContain("KEEP-TITLE-API");
    expect(checked()).toEqual(["false"]);
    await press(0);
    for (const w of ["ON-API", "KEEP-TITLE-API", "KEEP-API", "NOTE-API"]) expect(text()).toContain(w);
    expect(text()).not.toContain("OFF-API");
    expect(checked()).toEqual(["true", "false"]);
  });

  it("each switch saves only itself", async () => {
    server.on = true;
    await mount(<WhatsappRepliesControl role="admin" />);
    await press(1);
    expect(h.post).toHaveBeenLastCalledWith("/v1/inbox-desk/whatsapp-order-only", { keepOtherChatsOut: true });
    expect(checked()).toEqual(["true", "true"]);
    await press(0);
    expect(h.post).toHaveBeenLastCalledWith("/v1/inbox-desk/whatsapp-order-only", { on: false });
    expect(checked()).toEqual(["false"]);
  });

  it("does not move a switch until the api has answered", async () => {
    h.post.mockImplementation(() => new Promise(() => {}));
    await mount(<WhatsappRepliesControl role="owner" />);
    await press(0);
    expect(checked()).toEqual(["false"]);
    expect(switches()[0]!.hasAttribute("disabled") || switches()[0]!.hasAttribute("data-disabled")).toBe(true);
    expect(h.success).not.toHaveBeenCalled();
  });

  it("a failed save is never shown as saved", async () => {
    h.post.mockRejectedValue(new Error("down"));
    await mount(<WhatsappRepliesControl role="owner" />);
    await press(0);
    expect(checked()).toEqual(["false"]);
    expect(text()).toContain("OFF-API");
    expect(h.success).not.toHaveBeenCalled();
    expect(h.error).toHaveBeenCalledWith("Saving the WhatsApp replies setting didn’t work just now. Check your connection and try again.");
  });

  it("keeps the saved answer when the read after it fails", async () => {
    await mount(<WhatsappRepliesControl role="owner" />);
    h.get.mockRejectedValue(new Error("down"));
    await press(0);
    expect(checked()).toEqual(["true", "false"]);
  });

  it.each(["editor", "viewer", null])("%s reads the state and has no switch", async (role) => {
    server = { on: true, keepOtherChatsOut: true };
    await mount(<WhatsappRepliesControl role={role} />);
    expect(switches()).toEqual([]);
    for (const w of ["ON-API", "KEEP-API", "NOTE-API"]) expect(text()).toContain(w);
    expect(text()).toContain("On");
  });

  it("an older api (fields absent) draws nothing", async () => {
    h.get.mockResolvedValue({ settings: { aiPaused: false } });
    await mount(<WhatsappRepliesControl role="owner" />);
    expect(host.innerHTML).toBe("");
  });
});

describe("OR: Change addresses without asking me", () => {
  it("lives under 'Order requests', and says that cancels and refunds always ask", async () => {
    server = { on: false, keepOtherChatsOut: false, autoAddressChanges: false };
    await mount(<WhatsappRepliesControl role="owner" />);
    const g = document.querySelector('[data-testid="order-requests-settings"]')!;
    expect(g.getAttribute("aria-label")).toBe("Order requests");
    expect(g.textContent).toContain("Change addresses without asking me");
    expect(g.textContent).toContain("Cancels and refunds always ask you");
  });
  it("is drawn only when the api sends the field, with its help line", async () => {
    await mount(<WhatsappRepliesControl role="owner" />);
    expect(text()).not.toContain("Change addresses without asking me");
    document.body.innerHTML = "";
    server = { on: true, keepOtherChatsOut: false, autoAddressChanges: false };
    await mount(<WhatsappRepliesControl role="owner" />);
    expect(text()).toContain("Change addresses without asking me");
    expect(text()).toContain("Only for orders that have not shipped. The customer is told once Shopify has the new address.");
  });
  it("saves on its own and shows the saved value", async () => {
    server = { on: true, keepOtherChatsOut: false, autoAddressChanges: false };
    await mount(<WhatsappRepliesControl role="owner" />);
    const i = switches().findIndex((s) => s.getAttribute("aria-label") === "Change addresses without asking me");
    await press(i);
    expect(h.post).toHaveBeenCalledWith(expect.any(String), { autoAddressChanges: true });
    expect(switches()[i]!.getAttribute("aria-checked")).toBe("true");
  });
  it("is read-only text for an editor", async () => {
    server = { on: false, keepOtherChatsOut: false, autoAddressChanges: true };
    await mount(<WhatsappRepliesControl role="editor" />);
    expect(switches()).toHaveLength(0);
    expect(text()).toContain("On");
  });
});

describe("while Order messages only is on, nothing says the assistant replies on WhatsApp", () => {
  it("the Shopper assistant page names WhatsApp only when the mode is off", async () => {
    server.on = true;
    await mount(<AssistantPageDescription />);
    expect(text()).toContain("Answers shoppers on your store");
    expect(text()).not.toContain("WhatsApp");
  });
  it.each([
    ["the mode is off", () => answer()],
    ["the api is older", () => ({ settings: {} })],
  ])("and as before when %s", async (_n, body) => {
    h.get.mockImplementation(async () => body());
    await mount(<AssistantPageDescription />);
    expect(text()).toContain("Answers shoppers on your store and on WhatsApp");
  });
  it("claims nothing about WhatsApp while the settings have not answered", async () => {
    h.get.mockImplementation(() => new Promise(() => {}));
    await mount(<AssistantPageDescription />);
    expect(text()).not.toContain("WhatsApp");
  });
  it("a WhatsApp chat's hand-back words promise no assistant reply", () => {
    expect(handBackToast(false)).toBe("Handed back.");
    expect(RESUME_DRAFT_BODY_NO_ASSISTANT).not.toContain("assistant");
    // the button reads the same everywhere (and is always confirmed)
    expect(handoverAction("escalated")?.label).toBe("Hand back to assistant");
    expect(handBackToast(true)).toBe("Handed back — the assistant will reply again.");
  });

  it("Mark done says what the next customer message really does", () => {
    const back = "Marked done. If the customer writes back, it will return to your Open list.";
    expect(doneToast(true, true, "quiet")).toBe(back);
    expect(doneToast(true, false, "quiet")).toBe(back);
    for (const resumed of [true, false]) expect(doneToast(true, resumed, "quiet_kept_out")).toContain("a change of address, a cancellation, a refund or an order question");
    expect(doneToast(true, true, "unknown")).toBe("Marked done.");
    expect(doneToast(true, true, "replies")).toContain("The assistant will answer again");
    expect(doneToast(false, false, "quiet_kept_out")).toBe("Reopened.");
  });

  function Probe({ channel }: { channel: Channel }) {
    return <>{useChatAssistant(channel)}</>;
  }
  it.each([
    ["the settings have not answered", () => new Promise(() => {}), "unknown"],
    ["the read failed", () => Promise.reject(new Error("down")), "unknown"],
    ["the api is older", async () => ({ settings: {} }), "replies"],
    ["the mode is off", async () => answer(), "replies"],
    ["the mode is on", async () => ({ ...answer(), whatsappOrderOnly: { on: true, keepOtherChatsOut: false } }), "quiet"],
    ["other chats are kept out", async () => ({ ...answer(), whatsappOrderOnly: { on: true, keepOtherChatsOut: true } }), "quiet_kept_out"],
  ])("on a WhatsApp chat, when %s", async (_n, read, said) => {
    h.get.mockImplementation(read);
    await mount(<Probe channel="whatsapp" />);
    expect(text()).toBe(said);
  });
  it.each(["storefront", "messenger", "instagram", "x"] as const)("a %s chat keeps its usual words while nothing is known", async (channel) => {
    h.get.mockImplementation(() => new Promise(() => {}));
    await mount(<Probe channel={channel} />);
    expect(text()).toBe("replies");
  });
  it("the pane and the composer both ask for the open chat", () => {
    const src = (f: string) => readFileSync(join(process.cwd(), "src/components/inbox", f), "utf8");
    expect(src("conversations-pane.tsx")).toContain("useChatAssistant(openChannel)");
    // the pane reads it once and hands the answer to the reply area, whose line says "The assistant is replying." only when it is "replies"
    expect(src("conversations-pane.tsx")).toContain("assistantReplies={assistantReplies}");
    expect(src("reply-area.tsx")).toContain("takeOverOffered({ status: thread.status, channel, role, numberState, assistantReplies })");
  });
});
