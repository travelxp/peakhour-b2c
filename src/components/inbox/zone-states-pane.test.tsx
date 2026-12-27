// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createComposerStore } from "@/lib/wa-inbox-reply";
import { forgetTeamTimeZone, holdTeamZoneFor, setTeamTimeZone } from "@/lib/team-time-zone";

/**
 * The conversations pane and the business time zone, in the REAL pane (owner 2026-12-23: never a time in UTC or the browser's zone):
 *  - zone UNSET: the pick-a-zone prompt above the messages, and no clock on the messages;
 *  - zone read FAILED: an alert with Try again (which calls the zone's retry), and no clock;
 *  - zone LOADING: no prompt, no alert and no clock (the skeleton belongs to the chat, not to the zone);
 *  - zone KNOWN: the clock is drawn in THAT zone (the control, so "no clock" above cannot be a blank page).
 */
const h = vi.hoisted(() => ({ get: vi.fn(), zone: { kind: "loading" } as unknown }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/inbox" }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: vi.fn(async () => ({})), patch: vi.fn(async () => ({})), put: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { _id: "u1" }, org: { _id: "o1" }, orgs: [], business: { _id: "b1", name: "Shop" } }) }));
vi.mock("@/hooks/use-inbox-desk", async (orig) => ({ ...(await orig<typeof import("@/hooks/use-inbox-desk")>()), useTeamTimeZone: () => h.zone }));

const { ConversationsPane } = await import("./conversations-pane");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WORDS = "Is my order on its way?";
// 14:30 UTC is 9:30 am in New York (winter): the clock a New York team reads
const at = "2026-12-15T14:30:00.000Z";
const thread = { threadId: "whatsapp:111:919800000000", channel: "whatsapp", contactName: "Asha", status: "active", messages: [{ role: "user", content: WORDS, timestamp: at }] };
let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  forgetTeamTimeZone();
  holdTeamZoneFor("b1");
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

async function open(zone: unknown) {
  h.zone = zone;
  h.get.mockImplementation((path: string) => (String(path).endsWith(encodeURIComponent(thread.threadId)) ? Promise.resolve({ conversation: thread, thread, ...thread }) : new Promise(() => {})));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<QueryClientProvider client={client}><ConversationsPane role="owner" selected={thread.threadId} onSelect={() => {}} composerStore={createComposerStore()} /></QueryClientProvider>));
  for (let i = 0; i < 400 && !host.textContent?.includes(WORDS); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
}

describe("the conversations pane and the business time zone", () => {
  it.each([["unset"], ["none"]])("zone %s: the pick-a-zone prompt, no clock on the messages", async (kind) => {
    await open({ kind });
    expect(host.textContent).toContain(WORDS);
    expect(host.querySelector('[data-slot="zone-unset"]')?.textContent).toContain("Pick your business time zone");
    expect(host.querySelector('[data-slot="zone-error"]')).toBeNull();
    expect(host.textContent).not.toContain("9:30");
    expect(host.textContent).not.toContain("2:30");
  });
  it("zone read failed: an alert with Try again, Try again calls the zone's retry, no clock", async () => {
    const retry = vi.fn();
    await open({ kind: "error", retry });
    const alert = host.querySelector('[data-slot="zone-error"]');
    expect(alert?.textContent).toContain("could not read your business time zone");
    expect(host.querySelector('[data-slot="zone-unset"]')).toBeNull();
    act(() => [...alert!.querySelectorAll("button")].find((b) => b.textContent?.includes("Try again"))!.click());
    expect(retry).toHaveBeenCalledTimes(1);
    expect(host.textContent).not.toContain("9:30");
    expect(host.textContent).not.toContain("2:30");
  });
  it("zone loading: no prompt, no alert and no clock", async () => {
    await open({ kind: "loading" });
    expect(host.querySelector('[data-slot="zone-unset"]')).toBeNull();
    expect(host.querySelector('[data-slot="zone-error"]')).toBeNull();
    expect(host.textContent).not.toContain("9:30");
    expect(host.textContent).not.toContain("2:30");
  });
  it("zone known: no prompt, no alert, and the clock is drawn in that zone (the control)", async () => {
    setTeamTimeZone("America/New_York");
    await open({ kind: "zone", zone: "America/New_York" });
    expect(host.querySelector('[data-slot="zone-unset"]')).toBeNull();
    expect(host.querySelector('[data-slot="zone-error"]')).toBeNull();
    expect(host.textContent).toMatch(/9:30\s?am/i);
    expect(host.textContent).not.toContain("2:30");
  });
});
