// @vitest-environment jsdom
/**
 * Needs your OK (T2), built to the NOK contract with typed mocks: the list, the three tiles, the automatic-writing panel, the detail, approve and Undo,
 * changing a time, Post here, Not now (Ask me tomorrow, Move to my drafts, Don't post this with a reason, Send back), the removed list and its Restore.
 * A failed read is an error with Try again, never "nothing waits".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { NeedsOkQueue } from "@/hooks/use-needs-ok";
import { channel, queue, row } from "@/lib/content-needs-ok.fixtures";

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  params: new URLSearchParams(),
  autoWrite: undefined as unknown,
}));

vi.mock("@/lib/api", () => ({ api: { get: h.get, post: h.post, patch: h.patch }, API_BASE_URL: "https://api.example" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/content/needs-ok", useSearchParams: () => h.params }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { NeedsOkScreen } = await import("./needs-ok-screen");

beforeAll(() => { Element.prototype.getAnimations ??= () => []; });

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
beforeEach(() => {
  h.get.mockReset();
  h.post.mockReset();
  h.patch.mockReset();
  h.params = new URLSearchParams();
  h.autoWrite = undefined;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

const flush = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

let served: NeedsOkQueue | Error;
function serve(q: NeedsOkQueue | Error, removed: Array<Record<string, unknown>> = []) {
  served = q;
  h.get.mockImplementation(async (path: string) => {
    if (path.endsWith("/queue")) {
      if (served instanceof Error) throw served;
      return served;
    }
    if (path.endsWith("/removed")) return { items: removed };
    if (path.endsWith("/auto-write")) return h.autoWrite ?? {};
    throw new Error(`unexpected GET ${path}`);
  });
}

async function mount() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NeedsOkScreen />
      </QueryClientProvider>,
    );
  });
  await flush();
}

const text = () => container.textContent ?? "";
const byText = (sel: string, t: string | RegExp) => [...document.querySelectorAll<HTMLElement>(sel)].find((e) => (typeof t === "string" ? e.textContent === t : t.test(e.textContent ?? "")));
const button = (t: string | RegExp) => byText("button", t) as HTMLButtonElement;
const click = (el: Element | undefined) => {
  if (!el) throw new Error("nothing to click");
  return act(async () => { (el as HTMLElement).click(); });
};
function setValue(el: HTMLInputElement | HTMLTextAreaElement, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
const press = (el: HTMLElement) => act(async () => {
  for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, button: 0 }));
});
/** The ui-sdk Menu opens on a press; open it, then choose an item by its name. */
async function chooseNotNow(item: string) {
  await press(document.querySelector<HTMLElement>('[data-nok="menu"]')!);
  await flush();
  const it = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((e) => e.textContent?.startsWith(item));
  if (!it) throw new Error(`no menu item ${item}; menu items: ${[...document.querySelectorAll('[role="menuitem"]')].map((e) => e.textContent).join("|")}`);
  await press(it);
  await flush();
}

const hamper = row({
  id: "b1",
  title: "Christmas hamper teaser",
  usefulUntil: "2099-12-24T18:29:59.000Z",
  usefulWhy: "It is about Christmas.",
  channels: [
    channel({ channel: "instagram", name: "Instagram", contentType: "Carousel of 3 photos", at: "2099-12-03T13:30:00.000Z", media: [{ url: "https://cdn.example/a.jpg", kind: "image", alt: "Hamper, front" }, { url: "https://cdn.example/b.jpg", kind: "image", alt: null }] }),
    channel({ channel: "facebook", name: "Facebook", fit: "test", chosen: false, at: "2099-12-04T08:00:00.000Z" }),
  ],
});
const pepper = row({ id: "n1", kind: "news", title: "Kerala pepper harvest", goesOutAt: "2099-12-06T04:00:00.000Z", channels: [channel({ channel: "linkedin", name: "LinkedIn", at: "2099-12-06T04:00:00.000Z" })] });

describe("states", () => {
  it("shows the shape of the page while the list loads", async () => {
    h.get.mockReturnValue(new Promise(() => {}));
    await act(async () => { root.render(<QueryClientProvider client={client}><NeedsOkScreen /></QueryClientProvider>); });
    expect(container.querySelector('[data-slot="loading-state"][data-shape="split"]')).not.toBeNull();
  });

  it("says the read failed, with Try again, and never says nothing waits", async () => {
    serve(new Error("boom"));
    await mount();
    expect(container.querySelector('[data-slot="error-state"]')!.textContent).toContain("Couldn't load what is waiting for your OK");
    expect(text()).not.toContain("Nothing waits");
    serve(queue([hamper]));
    await click(button("Try again"));
    await flush();
    expect(text()).toContain("Christmas hamper teaser");
  });

  it("names the parts the api could not read, and does not call an empty list empty then", async () => {
    serve(queue([], { failed: ["TikTok posts"] }));
    await mount();
    expect(container.querySelector('[data-slot="error-state"]')!.textContent).toContain("TikTok posts");
    expect(text()).not.toContain("Nothing waits for your OK");
  });

  it("says nothing waits, and points to Calendar and Create", async () => {
    serve(queue([]));
    await mount();
    expect(text()).toContain("Nothing waits for your OK");
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/dashboard/calendar");
    expect(hrefs).toContain("/dashboard/content/create");
  });
});

describe("the page", () => {
  it("shows the three tiles from the queue's own counts, the channel chips, and rows with logos, goes-out time, kind and useful-until", async () => {
    serve(queue([hamper, pepper], { removed: 1 }));
    await mount();
    const tiles = container.querySelector('[aria-label="Where a post lives"]')!;
    expect(tiles.textContent).toContain("Your drafts · in Create");
    expect(tiles.textContent).toContain("4");
    expect(tiles.textContent).toContain("9");
    expect(tiles.textContent).toContain("2"); // total, this page
    const chips = [...container.querySelectorAll('[role="toolbar"] button')].map((b) => b.textContent);
    expect(chips).toEqual(["All2", "Instagram1", "LinkedIn1"]);
    const list = container.querySelector('ul[aria-label="Waiting for your OK"]')!;
    expect(list.textContent).toContain("Christmas hamper teaser");
    expect(list.textContent).toContain("Post · Written by Peakhour");
    expect(list.textContent).toContain("Useful until Thu 24 Dec");
    expect(list.querySelectorAll('[data-slot="status-pill"]')).toHaveLength(1); // only the row with an end date
    expect(list.querySelector('[data-slot="channel-logo"]')).not.toBeNull();
    expect(text()).toContain("Removed in the last 30 days");
  });

  it("keeps a chosen channel while more pages remain, instead of falling back to All", async () => {
    h.params = new URLSearchParams("channel=tiktok");
    serve(queue([hamper], { nextCursor: "c2", total: 30 }));
    await mount();
    expect(text()).not.toContain("Christmas hamper teaser"); // filtered to tiktok, not silently All
    expect(text()).toContain("Show all channels");
    // more posts remain, so it never says none wait: it says none are loaded yet, and offers Show more
    expect(text()).toContain("None for Tiktok in the posts loaded so far");
    expect(text()).not.toContain("Nothing here for this channel");
    expect(button("Show more")).toBeTruthy();
  });

  it("filters by channel chip from the address", async () => {
    h.params = new URLSearchParams("channel=linkedin");
    serve(queue([hamper, pepper]));
    await mount();
    const list = container.querySelector('ul[aria-label="Waiting for your OK"]')!;
    expect(list.textContent).toContain("Kerala pepper harvest");
    expect(list.textContent).not.toContain("Christmas hamper teaser");
  });

  it("a link to a post that is not in the list selects nothing: never row 1 with its Approve", async () => {
    h.params = new URLSearchParams("item=batch%3Agone");
    serve(queue([hamper, pepper]));
    await mount();
    expect(text()).toContain("This post is gone or not yours");
    expect(text()).not.toContain("Approve and schedule");
  });

  it("with more pages to load, a missing post is 'further down' with Show more, never 'gone'", async () => {
    h.params = new URLSearchParams("item=batch%3Aelsewhere");
    serve(queue([hamper], { nextCursor: "c2", total: 30 }));
    await mount();
    expect(text()).toContain("further down the list");
    expect(text()).not.toContain("gone or not yours");
    expect(button("Show more")).toBeTruthy();
  });

  it("a post the channel chip hides still opens from its link", async () => {
    h.params = new URLSearchParams("channel=linkedin&item=batch%3Ab1");
    serve(queue([hamper, pepper]));
    await mount();
    expect(text()).toContain("Christmas hamper teaser");
    expect(text()).not.toContain("gone or not yours");
  });

  it("a post the chosen channel shows NONE of still opens when its link names it (empty chip, more pages to load)", async () => {
    h.params = new URLSearchParams("channel=tiktok&item=batch%3Ab1");
    serve(queue([hamper, pepper], { nextCursor: "c2", total: 30 }));
    await mount();
    expect(text()).toContain("Christmas hamper teaser");
    expect(text()).not.toContain("None for");
    expect(text()).not.toContain("gone or not yours");
  });

  it("an old ?item=repurposed:<id> link opens that batch", async () => {
    h.params = new URLSearchParams("item=repurposed%3Ab1");
    serve(queue([pepper, hamper]));
    await mount();
    expect(container.querySelector('[data-slot="queue-detail"]')?.textContent).toContain("Christmas hamper teaser");
  });

  it("shows the Automatic writing summary from the api's channels, and without them says where to choose, with no error", async () => {
    serve(queue([hamper]));
    h.autoWrite = { channels: [
      { channel: "instagram", name: "Instagram", connected: true, mode: "ask", canSelf: true },
      { channel: "x", name: "X", connected: true, mode: "off", canSelf: true },
    ] };
    await mount();
    expect(text()).toContain("Automatic writing: Ask me first on Instagram · Off on X");
    expect(text()).toContain("Post by itself");
    expect([...container.querySelectorAll("a")].some((a) => a.getAttribute("href") === "/dashboard/settings/autonomy")).toBe(true);
    act(() => root.unmount());
    root = createRoot(container);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    h.autoWrite = { jobs: [] };
    await mount();
    expect(text()).toContain("Automatic writing: Choose in Settings › Autonomy");
    expect(container.querySelector('[data-slot="error-state"]')).toBeNull();
  });
});

describe("the detail", () => {
  it("shows why now, who wrote it, Peaks already used, Approving is free, the channels and the useful-until box", async () => {
    serve(queue([hamper]));
    await mount();
    const d = container.querySelector('section[aria-label="Christmas hamper teaser"]')!;
    expect(d.textContent).toContain("Why now. Christmas is close.");
    expect(d.textContent).toContain("Written by Peakhour on 30 Nov · 40 Peaks, already used. Approving is free.");
    expect(d.textContent).toContain("Useful until Thu 24 Dec");
    expect(d.textContent).toContain("It is about Christmas.");
    expect(d.textContent).toContain("nothing is posted");
    expect(d.textContent).toContain("Instagram · Carousel of 3 photos");
    expect(d.textContent).toContain("Good fit");
    expect(d.textContent).toContain("Test");
    expect(d.textContent).not.toMatch(/[₹£$]/);
    expect(button(/^Approve 1 post$/)).toBeTruthy();
  });

  it("shows a tab per channel with the preview, every attached photo and what was checked", async () => {
    serve(queue([hamper]));
    await mount();
    expect(container.querySelector('[role="tablist"]')!.getAttribute("aria-label")).toBe("Preview by channel");
    expect(container.querySelector('[data-slot="channel-preview"]')!.getAttribute("aria-label")).toBe("Instagram preview");
    expect(text()).toContain("Attached media · 2");
    expect(text()).toContain("Checked before it reached you");
    expect(text()).toContain("Fits Instagram");
    const tabs = [...container.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(["Instagram", "Facebook· not posting"]);
    await act(async () => { (tabs[1] as HTMLElement).click(); });
    expect(container.querySelector('[data-slot="channel-preview"]')!.getAttribute("aria-label")).toBe("Facebook preview");
  });

  it("explains a row a person sent, and why this person cannot decide it", async () => {
    const sent = row({ id: "i1", kind: "idea", origin: "sent", title: "Spice box story", madeBy: { label: "Sent by Meera", sentById: "u2", sentByName: "Meera" }, peaksSpent: null, canDecide: false, cannotDecideWhy: "You sent this one. An owner or admin approves it.", actions: ["snooze", "send_back"] });
    serve(queue([sent]));
    await mount();
    expect(text()).toContain("Sent by Meera");
    expect(container.querySelector('[data-testid="cannot-decide"]')!.textContent).toBe("You sent this one. An owner or admin approves it.");
    expect(button(/^Approve/).disabled).toBe(true);
  });
});

describe("approve", () => {
  it("asks only after Approve is pressed, lists each channel and time, sends them, then offers Undo that calls undo-approve", async () => {
    serve(queue([hamper]));
    h.post.mockImplementation(async (p: string) => (p.endsWith("/approve") ? { scheduled: [{ channel: "instagram", at: "2099-12-03T13:30:00.000Z", itemId: "s1" }], undoUntil: "2099-12-03T00:00:15.000Z" } : hamper));
    await mount();
    expect(container.querySelector('[data-slot="needs-ok-confirm"]')).toBeNull();
    await click(button(/^Approve 1 post$/));
    const box = container.querySelector('[data-slot="needs-ok-confirm"]')!;
    expect(box.textContent).toContain("Approve and schedule 1 post?");
    expect(box.textContent).toContain("Instagram, carousel of 3 photos · Thu 3 Dec, 7:00 pm");
    expect(box.textContent).toContain("No more Peaks are used.");
    expect(box.textContent).not.toContain("Facebook"); // unticked
    expect(h.post).not.toHaveBeenCalled();
    await click(button(/^Approve and schedule/));
    await flush();
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/approve", { channels: [{ channel: "instagram", at: "2099-12-03T13:30:00.000Z" }] });
    const toast = document.querySelector('[data-slot="needs-ok-toast"]')!;
    expect(toast.textContent).toContain("1 post scheduled. It is on Calendar now.");
    await click(button("Undo"));
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/undo-approve");
  });

  it("offers no Undo when the api says there is no undo window (a newsletter batch answers undoUntil = now)", async () => {
    serve(queue([hamper]));
    h.post.mockResolvedValue({ scheduled: [{ channel: "instagram", at: "2099-12-03T13:30:00.000Z", itemId: "s1" }], undoUntil: new Date(Date.now() - 1).toISOString() });
    await mount();
    await click(button(/^Approve 1 post$/));
    await click(button(/^Approve and schedule/));
    await flush();
    const toast = document.querySelector('[data-slot="needs-ok-toast"]')!;
    expect(toast.textContent).toContain("1 post scheduled. It is on Calendar now.");
    expect([...toast.querySelectorAll("button")].some((b) => b.textContent === "Undo")).toBe(false);
  });

  it("when the api scheduled nothing, keeps the post, says why in an error, offers no Undo and reads the list again", async () => {
    serve(queue([hamper]));
    h.post.mockResolvedValue({ scheduled: [], undoUntil: "2099-12-03T00:00:15.000Z", notScheduled: [{ channel: "instagram", reason: "Instagram is not connected, so it will not be published." }] });
    await mount();
    const reads = () => h.get.mock.calls.filter((c) => String(c[0]).endsWith("/queue")).length;
    const before = reads();
    await click(button(/^Approve 1 post$/));
    await click(button(/^Approve and schedule/));
    await flush();
    const toast = document.querySelector('[data-slot="needs-ok-toast"]')!;
    expect(toast.textContent).toBe("Nothing was scheduled. Instagram is not connected, so it will not be published.");
    expect(toast.className).toContain("bg-destructive");
    expect([...toast.querySelectorAll("button")].some((b) => b.textContent === "Undo")).toBe(false);
    expect(container.querySelector('ul[aria-label="Waiting for your OK"]')!.textContent).toContain("Christmas hamper teaser");
    expect(text()).not.toContain("1 post scheduled");
    expect(reads()).toBeGreaterThan(before);
  });

  it("names a channel the api could not schedule, in its words", async () => {
    serve(queue([hamper]));
    h.post.mockResolvedValue({ scheduled: [{ channel: "instagram", at: "2099-12-03T13:30:00.000Z", itemId: "s1" }], undoUntil: "2099-12-03T00:00:15.000Z", notScheduled: [{ channel: "x", reason: "X is not connected, so it will not be published." }] });
    await mount();
    await click(button(/^Approve 1 post$/));
    await click(button(/^Approve and schedule/));
    await flush();
    expect(document.querySelector('[data-slot="needs-ok-toast"]')!.textContent).toContain("1 post scheduled. It is on Calendar now. Not scheduled: X is not connected, so it will not be published.");
  });

  it("closes the confirm on Escape and puts focus back on Approve", async () => {
    serve(queue([hamper]));
    await mount();
    await click(button(/^Approve 1 post$/));
    expect(container.querySelector('[data-slot="needs-ok-confirm"]')).not.toBeNull();
    const yes = document.querySelector<HTMLElement>('[data-nok="confirm-yes"]')!;
    await act(async () => { yes.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(container.querySelector('[data-slot="needs-ok-confirm"]')).toBeNull();
    expect(document.activeElement).toBe(document.querySelector('[data-nok="approve"]'));
  });

  it("shows a refusal inside the box and keeps the post on the list", async () => {
    serve(queue([hamper]));
    h.post.mockRejectedValue(Object.assign(new Error("Time passed"), { code: "TIME_PASSED", status: 409 }));
    await mount();
    await click(button(/^Approve 1 post$/));
    await click(button(/^Approve and schedule/));
    await flush();
    expect(container.querySelector('[data-slot="needs-ok-confirm"] [role="alert"]')!.textContent).toBe("That time has already passed. Pick a later one.");
    expect(text()).toContain("Christmas hamper teaser");
  });

  it("uses the suggested time for a channel whose time passed, and says so", async () => {
    const late = row({ id: "b2", title: "Late one", timePassed: true, goesOutAt: null, channels: [channel({ channel: "instagram", name: "Instagram", at: "2000-01-01T00:00:00.000Z", suggestedAt: "2099-12-05T13:30:00.000Z" })] });
    serve(queue([late]));
    h.post.mockResolvedValue({ scheduled: [{ channel: "instagram", at: "2099-12-05T13:30:00.000Z", itemId: "s" }], undoUntil: "x" });
    await mount();
    expect(text()).toContain("Time passed");
    expect(text()).toContain("Suggested Sat 5 Dec, 7:00 pm");
    await click(button(/^Approve 1 post$/));
    await click(button(/^Approve and schedule/));
    await flush();
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b2/approve", { channels: [{ channel: "instagram", at: "2099-12-05T13:30:00.000Z" }] });
  });
});

describe("times and Post here", () => {
  const openTime = async () => {
    await click(document.querySelector('[data-nok="time-instagram"]')!);
    return document.querySelector<HTMLInputElement>('input[type="datetime-local"]')!;
  };

  it("refuses a past time and a time after the useful day on the spot, without asking the api", async () => {
    serve(queue([hamper]));
    await mount();
    const input = await openTime();
    expect(input.max).toBe("2099-12-24T23:59");
    await act(async () => setValue(input, "2000-01-01T10:00"));
    await click(button("Save time"));
    expect(container.querySelector('[role="alert"]')!.textContent).toBe("That time has already passed. Pick a later one.");
    await act(async () => setValue(input, "2099-12-26T10:00"));
    await click(button("Save time"));
    expect(container.querySelector('[role="alert"]')!.textContent).toContain("after Thu 24 Dec");
    expect(h.patch).not.toHaveBeenCalled();
  });

  it("saves a time with the api, in the business's zone, and says it still needs the OK", async () => {
    serve(queue([hamper]));
    h.patch.mockImplementation(async () => ({ ...hamper, channels: [{ ...hamper.channels[0]!, at: "2099-12-05T05:30:00.000Z" }, hamper.channels[1]!] }));
    await mount();
    const input = await openTime();
    await act(async () => setValue(input, "2099-12-05T11:00"));
    await click(button("Save time"));
    await flush();
    expect(h.patch).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/channels/instagram", { at: "2099-12-05T05:30:00.000Z" });
    expect(document.querySelector('[data-slot="needs-ok-toast"]')!.textContent).toContain("Instagram time changed to Sat 5 Dec, 11:00 am. It still needs your OK.");
    expect(document.querySelector('input[type="datetime-local"]')).toBeNull();
  });

  it("shows the api's refusal beside the field and keeps it open", async () => {
    serve(queue([hamper]));
    h.patch.mockRejectedValue(Object.assign(new Error("x"), { code: "AFTER_USEFUL_UNTIL", status: 409, details: { usefulUntil: "2099-12-24T18:29:59.000Z" } }));
    await mount();
    const input = await openTime();
    await act(async () => setValue(input, "2099-12-20T11:00"));
    await click(button("Save time"));
    await flush();
    expect(container.querySelector('[role="alert"]')!.textContent).toContain("after Thu 24 Dec");
    expect(document.querySelector('input[type="datetime-local"]')).not.toBeNull();
  });

  it("Post here changes at once, and goes back when the api refuses", async () => {
    serve(queue([hamper]));
    h.patch.mockRejectedValue(Object.assign(new Error("Peakhour could not save that."), { code: "SERVER", status: 500 }));
    await mount();
    const box = container.querySelector<HTMLInputElement>('input[aria-label="Post here: Facebook"]')!;
    expect(box.checked).toBe(false);
    await click(box);
    expect(h.patch).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/channels/facebook", { chosen: true });
    await flush();
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Post here: Facebook"]')!.checked).toBe(false);
    expect(container.querySelector('[role="alert"]')!.textContent).toBe("Peakhour could not save that.");
  });
});

describe("a refused decision", () => {
  const boom = () => Object.assign(new Error("Peakhour could not do that."), { code: "SERVER", status: 500 });

  it("Send back that fails keeps the post, shows the error, and keeps the typed note", async () => {
    const sent = row({ id: "i1", kind: "idea", origin: "sent", title: "Spice box story", madeBy: { label: "Sent by Meera", sentByName: "Meera" }, actions: ["approve", "snooze", "send_back"] });
    serve(queue([sent]));
    h.post.mockRejectedValue(boom());
    await mount();
    await chooseNotNow("Send back");
    await act(async () => setValue(document.querySelector<HTMLTextAreaElement>("#nok-note")!, "Needs the price."));
    await click(button(/^Send back$/));
    await flush();
    expect(text()).toContain("Spice box story");
    expect(container.querySelector('[role="group"][aria-label="Send back with a note"] [role="alert"]')!.textContent).toBe("Peakhour could not do that.");
    expect(document.querySelector<HTMLTextAreaElement>("#nok-note")!.value).toBe("Needs the price.");
  });

  it("Ask me tomorrow that fails keeps the post on the list with the error beside its controls", async () => {
    serve(queue([hamper]));
    h.post.mockRejectedValue(boom());
    await mount();
    await chooseNotNow("Ask me tomorrow");
    expect(container.querySelector('ul[aria-label="Waiting for your OK"]')!.textContent).toContain("Christmas hamper teaser");
    expect(container.querySelector('section[aria-label="Christmas hamper teaser"] [role="alert"]')!.textContent).toBe("Peakhour could not do that.");
  });

  it("two quick toggles: when the first fails while the second is still saving, only the first is put back", async () => {
    serve(queue([hamper]));
    let n = 0;
    let finish!: (r: unknown) => void;
    let refuse!: (e: unknown) => void;
    h.patch.mockImplementation(() => {
      n += 1;
      if (n === 1) return new Promise((_, rej) => { refuse = rej; });
      return new Promise((r) => { finish = r; });
    });
    await mount();
    await click(container.querySelector('input[aria-label="Post here: Facebook"]')!); // on: will be refused
    await click(container.querySelector('input[aria-label="Post here: Instagram"]')!); // off: queued behind it
    await act(async () => refuse(boom()));
    await flush();
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Post here: Facebook"]')!.checked).toBe(false);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Post here: Instagram"]')!.checked).toBe(false);
    const saved = { ...hamper, channels: [{ ...hamper.channels[0]!, chosen: false }, hamper.channels[1]!] };
    served = queue([saved]); // what the api now lists
    await act(async () => finish(saved));
    await flush();
    expect(h.patch).toHaveBeenCalledTimes(2);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Post here: Instagram"]')!.checked).toBe(false);
  });

  it("two quick edits to one channel that both fail put back what the server had, not the first edit", async () => {
    serve(queue([hamper]));
    const fails: Array<(e: unknown) => void> = [];
    h.patch.mockImplementation(() => new Promise((_, rej) => { fails.push(rej); }));
    await mount();
    const fb = () => container.querySelector<HTMLInputElement>('input[aria-label="Post here: Facebook"]')!;
    await click(fb()); // on
    await flush();
    await click(fb()); // off again, queued behind the first
    await flush();
    expect(fb().checked).toBe(false);
    await act(async () => fails[0]!(boom()));
    await flush();
    await act(async () => fails[1]!(boom()));
    await flush();
    expect(h.patch).toHaveBeenCalledTimes(2);
    expect(fb().checked).toBe(false); // the server never had it on
  });

  it("a list read that was already on its way does not overwrite a Post here change", async () => {
    serve(queue([hamper]));
    await mount();
    const oldList = queue([hamper]);
    let late!: (q: NeedsOkQueue) => void;
    let calls = 0;
    h.get.mockImplementation(async (path: string) => {
      if (path.endsWith("/queue")) {
        calls += 1;
        if (calls === 1) return new Promise<NeedsOkQueue>((r) => { late = r; });
        return new Promise<NeedsOkQueue>(() => {}); // the read that follows the save has not answered yet: only the cache can hold the change
      }
      if (path.endsWith("/removed")) return { items: [] };
      return {};
    });
    const turnedOn = { ...hamper, channels: [hamper.channels[0]!, { ...hamper.channels[1]!, chosen: true }] };
    let saved!: (r: unknown) => void;
    h.patch.mockImplementation(() => new Promise((r) => { saved = (v) => { served = queue([turnedOn]); r(v); }; }));
    const fb = () => container.querySelector<HTMLInputElement>('input[aria-label="Post here: Facebook"]')!;
    await act(async () => { void client.invalidateQueries({ queryKey: ["needs-ok", "queue"] }); });
    await click(fb());
    await flush();
    expect(fb().checked).toBe(true);
    await act(async () => late(oldList)); // the old read answers while the save is still on its way
    await flush();
    expect(fb().checked).toBe(true);
    await act(async () => saved(turnedOn));
    await flush();
    expect(fb().checked).toBe(true);
  });

  it("a decision refreshes Plan, the reuse-set page, Calendar and Home as well", async () => {
    serve(queue([hamper]));
    h.post.mockResolvedValue({ restoreUntil: "x" });
    const spy = vi.spyOn(client, "invalidateQueries");
    await mount();
    await chooseNotNow("Don’t post this");
    await click(button("Skip"));
    await flush();
    const keys = spy.mock.calls.map(([f]) => JSON.stringify((f as { queryKey: unknown }).queryKey));
    for (const k of ['["pipeline-ideas"]', '["repurposed-batch"]', '["scheduler:items"]', '["home","summary"]', '["needs-you"]']) expect(keys).toContain(k);
  });
});

describe("Edit in Create", () => {
  it("opens the batch's own draft; a news post has no draft, so it says so", async () => {
    serve(queue([hamper, pepper]));
    await mount();
    const link = () => [...container.querySelectorAll("a")].find((a) => /Create$/.test(a.textContent ?? "") && a.textContent !== "Open Create" || a.textContent === "Open Create" && a.closest("section"));
    expect(link()!.getAttribute("href")).toBe("/dashboard/content/create?batch=b1");
    expect(link()!.textContent).toBe("Edit in Create");
  });
  it("links a news post to Create with honest words", async () => {
    serve(queue([pepper]));
    await mount();
    const a = [...container.querySelectorAll("a")].find((x) => x.textContent === "Open Create" && x.closest("section"))!;
    expect(a.getAttribute("href")).toBe("/dashboard/content/create");
    expect(container.querySelector("section")!.textContent).toContain("Create does not open this one from here");
  });
});

describe("a channel with no time", () => {
  it("says Pick a time, not Time passed, and the Approve hint names the channel", async () => {
    const blank = row({ id: "b9", title: "No time yet", goesOutAt: null, channels: [channel({ channel: "instagram", name: "Instagram", at: null })] });
    serve(queue([blank]));
    await mount();
    const li = container.querySelector('li[data-channel="instagram"]')!;
    expect(li.textContent).toContain("Pick a time");
    expect(li.textContent).not.toContain("Time passed");
    expect(text()).toContain("Pick a time for Instagram.");
  });
});

describe("Automatic writing when connections could not be read", () => {
  it("says it could not check, and does not say no channel is connected", async () => {
    serve(queue([hamper]));
    h.autoWrite = { channels: [{ channel: "instagram", name: "Instagram", connected: false, mode: "ask", canSelf: true, connectionUnknown: true }] };
    await mount();
    expect(text()).toContain("Automatic writing: Could not check which channels are connected");
    expect(text()).not.toContain("No channel is connected yet");
    expect(text()).toContain("Could not check whether this is connected");
  });
});

describe("Not now", () => {
  it("Ask me tomorrow hides the post, says until when, and Undo calls unsnooze", async () => {
    serve(queue([hamper, pepper]));
    h.post.mockImplementation(async (p: string) => {
      served = queue([pepper]); // the api no longer lists a snoozed row
      return p.endsWith("/snooze") ? { snoozedUntil: "2099-12-02T03:30:00.000Z" } : hamper;
    });
    await mount();
    await chooseNotNow("Ask me tomorrow");
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/snooze");
    const toast = document.querySelector('[data-slot="needs-ok-toast"]')!;
    expect(toast.textContent).toContain("Hidden until Wed 2 Dec, 9:00 am.");
    expect(container.querySelector('ul[aria-label="Waiting for your OK"]')!.textContent).not.toContain("Christmas hamper teaser");
    await click(button("Undo"));
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/unsnooze");
  });

  it("a late Undo does not close a newer message", async () => {
    serve(queue([hamper, pepper]));
    let finish!: (v: unknown) => void;
    h.post.mockImplementation((p: string) => {
      if (p.endsWith("/unsnooze")) return new Promise((r) => { finish = r; });
      served = queue([pepper]);
      return Promise.resolve({ snoozedUntil: "2099-12-02T03:30:00.000Z" });
    });
    await mount();
    await chooseNotNow("Ask me tomorrow");
    await click(button("Undo")); // waits on the api
    served = queue([]);
    await chooseNotNow("Ask me tomorrow"); // the newer message
    const newer = document.querySelector('[data-slot="needs-ok-toast"]')!.textContent;
    expect(newer).toContain("Hidden until");
    await act(async () => finish({}));
    await flush();
    expect(document.querySelector('[data-slot="needs-ok-toast"]')?.textContent).toBe(newer);
  });

  it("Move to my drafts takes it off the list, links to Create, and Undo calls from-drafts", async () => {
    serve(queue([hamper]));
    h.post.mockImplementation(async (p: string) => (p.endsWith("/to-drafts") ? { href: "/dashboard/content/create?draft=b1" } : hamper));
    await mount();
    await chooseNotNow("Move to my drafts");
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/to-drafts");
    const toast = document.querySelector('[data-slot="needs-ok-toast"]')!;
    expect(toast.textContent).toContain("Moved to your drafts in Create. Nothing is scheduled.");
    expect(toast.querySelector("a")!.getAttribute("href")).toBe("/dashboard/content/create?draft=b1");
    await click(button("Undo"));
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/from-drafts");
  });

  it("Don't post this asks one optional question, sends the reason, and Undo restores", async () => {
    serve(queue([hamper]));
    h.post.mockResolvedValue({ restoreUntil: "2099-12-30T00:00:00.000Z" });
    await mount();
    await chooseNotNow("Don’t post this");
    expect(h.post).not.toHaveBeenCalled();
    expect(text()).toContain("What was wrong? It helps the next posts. Optional.");
    await click(button("Not our style"));
    await flush();
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/remove", { reason: "not_our_style" });
    expect(document.querySelector('[data-slot="needs-ok-toast"]')!.textContent).toContain("Peakhour will use your answer");
    await click(button("Undo"));
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/restore");
  });

  it("Don't post this can be skipped (no reason) and Back leaves the post alone", async () => {
    serve(queue([hamper]));
    h.post.mockResolvedValue({ restoreUntil: "x" });
    await mount();
    await chooseNotNow("Don’t post this");
    await click(button("Back"));
    expect(text()).not.toContain("What was wrong?");
    expect(h.post).not.toHaveBeenCalled();
    await chooseNotNow("Don’t post this");
    await click(button("Skip"));
    await flush();
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/b1/remove", {});
    expect(document.querySelector('[data-slot="needs-ok-toast"]')!.textContent).toContain("bring it back from Removed");
  });

  it("a row someone sent offers Ask me tomorrow and Send back, and Send back needs a note", async () => {
    const sent = row({ id: "i1", kind: "idea", origin: "sent", title: "Spice box story", madeBy: { label: "Sent by Meera", sentByName: "Meera" }, actions: ["approve", "snooze", "send_back"] });
    serve(queue([sent]));
    h.post.mockResolvedValue({ gone: true });
    await mount();
    await chooseNotNow("Send back");
    const send = button(/^Send back$/)!;
    expect(send.disabled).toBe(true);
    await act(async () => setValue(document.querySelector<HTMLTextAreaElement>("#nok-note")!, "Needs the price."));
    await click(button(/^Send back$/));
    await flush();
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/idea/i1/send-back", { note: "Needs the price." });
    expect(document.querySelector('[data-slot="needs-ok-toast"]')!.textContent).toContain("Sent back to Meera");
  });
});

describe("Removed in the last 30 days", () => {
  it("reads the list when opened and restores a post, saying where it went", async () => {
    serve(queue([hamper], { removed: 1 }), [{ kind: "batch", id: "r1", title: "New Year spice box teaser", removedAt: "2099-11-28T05:00:00.000Z", restoreUntil: "2099-12-28T05:00:00.000Z", reason: "wrong_timing", byName: "Tara" }]);
    h.post.mockResolvedValue({ state: "draft", href: "/dashboard/content/create?draft=r1" });
    await mount();
    expect(h.get.mock.calls.some(([p]) => String(p).endsWith("/removed"))).toBe(false);
    const details = byText("details", /Removed in the last 30 days/) as HTMLDetailsElement;
    await act(async () => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    await flush();
    expect(details.textContent).toContain("New Year spice box teaser");
    expect(details.textContent).toContain("Removed by Tara on Sat 28 Nov · Wrong timing · can be restored until Mon 28 Dec");
    await click(document.querySelector("button[aria-label='Restore New Year spice box teaser']")!);
    await flush();
    expect(h.post).toHaveBeenCalledWith("/v1/content/needs-ok/batch/r1/restore");
    expect(document.querySelector('[data-slot="needs-ok-toast"]')!.textContent).toContain("marked Past its date");
  });
});
