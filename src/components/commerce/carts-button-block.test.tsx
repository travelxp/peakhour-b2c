// @vitest-environment jsdom
/**
 * Owner 2026-12-28 (Table Story could not add the cart button and was not told why): every blocked state says why and offers ONE button that fixes it.
 * Real react-query and real hooks; only the api, the signed-in member and the store are replaced. Paths are the mounted api's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CartButtonStatus } from "@/lib/carts-ac";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  role: "owner",
  calls: [] as string[],
  button: {} as Record<string, unknown>,
  after: {} as Record<string, unknown>,
  fixFails: null as null | number,
  addFails: false,
  readFails: false,
  published: true,
  theme: { url: "https://admin.shopify.com/store/s/themes/current/editor?context=apps", switchedOn: false },
  conn: { connected: false } as Record<string, unknown>,
}));

const OVERVIEW = "/v1/commerce/wa-marketing/overview?merchantId=m";
const SETTINGS = "/v1/commerce/wa-marketing/settings?merchantId=m";
const ORDER_ONLY = "/v1/inbox-desk/whatsapp-order-only";
const AI_PAUSE = "/v1/inbox-desk/ai-pause";

vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public code: string, message: string, public status: number) {
      super(message);
    }
  }
  const fix = (path: string, body: unknown) => {
    h.calls.push(`POST ${path} ${JSON.stringify(body)}`);
    if (h.fixFails) throw new ApiError("X", "That was refused.", h.fixFails);
    h.button = { ...h.button, ...h.after };
    return { paused: false, changed: true, whatsappOrderOnly: { on: false } };
  };
  return {
    ApiError,
    api: {
      post: vi.fn(async (path: string, body: unknown) => fix(path, body)),
      patch: vi.fn(async (path: string, body: { cartButton: { enabled: boolean } }) => {
        h.calls.push(`PATCH ${path} ${JSON.stringify(body)}`);
        if (h.addFails) throw new ApiError("X", "No.", 403);
        h.button = { ...h.button, enabled: body.cartButton.enabled };
        return { settings: {}, cartButtonPublished: h.published };
      }),
      get: vi.fn(async (path: string) => {
        if (path === "/v1/meta/whatsapp/connection") return h.conn;
        h.calls.push(`GET ${path}`);
        if (h.readFails) throw new Error("network down");
        return { recovery: { cartButton: h.button } };
      }),
    },
  };
});
vi.mock("@/providers/auth-provider", () => {
  const auth = () => ({ isAuthenticated: true, org: { _id: "o" }, orgs: [{ _id: "o", role: h.role }], business: { _id: "b" } });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { merchantId: "m", name: "Table Story" }, merchantId: "m", path: (p: string) => `${p}?merchantId=m` }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { CartButtonBlocked, ALSO_REPLIES_LINE, ON_STORE_LINE, THEME_STEP_LINE, UNCONFIRMED_LINE, THEME_SAVE_STEP_LINE } = await import("./carts-button-block");
const { OPEN_FEEDBACK_EVENT } = await import("@/lib/dashboard-events");

const base = { enabled: false, whatsappReady: false, notReadyReason: null, hiddenReason: null, embedSeen: null, viaAssistant: true, counts: null };
const QUIET = { ...base, hiddenReason: "quiet_number" };
const PAUSED = { ...base, hiddenReason: "assistant_paused" };
const OPEN = { whatsappReady: true, hiddenReason: null, notReadyReason: null, onStore: true };

let host: HTMLDivElement;
let root: Root;
const tick = async () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
/** The screen's button prop follows the server after a refresh, as the page's overview read does. */
async function show(button: Record<string, unknown>) {
  h.button = button;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const draw = () => root.render(
    <QueryClientProvider client={client}>
      <CartButtonBlocked button={h.button as unknown as CartButtonStatus} theme={h.theme} onRefresh={() => void draw()} />
    </QueryClientProvider>,
  );
  await act(async () => { draw(); });
  await tick();
}
const text = () => host.textContent ?? "";
const buttons = () => [...host.querySelectorAll("button, a")].map((e) => e.textContent);
const press = async (label: string) => {
  const el = [...host.querySelectorAll("button")].find((b) => b.textContent === label)!;
  expect(el.disabled).toBe(false);
  await act(async () => { el.click(); });
  await tick();
};
const writes = () => h.calls.filter((c) => !c.startsWith("GET"));

beforeEach(() => {
  Object.assign(h, { role: "owner", calls: [], button: {}, after: OPEN, fixFails: null, addFails: false, readFails: false, published: true, conn: { connected: false }, theme: { url: "https://admin.shopify.com/store/s/themes/current/editor?context=apps", switchedOn: false } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe.each([
  { name: "quiet number", state: QUIET, sentence: "WhatsApp is set to Order messages only, so shoppers would not get their cart back.", add: "Turn on replies and add to my store", only: "Turn on WhatsApp replies", path: `POST ${ORDER_ONLY} {"on":false}`, who: "Only an owner or admin can turn on WhatsApp replies." },
  { name: "assistant paused", state: PAUSED, sentence: "Your assistant is paused, so the button is hidden.", add: "Resume assistant and add to my store", only: "Resume assistant", path: `POST ${AI_PAUSE} {"paused":false}`, who: "Only an owner or admin can resume your assistant." },
])("$name", ({ state, sentence, add, only, path, who }) => {
  it("not added: the sentence and one button that fixes, reads again, then adds", async () => {
    await show(state);
    expect(text()).toContain(sentence);
    expect(buttons()).toEqual([add]);
    await press(add);
    expect(h.calls).toEqual([path, `GET ${OVERVIEW}`, `PATCH ${SETTINGS} {"cartButton":{"enabled":true}}`]);
    expect(text()).toContain(ON_STORE_LINE);
  });
  it("already added: only the fix, the cart button setting is not written", async () => {
    await show({ ...state, enabled: true });
    expect(buttons()).toEqual([only]);
    await press(only);
    expect(writes()).toEqual([path]);
  });
  it("setting unread: only the fix, and nothing is added even if the fresh read says off", async () => {
    h.after = { ...OPEN, enabled: false };
    await show({ ...state, enabled: null });
    expect(buttons()).toEqual([only]);
    await press(only);
    expect(writes()).toEqual([path]);
  });
  it("someone who may not change it is told who can, with no button", async () => {
    h.role = "editor";
    await show(state);
    expect(text()).toContain(who);
    expect(host.querySelector("button")).toBeNull();
  });
  it("a refused fix says so and changes nothing else", async () => {
    h.fixFails = 403;
    await show(state);
    await press(add);
    expect(writes()).toEqual([path]);
    expect(text()).toContain("That was refused. Nothing was changed.");
  });
  it("a fix that may have landed is never said to have changed nothing", async () => {
    h.fixFails = 500;
    await show(state);
    await press(add);
    expect(writes()).toEqual([path]);
    expect(text()).toContain(UNCONFIRMED_LINE);
    expect(text()).not.toContain("Nothing was changed");
  });
  it.each([
    ["the fresh read fails", () => { h.readFails = true; }],
    ["the fresh read still names the reason", () => { h.after = {}; }],
    ["the fresh read could not check WhatsApp", () => { h.after = { whatsappReady: null, hiddenReason: null }; }],
  ])("no add when %s", async (_n, arrange) => {
    arrange();
    await show(state);
    await press(add);
    expect(writes()).toEqual([path]);
    expect(text()).toContain(UNCONFIRMED_LINE);
  });
});

it("the quiet-number button says what else it changes", async () => {
  await show(QUIET);
  expect(text()).toContain(ALSO_REPLIES_LINE);
});

it("another reason behind the fixed one: nothing is added, and it is offered next", async () => {
  h.after = { hiddenReason: "assistant_paused" };
  await show(QUIET);
  await press("Turn on replies and add to my store");
  expect(writes()).toHaveLength(1);
  expect(buttons()).toEqual(["Resume assistant and add to my store"]);
});

it.each([
  ["the theme is not known to carry it", { viaAssistant: false }, true],
  ["Shopify did not confirm it holds the switch", {}, false],
])("added but %s: the theme step is what is left", async (_n, over, published) => {
  h.published = published;
  await show({ ...QUIET, ...over });
  await press("Turn on replies and add to my store");
  expect(text()).toContain(THEME_STEP_LINE);
  expect(text()).not.toContain(ON_STORE_LINE);
  expect(host.querySelector("a")?.textContent).toContain("Open theme editor");
});

it("the add fails after the fix: it says which half happened", async () => {
  h.addFails = true;
  await show(QUIET);
  await press("Turn on replies and add to my store");
  expect(text()).toContain("WhatsApp replies are on. We couldn't add the button. No. Nothing was changed.");
});

describe("WhatsApp not usable", () => {
  it.each([
    ["not connected", { connected: false }, "Connect WhatsApp to use this.", "Connect WhatsApp"],
    ["access lost", { connected: true, needsReauth: true }, "Reconnect WhatsApp to use this.", "Reconnect WhatsApp"],
  ])("%s: one link to the WhatsApp page", async (_n, conn, sentence, label) => {
    h.conn = conn;
    await show(base);
    expect(text()).toContain(sentence);
    expect(buttons()).toEqual([label]);
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/dashboard/content/whatsapp");
  });
  it("someone who may not connect is told who can", async () => {
    h.role = "viewer";
    await show(base);
    expect(text()).toContain("Only an owner or admin can connect WhatsApp.");
    expect(buttons()).toEqual([]);
  });
  it("a shared number: the api's sentence and Raise a ticket", async () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_FEEDBACK_EVENT, opened);
    await show({ ...base, notReadyReason: "This WhatsApp number is shared with another business" });
    expect(text()).toContain("This WhatsApp number is shared with another business.");
    await press("Raise a ticket");
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_FEEDBACK_EVENT, opened);
  });
});

it.each([["ready", { ...base, ...OPEN }], ["WhatsApp unread", { ...base, whatsappReady: null }]])("%s: nothing is drawn", async (_n, state) => {
  await show(state);
  expect(host.innerHTML).toBe("");
});

it("a later read that cannot confirm the store has it takes back \"It's on your store\"", async () => {
  h.after = { ...OPEN, onStore: null };
  await show(QUIET);
  await press("Turn on replies and add to my store");
  expect(text()).not.toContain(ON_STORE_LINE);
});

it("where the link switches the button on, the one-press add says only Save is left", async () => {
  h.published = false;
  h.theme = { url: "https://s.myshopify.com/admin/themes/current/editor?context=apps&activateAppId=cid/cart-whatsapp", switchedOn: true };
  await show(QUIET);
  await press("Turn on replies and add to my store");
  expect(text()).toContain(THEME_SAVE_STEP_LINE);
  expect(text()).not.toContain("add it to your theme");
  expect(host.querySelector("a")?.getAttribute("href")).toBe(h.theme.url);
});
