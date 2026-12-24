// @vitest-environment jsdom
/**
 * Commerce › Abandoned carts, every checkout (owner 2026-12-24): who sees what, the failed read, the older api (404 keeps the old card), and that contacts are dropped with the business.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { ROUTE_NOT_FOUND_MESSAGE, isAbsentRead } from "@/lib/carts-ac";
import { chipCounts, statusWords, type AllCartRow } from "@/lib/carts-all";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ business: "b1", paths: [] as string[], answer: null as null | ((path: string) => unknown) }));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<object>()),
  api: {
    get: vi.fn(async (path: string) => {
      h.paths.push(path);
      return h.answer!(path);
    }),
    patch: vi.fn(),
    post: vi.fn(),
  },
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, user: { _id: "u" }, org: { _id: "o" }, business: { _id: h.business } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: undefined, path: (p: string) => p }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-IN", o).format(n), formatDateTime: (d: string) => d }) }));

const { AllCartsCard } = await import("./carts-all");
const { useAllCarts } = await import("@/hooks/use-carts-all");

const w = { window: "30d" as const, days: 30, from: "2026-11-25", to: "2026-12-24" };
const row = (over: Partial<AllCartRow> = {}): AllCartRow => ({
  id: "1", shopper: { name: "Anjali Menon", phone: "+91 55501 04821", email: "anjali@example.com" }, items: [{ title: "Hamper", quantity: 2 }], moreItems: false, totalMinor: 590000, currency: "INR",
  leftAt: "2026-12-24T13:42:00.000Z", group: "none", status: "no_consent", lastReminder: null, nextReminder: null, firstDelayMinutes: 60, reasonExpired: false, ...over,
});
const page = (rows: AllCartRow[], over: Record<string, unknown> = {}) => ({ channel: "shopify", support: "listed", contact: "full", zone: "Asia/Kolkata", rows, nextCursor: null, counts: null, ...over });

function Card() {
  const q = useAllCarts(w);
  return <AllCartsCard q={q} window={w} />;
}

let host: HTMLDivElement;
let root: Root;
let client: QueryClient;
const tick = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const show = async () => {
  await act(async () => root.render(<QueryClientProvider client={client}><Card /></QueryClientProvider>));
  await tick();
};
const click = async (text: string) => {
  const b = [...host.querySelectorAll("button")].find((x) => x.textContent?.startsWith(text));
  expect(b, text).toBeTruthy();
  await act(async () => b!.click());
  await tick();
};

beforeEach(() => {
  h.business = "b1";
  h.paths.length = 0;
  h.answer = () => page([row()]);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the list", () => {
  it("owner: name, phone and email with a Copy for each, the money in the store's currency and the reason", async () => {
    await show();
    const text = host.textContent!;
    for (const s of ["Anjali Menon", "+91 55501 04821", "anjali@example.com", "Hamper ×2", "5,900", "No WhatsApp consent", "No reminder sent", "only owners and admins see them"]) expect(text).toContain(s);
    expect(host.querySelectorAll('button[aria-label^="Copy"]')).toHaveLength(2);
    expect(h.paths[0]).toBe("/v1/commerce/carts/list?from=2026-11-25&to=2026-12-24");
  });

  it("team member: the last 4 digits only, no Copy, and says who sees the rest", async () => {
    h.answer = () => page([row({ shopper: { phoneLast4: "4821", hasPhone: true, given: true } })], { contact: "masked" });
    await show();
    expect(host.textContent).toContain("•••4821");
    expect(host.textContent).toContain("Only owners and admins see names and contact details.");
    expect(host.querySelector('button[aria-label^="Copy"]')).toBeNull();
  });

  it("Copy writes that one value, and says when the browser refuses", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("no"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await show();
    const [phone, email] = [...host.querySelectorAll<HTMLButtonElement>('button[aria-label^="Copy"]')];
    await act(async () => phone!.click());
    await act(async () => email!.click());
    expect(writeText.mock.calls).toEqual([["+91 55501 04821"], ["anjali@example.com"]]);
    expect([phone!.textContent, email!.textContent]).toEqual(["Copied", "Select to copy"]);
    vi.unstubAllGlobals();
  });

  it("a failed read is said with a retry, never an empty list", async () => {
    h.answer = () => {
      throw new ApiError("STORE_UNREADABLE", "x", 502);
    };
    await show();
    expect(host.textContent).toContain("Couldn't load your carts from Shopify.");
    expect(host.textContent).not.toContain("No checkout was left");
    h.answer = () => page([row()]);
    await click("Try again");
    expect(host.textContent).toContain("Anjali Menon");
  });

  it("an empty period, and a filter with nothing loaded yet, read differently", async () => {
    h.answer = () => page([]);
    await show();
    expect(host.textContent).toContain("No checkout was left in this period.");
    act(() => root.unmount());
    root = createRoot(host);
    client.clear();
    h.answer = () => page([row()], { nextCursor: "n" });
    await show();
    await click("Reminded");
    expect(host.textContent).toContain("None among the 1 newest checkouts.");
    expect(host.textContent).toContain("Show more");
  });

  it("Show more asks with the cursor and adds the rows", async () => {
    h.answer = (p) => (p.includes("cursor=") ? page([row({ id: "2", shopper: { name: "Second Person", phone: null, email: null } })]) : page([row()], { nextCursor: "a=b" }));
    await show();
    await click("Show more");
    expect(h.paths[1]).toContain("&cursor=a%3Db");
    expect(host.textContent).toContain("Second Person");
    expect(host.textContent).toContain("Anjali Menon");
  });

  it("WooCommerce and Amazon say what they can't do, with no button to update anything", async () => {
    await show();
    await click("WooCommerce");
    expect(host.textContent).toContain("WooCommerce carts aren't recorded yet");
    expect(host.textContent).not.toContain("update");
    await click("Amazon");
    expect(host.textContent).toContain("Amazon doesn't share abandoned carts");
  });

  it("drops the contacts when the business changes: no old row is cached or shown", async () => {
    await show();
    h.business = "b2";
    h.answer = () => new Promise(() => {});
    await show();
    expect(host.textContent).not.toContain("Anjali");
    expect(JSON.stringify(client.getQueryCache().getAll().map((q) => q.state.data ?? null))).not.toContain("Anjali");
    expect(JSON.stringify([window.localStorage, window.sessionStorage])).not.toContain("Anjali");
  });
});

describe("chip counts are never ones the list contradicts", () => {
  const rows = [row(), row({ id: "2", group: "reminded" })];
  it("counts the rows once everything is loaded", () => expect(chipCounts(rows, true, { all: 99, none: 9, reminded: 9, ordered: 9 })).toEqual({ all: 2, none: 1, reminded: 1, ordered: 0 }));
  it("uses the api's while more remain, and none at all if a loaded group already exceeds them", () => {
    expect(chipCounts(rows, false, { all: 40, none: 30, reminded: 10, ordered: 0 })?.all).toBe(40);
    expect(chipCounts(rows, false, { all: 40, none: 40, reminded: 0, ordered: 0 })).toBeNull();
    expect(chipCounts(rows, false, null)).toBeNull();
  });
});

describe("what happened", () => {
  const words = (over: Partial<AllCartRow>) => statusWords(row(over), new Date("2026-12-24T14:00:00Z"), "Asia/Kolkata", (d) => d);
  it("names the next reminder and what went before it", () => {
    expect(words({ status: "reminder_due", nextReminder: { step: 2, at: "2026-12-25T05:00:00.000Z" }, lastReminder: { step: 1, delayMinutes: 60, status: "read" } })).toEqual({ tone: "med", label: "24-hour reminder tomorrow", detail: "1-hour reminder read" });
  });
  it("never guesses a reason that is gone", () => {
    expect(words({ status: "no_reminder", reasonExpired: true })).toMatchObject({ label: "No reminder sent", detail: "Reasons are kept for 5 days" });
    expect(words({ status: "something_new" })).toMatchObject({ label: "No reminder sent" });
  });
});

it("an api without the route answers the 404 the page treats as absent", () => {
  expect(isAbsentRead(new ApiError("NOT_FOUND", ROUTE_NOT_FOUND_MESSAGE, 404))).toBe(true);
});
