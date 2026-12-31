// @vitest-environment jsdom
/** Owner 2026-12-28: "Add it to your theme" showed where the assistant's theme block already carries the cart button. The row is there only while a theme step is, or may be, left. */
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { WaOverview } from "@/lib/wa-marketing";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }] }), useOptionalAuth: () => undefined }));
vi.mock("@/hooks/use-wa-marketing", () => ({ useWaOverview: () => ({}), useSaveWaSettings: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }) }));
vi.mock("@/hooks/use-inbox-desk", () => ({ useSetAiPause: () => ({}), useSetWhatsappOrderOnly: () => ({}) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { name: "Table Story", currency: "INR" }, path: (p: string) => p }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: String, formatDateTime: String, formatDate: String, formatRelativeTime: () => "now" }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { ButtonView } = await import("./carts-button");
const { NOT_ON_STORE_LINE, THEME_UNKNOWN_LINE, THEME_UNKNOWN_SAVE_LINE, THEME_ADD_SAVE_LINE } = await import("@/lib/carts-ac");

const draw = async (over: Record<string, unknown>, recovery: Record<string, unknown> = {}) => {
  const data = { supported: true, stopped: false, settings: {}, recovery: { shopHandle: "table-story", ...recovery, cartButton: { enabled: true, whatsappReady: true, hiddenReason: null, embedSeen: false, viaAssistant: true, onStore: true, counts: null, ...over } }, currency: "INR" } as unknown as WaOverview;
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<ButtonView data={data} onRetry={() => {}} />));
  const row = host.querySelector("[data-theme-step]");
  const out = { step: row?.getAttribute("data-theme-step") ?? "none", text: row?.textContent ?? "", href: row?.querySelector("a")?.getAttribute("href"), page: host.textContent ?? "" };
  await act(async () => root.unmount());
  return out;
};
const EDITOR = "https://admin.shopify.com/store/table-story/themes/current/editor?context=apps";

describe("the theme row", () => {
  it.each([
    ["a shopper's page has asked for the button", { embedSeen: true, viaAssistant: null, onStore: null }],
    ["on, the assistant carries it and Shopify holds it", {}],
    ["off, the assistant carries it: switching on needs no theme step", { enabled: false, onStore: null }],
    ["setting unread, the assistant carries it", { enabled: null, onStore: null }],
  ])("is gone when %s", async (_n, over) => {
    const r = await draw(over);
    expect(r.step).toBe("none");
    expect(r.page).not.toContain("Add it to your theme");
  });
  it.each([
    ["on", {}],
    ["off", { enabled: false }],
  ])("asks for the step, one click, where the assistant is not in the theme (%s)", async (_n, over) => {
    const r = await draw({ ...over, viaAssistant: false, onStore: null });
    expect(r.step).toBe("add");
    expect(r.href).toBe(EDITOR);
    expect(r.text).not.toContain(NOT_ON_STORE_LINE);
    expect(r.text).not.toContain(THEME_UNKNOWN_LINE);
  });
  it.each([
    ["Shopify does not hold it", { onStore: false }],
    ["Shopify did not answer", { onStore: null }],
    ["the api sends no onStore", { onStore: undefined }],
  ])("is not done when on and %s", async (_n, over) => {
    const r = await draw(over);
    expect(r.step).toBe("unconfirmed");
    expect(r.text).toContain(NOT_ON_STORE_LINE);
    expect(r.href).toBe(EDITOR);
  });
  it.each([
    ["the theme could not be read", { viaAssistant: null, onStore: null }],
    ["an older api", { viaAssistant: undefined, onStore: undefined }],
    ["nothing is known", { viaAssistant: null, onStore: null, embedSeen: null, enabled: false }],
  ])("says it could not check when %s", async (_n, over) => {
    const r = await draw(over);
    expect(r.step).toBe("unknown");
    expect(r.text).toContain(THEME_UNKNOWN_LINE);
    expect(r.href).toBe(EDITOR);
  });
});

const ACTIVATE = "https://table-story.myshopify.com/admin/themes/current/editor?context=apps&activateAppId=cid123/cart-whatsapp";
const PATH = "App embeds";

describe("the theme link with the button switched on", () => {
  it.each([
    ["add", { viaAssistant: false, onStore: null }, THEME_ADD_SAVE_LINE],
    ["unknown", { viaAssistant: null, onStore: null }, THEME_UNKNOWN_SAVE_LINE],
    ["unconfirmed", { onStore: false }, NOT_ON_STORE_LINE],
  ])("%s: the link activates it and no menu path is asked for", async (step, over, line) => {
    const r = await draw(over, { cartEmbedUrl: ACTIVATE });
    expect(r.step).toBe(step);
    expect(r.href).toBe(ACTIVATE);
    expect(r.text).toContain(line);
    expect(r.text).not.toContain(PATH);
  });
  it.each([
    ["an older api", undefined],
    ["no app id", null],
    ["a link that activates nothing", "https://table-story.myshopify.com/admin/themes/current/editor?context=apps"],
    ["not a Shopify link", "javascript:alert(1)//?context=apps&activateAppId=x"],
  ])("%s keeps today's link and words", async (_n, cartEmbedUrl) => {
    const r = await draw({ viaAssistant: false, onStore: null }, { cartEmbedUrl });
    expect(r.href).toBe(EDITOR);
    expect(r.text).toContain(PATH);
    expect(r.text).not.toContain(THEME_ADD_SAVE_LINE);
  });
});
