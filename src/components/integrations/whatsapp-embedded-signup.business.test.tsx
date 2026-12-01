// @vitest-environment jsdom
/**
 * CX-1: the WhatsApp signup card reloads its status for the NEW business after a switch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ get: vi.fn(), business: { _id: "b1", name: "A" } as { _id: string; name: string } | null }));
vi.mock("@/lib/api", () => ({
  api: { get: h.get, post: vi.fn() },
  ApiError: class extends Error {},
}));
vi.mock("@/hooks/use-facebook-sdk", () => ({ useFacebookSdk: () => "loading" }));
vi.mock("@/providers/auth-provider", () => ({
  useOptionalAuth: () => ({ business: h.business, org: { _id: "o1", name: "Org" } }),
}));

const { WhatsAppEmbeddedSignup } = await import("./whatsapp-embedded-signup");

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.get.mockReset();
  h.get.mockResolvedValue({ connected: false });
  h.business = { _id: "b1", name: "A" };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("WhatsAppEmbeddedSignup is keyed on the business", () => {
  it("re-reads the connection status when the business changes", async () => {
    await act(async () => root.render(<WhatsAppEmbeddedSignup />));
    const statusCalls = () => h.get.mock.calls.filter((c) => String(c[0]).includes("/v1/meta/whatsapp/connection")).length;
    const before = statusCalls();
    expect(before).toBeGreaterThan(0);
    h.business = { _id: "b2", name: "B" };
    await act(async () => root.render(<WhatsAppEmbeddedSignup />));
    expect(statusCalls()).toBeGreaterThan(before);
  });
});
