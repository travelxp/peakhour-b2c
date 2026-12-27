import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AssistantWhere, AssistantStatusWire } from "@/lib/assistant-where";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/use-commerce-console", () => ({ useAssistantWhere: () => ({}), useSetStoreChat: () => ({}) }));
vi.mock("@/hooks/use-autonomy-page", () => ({ useOrgRole: () => "admin" }));
vi.mock("@/components/inbox/ai-pause", () => ({ AiPauseControl: () => null }));
vi.mock("@/components/inbox/whatsapp-replies", () => ({ WhatsappRepliesControl: () => null }));

const { AssistantWhereView } = await import("./assistant-where");

const status = (over: Partial<AssistantStatusWire> = {}): AssistantStatusWire => ({
  status: "on_store",
  embed: "on",
  live: true,
  liveAt: "2026-12-01T10:00:00Z",
  tested: true,
  paused: null,
  whatsappConnected: true,
  whatsappOrderOnly: false,
  blocked: { store: null, whatsapp: null },
  blockUnread: { store: false, whatsapp: false },
  ...over,
});
const where = (s: AssistantStatusWire | null, over: Partial<AssistantWhere> = {}): AssistantWhere => ({ platform: "shopify", storeChat: true, assistantStatus: s, assistantActivateUrl: "https://shop/activate", ...over });
const html = (w: AssistantWhere, o: { canToggle?: boolean; busy?: boolean } = {}) =>
  renderToStaticMarkup(<AssistantWhereView where={w} canToggle={o.canToggle ?? true} busy={o.busy ?? false} onSetStoreChat={() => {}} />);

describe("AssistantWhereView", () => {
  it("shows the store chat's install status and both switches, and WhatsApp beside it", () => {
    const h = html(where(status()));
    expect(h).toContain("Where it&#x27;s on");
    expect(h).toContain("Chat on your online store");
    expect(h).toContain("On store");
    expect(h).toContain("Added to your online store");
    expect(h).toContain("Only signed-in customers");
    expect(h).toContain("WhatsApp");
    expect(h).toContain("Replying");
    expect(h).toContain("Open conversations");
  });

  it("with the chat off in the theme: the add switch waits, says why, and the theme link is offered", () => {
    const h = html(where(status({ status: "off", embed: "off", live: false, tested: false })));
    expect(h).toContain("Switch the chat on in your theme first.");
    expect(h).toContain("https://shop/activate");
    expect(h).toMatch(/aria-label="Added to your online store"[^>]*disabled|disabled[^>]*aria-label="Added to your online store"/);
  });

  it("a member reads the state and cannot press", () => {
    const h = html(where(status()), { canToggle: false });
    expect(h).toContain("Only an owner or admin changes these.");
  });

  it("the signed-in switch is not drawn from a value the api did not send", () => {
    const unread = html(where(status()));
    expect(unread).toContain("Not checked");
    const known = html(where(status(), { assistantMembersOnly: false }));
    expect(known).not.toContain("Not checked");
  });

  it("an unread status is Not checked, never a verdict", () => {
    const h = html(where(null));
    expect(h).toContain("Not checked");
    expect(h).not.toContain("Replying");
    expect(h).not.toContain("On store");
  });

  it("a store with no theme to read shows no store chat rows but still WhatsApp", () => {
    const h = html(where(status({ whatsappConnected: false }), { storeChat: false, platform: "woocommerce" }));
    expect(h).not.toContain("Chat on your online store");
    expect(h).toContain("Not connected");
    expect(h).toContain("/dashboard/settings/whatsapp");
  });

  it("Instagram messages are drawn only when Instagram is connected, and say the team answers them, with no switch that does nothing", () => {
    const h = html(where(status(), { instagramConnected: true }));
    expect(h).toContain("Instagram messages");
    expect(h).toContain("Your team answers these");
    expect(h).not.toContain('aria-label="Instagram messages"');
    // a store with no theme still names it when Instagram is connected
    expect(html(where(status(), { storeChat: false, platform: "woocommerce", instagramConnected: true }))).toContain("Instagram messages");
  });

  it.each([[false], [null], [undefined]])("draws no Instagram row when it is %s (not connected, not read, or an older api)", (v) => {
    const h = html(where(status(), { instagramConnected: v as boolean | null | undefined }));
    expect(h).not.toContain("Instagram messages");
    expect(h).not.toContain("where-instagram");
  });

  it("names the WhatsApp number and its last health check when the api sent them", () => {
    const h = html(where(status(), { whatsappNumber: { maskedNumber: "\u2022\u2022\u2022\u20223210", checkedAt: "2026-12-21T10:50:00Z" } }));
    expect(h).toContain("Answers from \u2022\u2022\u2022\u20223210");
    expect(h).toContain("health checked");
    expect(html(where(status(), { whatsappNumber: null }))).not.toContain("where-whatsapp-number");
  });
});
