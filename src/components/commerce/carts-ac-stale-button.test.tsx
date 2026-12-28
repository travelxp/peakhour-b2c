// @vitest-environment jsdom
/** Review 2026-12-25: the 5 s test-status poll sits on the shared overview, so a failed refresh must not replace the cart button page with an error when there is an answer to show. */
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const q = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }] }), useOptionalAuth: () => undefined }));
// the card's blocked state (carts-button-block.test.tsx drives it for real)
vi.mock("@/hooks/use-inbox-desk", () => ({ useSetAiPause: () => ({}), useSetWhatsappOrderOnly: () => ({}) }));
vi.mock("@/hooks/use-wa-channel", () => ({ useWaConnection: () => ({ isPending: false, isError: false, data: { connected: false } }) }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useWaOverview: () => q.value,
  useSaveWaSettings: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
}));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { name: "Table Story", currency: "INR" } }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: String, formatDateTime: String, formatDate: String, formatRelativeTime: () => "now" }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
const { ButtonBody } = await import("./carts-button");

const data = { supported: true, stopped: false, settings: { cartRecovery: { enabled: true, delayMinutes: 60, secondReminder: true }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } }, recovery: { ready: "ready", counts: { watching: 0, reminded: 0, recovered: 0 }, recoveredRevenue: [], windowDays: 28, cartButton: { enabled: true, whatsappReady: true, embedSeen: null, counts: null } }, ratesAsOf: "2026-12-23", currency: "INR" };
const draw = async (state: Record<string, unknown>) => {
  q.value = { isPending: false, isError: false, refetch: vi.fn(), ...state };
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => { root.render(<ButtonBody />); });
  const html = host.innerHTML;
  await act(async () => { root.unmount(); });
  return html;
};

describe("ButtonBody when a refresh fails", () => {
  it("with an answer on screen: the page stays and a stale banner says it could not refresh", async () => {
    const html = await draw({ data, isError: true });
    expect(html).toContain("data-stale-banner");
    expect(html).toContain("Show the button in my store");
  });
  it("with no answer at all: the error, no page", async () => {
    const html = await draw({ data: undefined, isError: true });
    expect(html).not.toContain("Show the button in my store");
    expect(html).not.toContain("data-stale-banner");
  });
  it("a good read has no banner", async () => {
    expect(await draw({ data })).not.toContain("data-stale-banner");
  });
});
