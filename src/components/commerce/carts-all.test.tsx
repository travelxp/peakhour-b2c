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
import { cartTimeOptions, cartsErrorWords, chipCounts, statusWords, type AllCartRow } from "@/lib/carts-all";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ business: "b1", paths: [] as string[], answer: null as null | ((path: string) => unknown), zone: "Asia/Kolkata" as string | null, dateFormat: undefined as string | undefined }));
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
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, user: { _id: "u", preferences: { dateFormat: h.dateFormat } }, org: { _id: "o" }, business: { _id: h.business } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: undefined, path: (p: string) => p }) }));
vi.mock("@/providers/business-zone-provider", () => ({ useBusinessZoneState: () => ({ zone: h.zone, status: h.zone === null ? "pending" : "ready", unset: false, retry: () => {} }), PickZonePrompt: () => null }));
vi.mock("@/components/support/report-this-button", () => ({ ReportThisButton: () => null }));
// ★the REAL formatters, with the "Browser default" date format (no `dateFormat` in the preferences): a fake that echoed the ISO string hid that a time was shown with no date
vi.mock("@/hooks/use-locale", async () => {
  const real = await vi.importActual<typeof import("@/lib/locale")>("@/lib/locale");
  const base = { timezone: "Asia/Kolkata", numberLocale: "en-IN" };
  const prefs = () => ({ ...base, dateFormat: h.dateFormat }) as never;
  return {
    useLocale: () => ({
      formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-IN", o).format(n),
      formatDate: (d: string, o?: Intl.DateTimeFormatOptions) => real.formatDate(d, prefs(), o),
      formatDateTime: (d: string) => real.formatDateTime(d, prefs()),
    }),
  };
});

const { AllCartsCard } = await import("./carts-all");
const { useAllCarts } = await import("@/hooks/use-carts-all");
const { useCartsDetail } = await import("@/hooks/use-commerce-console");
const { useSaveWaSettings } = await import("@/hooks/use-wa-marketing");
const { useSavePromoSettings } = await import("@/hooks/use-promo-ai");

const w = { window: "30d" as const, days: 30, from: "2026-11-25", to: "2026-12-24" };
const row = (over: Partial<AllCartRow> = {}): AllCartRow => ({
  id: "1", shopper: { name: "Anjali Menon", phone: "+91 55501 04821", email: "anjali@example.com" }, items: [{ title: "Hamper", quantity: 2 }], moreItems: false, totalMinor: 590000, currency: "INR",
  leftAt: "2026-12-24T13:42:00.000Z", group: "none", status: "no_consent", lastReminder: null, nextReminder: null, firstDelayMinutes: 60, reasonExpired: false, ...over,
});
const page = (rows: AllCartRow[], over: Record<string, unknown> = {}) => ({ channel: "shopify", support: "listed", contact: "full", zone: "Asia/Kolkata", rows, nextCursor: null, ...over });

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
  h.zone = "Asia/Kolkata";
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

// ★the clock is pinned to 2026: a December 2026 day gains its year once 2027 starts, which is right in the app and failed these fixed-date expectations on 1 Jan 2027
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-26T10:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

describe("the list", () => {
  it("owner: name, phone and email with a Copy for each, the money in the store's currency and the reason", async () => {
    await show();
    const text = host.textContent!;
    for (const s of ["Anjali Menon", "+91 55501 04821", "anjali@example.com", "Hamper ×2", "5,900", "No WhatsApp consent", "No reminder sent", "only owners and admins see them"]) expect(text).toContain(s);
    expect(host.querySelectorAll('button[aria-label^="Copy"]')).toHaveLength(2);
    expect(h.paths[0]).toBe("/v1/commerce/carts/list?from=2026-11-25&to=2026-12-24&tz=Asia%2FKolkata");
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
    expect(host.textContent).toContain("Couldn't load your abandoned carts.");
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

describe("chip counts", () => {
  const rows = [row(), row({ id: "2", group: "reminded" })];
  it("are counted from the rows once everything is loaded, and there are none before that", () => {
    expect(chipCounts(rows, true)).toEqual({ all: 2, none: 1, reminded: 1, ordered: 0 });
    expect(chipCounts(rows, false)).toBeNull();
  });
  it("show no number on a partly loaded list", async () => {
    h.answer = () => page([row()], { nextCursor: "n", counts: { all: 40, none: 30, reminded: 10, ordered: 0 } });
    await show();
    const chips = host.querySelector('[aria-label="What happened"]')!.textContent!;
    expect(chips).not.toMatch(/\d/);
  });
});

describe("a failed read is worded by what failed", () => {
  const fail = async (code: string, message = "x", status = 502) => {
    h.answer = () => {
      throw new ApiError(code, message, status);
    };
    client.clear();
    act(() => root.unmount());
    root = createRoot(host);
    await show();
    return { text: host.textContent!, retry: [...host.querySelectorAll("button")].some((b) => b.textContent?.includes("Try again")) };
  };
  it("never claims the rest of the page is right, and blames Shopify only for Shopify's failures", async () => {
    for (const code of ["READ_FAILED", "NETWORK_ERROR"]) {
      const { text, retry } = await fail(code);
      expect(text).not.toContain("Shopify did");
      expect(text).not.toContain("totals");
      expect(retry).toBe(true);
    }
    expect((await fail("STORE_UNREADABLE")).text).toContain("Shopify did not answer");
    expect((await fail("STORE_PERMISSION")).text).toContain("accept the permissions");
    expect((await fail("STORE_RECONNECT")).text).toContain("Reconnect Shopify");
  });
  it("offers no retry for a period the api will refuse again, and words it itself", async () => {
    const { text, retry } = await fail("BAD_WINDOW", "Send from and to as YYYY-MM-DD, from on or before to.", 400);
    expect(text).toContain("start in the last 366 days");
    expect(text).not.toContain("YYYY-MM-DD");
    expect(retry).toBe(false);
    expect(cartsErrorWords("BAD_WINDOW").retry).toBe(false);
  });
});

describe("review round 2", () => {
  it("Left and the pending pill carry the day as well as the time", async () => {
    h.answer = () => page([row({ status: "check_due", nextReminder: { step: 1, at: "2026-12-24T15:00:00.000Z" } })]);
    await show();
    const cells = host.querySelector("table")!.textContent!;
    // the browser's own order: "24 Dec" or "Dec 24" (the build machine's)
    expect(cells).toMatch(/(24 Dec|Dec 24).{0,6}7:12/);
    expect(cells).toMatch(/To be checked for a reminder at (24 Dec|Dec 24).{0,6}8:30/);
  });

  it("a cart past its window is 'too late', with no cause guessed", () => {
    expect(statusWords(row({ status: "too_old" }), new Date(), "Asia/Kolkata", (d) => d).label).toBe("Too late for a reminder");
  });

  it("a refresh that fails with rows on screen says so, with Try again", async () => {
    await show();
    h.answer = () => {
      throw new ApiError("STORE_UNREADABLE", "x", 502);
    };
    await act(async () => void (await client.refetchQueries()));
    await tick();
    expect(host.textContent).toContain("This list could not be refreshed");
    expect(host.textContent).toContain("Anjali Menon");
    h.answer = () => page([row()]);
    await click("Try again");
    expect(host.textContent).not.toContain("could not be refreshed");
  });
});

describe("contacts and stores", () => {
  it("says when contacts are hidden because deletion requests could not be checked", async () => {
    h.answer = () => page([row({ shopper: { withheld: true } })], { contactsWithheld: true });
    await show();
    expect(host.textContent).toContain("contact details are hidden");
    expect(host.textContent).toContain("Hidden");
  });
  it("a WooCommerce-only business opens on WooCommerce", async () => {
    h.answer = () => ({ channel: "shopify", support: "no_store", platforms: ["woocommerce"] });
    await show();
    expect(host.textContent).toContain("WooCommerce carts aren't recorded yet");
  });
});

describe("saving reminder settings reads the list again", () => {
  function Saver({ use }: { use: () => { mutate: (p: never) => void } }) {
    const save = use();
    return <button type="button" onClick={() => save.mutate({} as never)}>Save</button>;
  }
  it.each([["cart settings", useSaveWaSettings], ["quiet hours from Promos", useSavePromoSettings]] as const)("%s", async (_name, use) => {
    function Both() {
      return (<><Card /><Saver use={use as never} /></>);
    }
    await act(async () => root.render(<QueryClientProvider client={client}><Both /></QueryClientProvider>));
    await tick();
    const before = h.paths.length;
    await click("Save");
    expect(h.paths.length).toBe(before + 1);
  });
});

describe("what happened", () => {
  const words = (over: Partial<AllCartRow>) => statusWords(row(over), new Date("2026-12-24T14:00:00Z"), "Asia/Kolkata", (d) => d);
  it("a cart still inside the delay is to be checked, with no send promised", () => {
    const got = words({ status: "check_due", nextReminder: { step: 1, at: "2026-12-24T15:00:00.000Z" } });
    expect(got).toEqual({ tone: "med", label: "To be checked for a reminder at 2026-12-24T15:00:00.000Z", detail: "No reminder sent yet" });
  });
  it("names the next reminder and what went before it", () => {
    expect(words({ status: "reminder_due", nextReminder: { step: 2, at: "2026-12-25T05:00:00.000Z" }, lastReminder: { step: 1, delayMinutes: 60, status: "read" } })).toEqual({ tone: "med", label: "24-hour reminder tomorrow", detail: "1-hour reminder read" });
  });
  it("a time on the shopper's clock is not named, and never reads as no reminder", () => {
    expect(words({ status: "reminder_due", nextReminder: null })).toEqual({ tone: "med", label: "Reminder goes in the shopper's daytime", detail: "No reminder sent yet" });
    expect(words({ status: "check_due", nextReminder: null })).toEqual({ tone: "med", label: "To be checked for a reminder", detail: "Timed to the shopper's daytime. No reminder sent yet" });
    expect(words({ status: "quiet_hours" })).toEqual({ tone: "med", label: "Waiting for the shopper's daytime", detail: null });
  });
  it("never guesses a reason that is gone", () => {
    expect(words({ status: "no_reminder", reasonExpired: true })).toMatchObject({ label: "No reminder sent", detail: "Reasons are kept for 5 days" });
    expect(words({ status: "something_new" })).toMatchObject({ label: "No reminder sent" });
  });
});

it("an api without the route answers the 404 the page treats as absent", () => {
  expect(isAbsentRead(new ApiError("NOT_FOUND", ROUTE_NOT_FOUND_MESSAGE, 404))).toBe(true);
});

describe("review round 3", () => {
  function Detail() {
    useCartsDetail(w, h.zone);
    return null;
  }
  const both = () => act(async () => root.render(<QueryClientProvider client={client}><Card /><Detail /></QueryClientProvider>));

  it("nothing is read until the business's zone is known, then each once, in that zone", async () => {
    h.zone = null;
    await both();
    await tick();
    expect(h.paths).toEqual([]);
    h.zone = "America/New_York";
    await both();
    await tick();
    expect(h.paths.filter((p) => p.includes("/carts/"))).toEqual([
      "/v1/commerce/carts/list?from=2026-11-25&to=2026-12-24&tz=America%2FNew_York",
      "/v1/commerce/carts/detail?from=2026-11-25&to=2026-12-24&tz=America%2FNew_York",
    ]);
  });

  it("a cart from another year in the business's zone says its year", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-24T15:00:00.000Z"));
    // 31 Dec 20:00 UTC is already 2026 in India; a year before that is not
    h.answer = () => page([row({ id: "1", leftAt: "2025-12-31T20:00:00.000Z" }), row({ id: "2", leftAt: "2025-12-30T10:00:00.000Z" })]);
    await show();
    vi.useRealTimers();
    expect(host.textContent).toMatch(/30 Dec 2025|Dec 30, 2025/);
    expect(host.textContent).not.toMatch(/1 Jan 2026|Jan 1, 2026/);
    expect(host.textContent).toMatch(/1 Jan|Jan 1/);
  });

  it.each([
    ["STORE_PERMISSION", "accept the permissions", true],
    ["BAD_WINDOW", "last 366 days", false],
  ])("a failed refresh (%s) says why, and offers Try again only when asking again can help", async (code, words, retry) => {
    await show();
    h.answer = () => {
      throw new ApiError(code, "no", 502);
    };
    await act(async () => void (await client.refetchQueries()));
    await tick();
    const alert = host.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("could not be refreshed");
    expect(alert.textContent).toContain(words);
    expect(!!alert.querySelector("button")).toBe(retry);
  });
});

describe("review round 4", () => {
  afterEach(() => void (h.dateFormat = undefined));

  it("a date that cannot be read is a dash, not a crash", async () => {
    expect(() => cartTimeOptions("not a date", new Date(), "Asia/Kolkata")).not.toThrow();
    h.answer = () => page([row({ leftAt: "not a date" })]);
    await show();
    expect(host.textContent).toContain("Hamper");
    expect(host.textContent).toContain("—");
  });

  it("a saved date format is the one shown, with the time", async () => {
    h.dateFormat = "MM/DD/YYYY";
    h.answer = () => page([row()]);
    await show();
    expect(host.textContent).toMatch(/12\/24\/2026, 7:12\sPM/);
    expect(host.textContent).not.toContain("24 Dec");
  });
});
