// @vitest-environment jsdom
/**
 * The calendar page: ?compose=<channel> reaches the sheet, the Recurring page is a tab (so nothing is reachable by
 * typing a URL), and an empty calendar offers New post and Connect a channel rather than links that lead elsewhere.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act, Suspense, useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  items: [] as unknown[],
  sheet: vi.fn(),
  listItems: vi.fn(),
  replace: vi.fn(),
  listeners: new Set<() => void>(),
  version: 0,
}));

// The URL is window.location: useSearchParams reads it, router.replace writes it, and both tell the page.
function notifyUrl() {
  h.version++;
  h.listeners.forEach((l) => l());
}
vi.mock("next/navigation", () => ({
  useSearchParams: () => {
    useSyncExternalStore(
      (cb) => {
        h.listeners.add(cb);
        return () => h.listeners.delete(cb);
      },
      () => h.version,
      () => h.version,
    );
    return new URLSearchParams(window.location.search);
  },
  usePathname: () => "/dashboard/calendar",
  useRouter: () => ({
    replace: (url: string) => {
      h.replace(url);
      window.history.replaceState(null, "", url);
      notifyUrl();
    },
  }),
}));

vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<React.ComponentType<Record<string, unknown>>>) => {
    const Lazy = React.lazy(async () => ({ default: await loader() }));
    return (props: Record<string, unknown>) => (
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    );
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
const zone = vi.hoisted(() => ({ v: { zone: "Europe/London" as string | null, ready: true, failed: false, unset: false, retry: () => {} } }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Europe/London", useBusinessZoneState: () => zone.v }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/scheduler/client", () => ({
  scheduler: { listItems: h.listItems, rescheduleItem: vi.fn() },
}));
vi.mock("@/components/scheduler", () => ({ CalendarView: (p: { onItemMove?: unknown }) => <div data-view="grid" data-drag={p.onItemMove ? "on" : "off"} /> }));
vi.mock("@/components/brand/channel-icon", () => ({ ChannelIconCompact: () => null }));
vi.mock("./_components/calendar-item-drawer", () => ({ CalendarItemDrawer: ({ item }: { item: { _id: string } }) => <div data-drawer={item._id} /> }));
vi.mock("@/components/compose/compose-new-sheet", () => ({
  ComposeNewSheet: (props: { open: boolean; channel?: string | null }) => {
    h.sheet(props);
    return props.open ? <div data-sheet data-channel={props.channel ?? ""} /> : null;
  },
}));
vi.mock("./_components/recurring-panel", () => ({ RecurringPanel: () => <div data-panel="recurring" /> }));

const { default: CalendarPage } = await import("./page");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

async function mount(search: string) {
  window.history.replaceState(null, "", `/dashboard/calendar${search}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <CalendarPage />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}
const sheetEl = () => host.querySelector("[data-sheet]");
const panel = () => host.querySelector("[data-panel]")?.getAttribute("data-panel") ?? null;
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);

beforeEach(() => {
  h.items = [];
  zone.v = { zone: "Europe/London", ready: true, failed: false, unset: false, retry: () => {} };
  h.listItems.mockReset();
  h.listItems.mockImplementation(async () => ({ items: h.items }));
  h.replace.mockClear();
  h.sheet.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("calendar ?compose=", () => {
  it("?compose=threads opens the sheet on Threads and strips the param", async () => {
    await mount("?compose=threads");
    expect(sheetEl()?.getAttribute("data-channel")).toBe("threads");
    expect(window.location.search).toBe("");
  });
  it("?compose=1 opens the sheet to pick a channel", async () => {
    await mount("?compose=1");
    expect(sheetEl()?.getAttribute("data-channel")).toBe("");
  });
  it("an unknown channel opens nothing", async () => {
    await mount("?compose=tiktok");
    expect(sheetEl()).toBeNull();
  });
  it("the header's New post asks for a channel", async () => {
    await mount("");
    expect(sheetEl()).toBeNull();
    await act(async () => button("New post")!.click());
    expect(sheetEl()?.getAttribute("data-channel")).toBe("");
  });
});

describe("calendar ?post=&at= (a link to one scheduled post)", () => {
  const item = (id: string) => ({ _id: id, channel: "linkedin", status: "queued", scheduledAtUtc: "2026-06-10T09:00:00.000Z", audienceTimezone: "UTC", payload: { text: "hi" } });
  const drawer = () => document.body.querySelector("[data-drawer]")?.getAttribute("data-drawer") ?? null;
  const key = (k: string) => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: k })); });
  const AT = "at=2026-06-10T09%3A00%3A00.000Z";
  it("anchors on the INSTANT, opens that post's drawer, then drops the params", async () => {
    h.items = [item("i1"), item("i2")];
    await mount(`?post=i2&${AT}`);
    const from = h.listItems.mock.calls.at(-1)![0].from as Date;
    const to = h.listItems.mock.calls.at(-1)![0].to as Date;
    const at = new Date("2026-06-10T09:00:00.000Z").getTime();
    expect(from.getTime()).toBeLessThanOrEqual(at);
    expect(to.getTime()).toBeGreaterThan(at);
    expect(drawer()).toBe("i2"); // the one named, never the first
    expect(window.location.search).toBe("");
  });
  it("holds in a zone far from UTC too (the window is chosen from the instant)", async () => {
    zone.v = { zone: "Pacific/Kiritimati", ready: true, failed: false, unset: false, retry: () => {} };
    h.items = [item("i1")];
    await mount(`?post=i1&at=2026-06-10T09%3A00%3A00.000Z`);
    const { from, to } = h.listItems.mock.calls.at(-1)![0] as { from: Date; to: Date };
    expect(from.getTime()).toBeLessThanOrEqual(Date.parse("2026-06-10T09:00:00.000Z"));
    expect(to.getTime()).toBeGreaterThan(Date.parse("2026-06-10T09:00:00.000Z"));
  });
  it("an id the window does not hold opens nothing and says so", async () => {
    h.items = [item("i1")];
    await mount(`?post=zz&${AT}`);
    expect(drawer()).toBeNull();
    expect(host.textContent).toContain("This post is gone or not yours");
  });
  it("★the notice shows in an EMPTY week too (no other items)", async () => {
    h.items = [];
    await mount(`?post=zz&${AT}`);
    expect(host.textContent).toContain("This post is gone or not yours");
    expect(host.textContent).toContain("Nothing scheduled yet");
  });
  it("★the notice leaves with the window, and Escape clears it", async () => {
    h.items = [item("i1")];
    await mount(`?post=zz&${AT}`);
    expect(host.textContent).toContain("gone or not yours");
    await key("ArrowRight");
    expect(host.textContent).not.toContain("gone or not yours");
    await key("ArrowLeft");
    expect(host.textContent).not.toContain("gone or not yours"); // decided once: it does not come back
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount(`?post=zz&${AT}`);
    expect(host.textContent).toContain("gone or not yours");
    await key("Escape");
    expect(host.textContent).not.toContain("gone or not yours");
  });
  it("★the drawer is one-shot: leave the window and come back, and it does not reopen", async () => {
    h.items = [item("i1")];
    await mount(`?post=i1&${AT}`);
    expect(drawer()).toBe("i1");
    await key("ArrowRight");
    expect(drawer()).toBeNull();
    await key("ArrowLeft");
    expect(drawer()).toBeNull();
  });
  it("★a failed read shows 'Couldn't load' with Try again, and neither the drawer nor 'gone'; a successful retry then opens the drawer", async () => {
    h.listItems.mockImplementationOnce(async () => { throw new Error("down"); });
    h.items = [item("i1")];
    await mount(`?post=i1&${AT}`);
    expect(host.textContent).toContain("Couldn't load your calendar");
    expect(drawer()).toBeNull();
    expect(host.textContent).not.toContain("gone or not yours");
    await act(async () => button("Try again")!.click());
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(drawer()).toBe("i1");
  });
  it("is read once: StrictMode's second render still opens the post", async () => {
    h.items = [item("i1")];
    window.history.replaceState(null, "", `/dashboard/calendar?post=i1&${AT}`);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => { root.render(<React.StrictMode><QueryClientProvider client={client}><CalendarPage /></QueryClientProvider></React.StrictMode>); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(drawer()).toBe("i1");
  });
  const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  const rerender = (client: QueryClient) => act(async () => { root.render(<QueryClientProvider client={client}><CalendarPage /></QueryClientProvider>); });
  it("★decides only once the zone is settled: items that arrive BEFORE the zone do not decide, and the zone arriving (a new window) does not clear the link", async () => {
    zone.v = { zone: null, ready: false, failed: false, unset: false, retry: () => {} };
    h.items = [item("i1")];
    window.history.replaceState(null, "", `/dashboard/calendar?post=i1&${AT}`);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await rerender(client);
    await wait();
    expect(drawer()).toBeNull();
    expect(host.textContent).not.toContain("gone or not yours"); // not decided against the fallback zone's window
    zone.v = { zone: "Pacific/Kiritimati", ready: true, failed: false, unset: false, retry: () => {} };
    await rerender(client);
    await wait();
    expect(drawer()).toBe("i1");
  });
  it("★with stale data a failed refresh keeps the grid and shows an inline retry, not the full error", async () => {
    h.items = [item("i1")];
    window.history.replaceState(null, "", "/dashboard/calendar");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await rerender(client);
    await wait();
    expect(host.querySelector("[data-view]")).not.toBeNull();
    h.listItems.mockImplementation(async () => { throw new Error("down"); });
    await act(async () => { await client.invalidateQueries({ queryKey: ["scheduler:items"] }); });
    await wait();
    expect(host.querySelector("[data-view]")).not.toBeNull(); // the grid stays
    expect(host.textContent).toContain("The calendar shows what was last read");
    expect(host.textContent).toContain("Try again");
  });
  it("★a SECOND link on the same route (page mounted) re-arms: it re-anchors and opens that post", async () => {
    h.items = [item("i1"), item("i2")];
    await mount("");
    expect(drawer()).toBeNull();
    await act(async () => {
      window.history.replaceState(null, "", `/dashboard/calendar?post=i2&${AT}`);
      notifyUrl();
    });
    await wait();
    expect(drawer()).toBe("i2");
    expect(window.location.search).toBe("");
  });
  it("a link whose `at` has no offset, or no `at` at all, is not armed (never 'gone')", async () => {
    h.items = [item("i1")];
    await mount("?post=zz&at=2026-06-10T09:00:00");
    expect(host.textContent).not.toContain("gone or not yours");
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount("?post=zz");
    expect(host.textContent).not.toContain("gone or not yours");
  });
  it("★a full page (500 items) that lacks the post says it could not check, not gone", async () => {
    h.items = Array.from({ length: 500 }, (_, i) => item(`n${i}`));
    await mount(`?post=zz&${AT}`);
    expect(host.textContent).toContain("Couldn't check for that post");
    expect(host.textContent).not.toContain("gone or not yours");
  });
  it("★moving to another window before the link is decided drops it: nothing opens or says gone there", async () => {
    let release: (v: unknown) => void = () => {};
    h.listItems.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    await mount(`?post=i1&${AT}`);
    await key("ArrowRight");
    await act(async () => release({ items: [item("i1")] }));
    await wait();
    expect(drawer()).toBeNull();
    expect(host.textContent).not.toContain("gone or not yours");
  });
  it("with no link the page opens on today and no drawer", async () => {
    h.items = [item("i1")];
    await mount("");
    expect(drawer()).toBeNull();
    expect(host.textContent).not.toContain("gone or not yours");
  });
});

describe("calendar tabs", () => {
  it("a ?tab= deep link shows its tab from the first render: the scheduled-items query is never fired", async () => {
    await mount("?tab=recurring");
    expect(panel()).toBe("recurring");
    expect(h.listItems).not.toHaveBeenCalled();
  });
  it("the Schedule tab fetches and is the current tab", async () => {
    await mount("");
    expect(h.listItems).toHaveBeenCalled();
    const trigger = [...host.querySelectorAll("nav button")].find((x) => x.textContent === "Schedule")!;

    expect(trigger.getAttribute("aria-current")).toBe("page");
  });
  it("a link to the same route with another ?tab= changes the tab", async () => {
    await mount("");
    expect(panel()).toBeNull();
    await act(async () => {
      window.history.replaceState(null, "", "/dashboard/calendar?tab=recurring");
      notifyUrl();
    });
    expect(panel()).toBe("recurring");
  });
  it("★drag-to-reschedule writes a time, so it is off until the business zone is known, and the page says why", async () => {
    h.items = [{ _id: "i1", channel: "x", status: "scheduled", scheduledAtUtc: new Date(Date.now() + 86400000).toISOString() }];
    await mount("");
    expect(host.querySelector("[data-view]")?.getAttribute("data-drag")).toBe("on");
    await act(async () => root.unmount());
    root = createRoot(host);
    zone.v = { zone: null, ready: false, failed: true, unset: false, retry: () => {} };
    await mount("");
    // ★NO GRID IS DRAWN ON A GUESSED ZONE (owner 2026-12-23): with the zone unreadable there is no UTC grid at all, only the note that says why (and offers a Retry)
    expect(host.querySelector("[data-view]")).toBeNull();
    expect(host.querySelector('[data-testid="zone-gate-failed"]')).not.toBeNull();
    await act(async () => root.unmount());
    root = createRoot(host);
    zone.v = { zone: null, ready: false, failed: false, unset: true, retry: () => {} };
    await mount("");
    expect(host.querySelector("[data-view]")).toBeNull();
    expect(host.querySelector('[data-testid="zone-gate-unset"]')).not.toBeNull();
  });
  it("opens on the calendar", async () => {
    await mount("");
    expect(panel()).toBeNull();
    expect(host.textContent).not.toContain("Planned ideas");
    expect(host.textContent).toContain("Recurring");
  });
  it("?tab=recurring opens that tab", async () => {
    await mount("?tab=recurring");
    expect(panel()).toBe("recurring");
    expect(host.textContent).not.toContain("Nothing scheduled yet");
  });
  it("the retired ?tab=ideas sends the person to Content, Plan", async () => {
    await mount("?tab=ideas");
    expect(h.replace).toHaveBeenCalledWith("/dashboard/content/plan");
  });
  it("pressing a tab writes it to the URL with router.replace and switches to it; Calendar clears it", async () => {
    await mount("");
    const press = async (name: string) => {
      const tab = [...host.querySelectorAll("nav button")].find((x) => x.textContent === name)!;
      await act(async () => {
        tab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    };
    await press("Recurring rules");
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/calendar?tab=recurring");
    expect(panel()).toBe("recurring");
    await press("Schedule");
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/calendar");
    expect(panel()).toBeNull();
  });
});

describe("empty calendar", () => {
  it("offers New post and Connect a channel, and no stale links", async () => {
    await mount("");
    expect(host.textContent).toContain("Nothing scheduled yet");
    const links = [...host.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toContain("/dashboard/integrations");
    expect(links).not.toContain("/dashboard/content");
    expect(host.textContent).not.toContain("Content composer");
    expect(host.textContent).not.toContain("Beehiiv");
    const buttons = [...host.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "New post");
    expect(buttons.length).toBe(2);
  });
});
