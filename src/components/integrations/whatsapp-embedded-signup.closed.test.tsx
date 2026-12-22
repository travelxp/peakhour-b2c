// @vitest-environment jsdom
/**
 * The ES window closing by itself after FINISH but before the code callback (Meta closes it on success): the ids FINISH stored must still be there when the code arrives, and the card
 * must not go idle or say "not connected". A window closed with nothing seen still unwinds to the choice with the closed message.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_META_APP_ID = "1";
  process.env.NEXT_PUBLIC_META_ES_CONFIG_ID = "2";
  return { get: vi.fn(), post: vi.fn(), cb: null as ((r: unknown) => void) | null };
});
vi.mock("@/lib/api", () => ({
  api: { get: h.get, post: h.post },
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/hooks/use-facebook-sdk", () => ({ useFacebookSdk: () => "ready" }));
vi.mock("@/providers/auth-provider", () => ({
  useOptionalAuth: () => ({ business: { _id: "b1", name: "Table Story" }, org: { _id: "o1", name: "Table Story" }, switchBusiness: vi.fn(), switchOrg: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { WhatsAppEmbeddedSignup } = await import("./whatsapp-embedded-signup");

let root: Root;
let host: HTMLDivElement;
const popup = { closed: false };
const realOpen = window.open;
const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};
const finish = () =>
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { origin: "https://www.facebook.com", data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "FINISH", data: { waba_id: "W1" } }) }));
  });

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  popup.closed = false;
  h.get.mockReset().mockResolvedValue({ connected: false });
  h.post.mockReset().mockResolvedValue({ account: { name: "Table Story", phoneNumbers: [{ displayPhoneNumber: "+91 99999 99999" }] }, phoneRegistered: true });
  h.cb = null;
  window.open = vi.fn(() => popup as unknown as Window);
  (window as unknown as { FB: unknown }).FB = {
    login: (cb: (r: unknown) => void) => {
      window.open("about:blank");
      h.cb = cb;
    },
  };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<WhatsAppEmbeddedSignup />));
  await flush();
  await flush();
  await act(async () => [...host.querySelectorAll("button")].find((b) => /Connect WhatsApp/.test(b.textContent ?? ""))!.click());
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.open = realOpen;
  vi.useRealTimers();
});

describe("the ES window closes", () => {
  it("after FINISH and before the code callback: nothing is wiped, no error, and the code then completes the connect with the stored WABA id", async () => {
    finish();
    popup.closed = true;
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(host.textContent).not.toContain("closed");
    expect(host.textContent).toContain("Opening WhatsApp…"); // still waiting for the code, not back to idle
    await act(async () => h.cb!({ authResponse: { code: "CODE" } }));
    await flush();
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(h.post.mock.calls[0]![1]).toMatchObject({ code: "CODE", wabaId: "W1" });
  });
  it("with nothing seen, it unwinds to the choice and says the window was closed", async () => {
    popup.closed = true;
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(host.textContent).toContain("Which number should customers message?");
    expect(host.textContent).toMatch(/closed|didn’t finish|not connected/i);
    expect(h.post).not.toHaveBeenCalled();
  });
});
