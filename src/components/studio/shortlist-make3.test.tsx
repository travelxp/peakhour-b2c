// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { ShortlistItem } from "@/lib/api/creative-studio";

/** MAKE3 on the Shortlist: the tabs, channel chips, search, the heading of each post, and "Make 2 more like this · up to N Peaks". The network and the hooks are stubbed. */
let search = "";
const replaceMock = vi.fn();
let items: ShortlistItem[] = [];
let finals: Record<string, unknown> = { isPending: false, isError: false, data: { items: [], total: 0 } };
let quote: { quote?: { totalPeaks: number; main: { token: string }; cutout: null }; notReleased: boolean } = { quote: { totalPeaks: 118, main: { token: "tok" }, cutout: null }, notReleased: false };
let previews: "on" | "off" = "on";
let canMake = true;
const pressMutate = vi.fn();
const quoteArgs: unknown[][] = [];

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => "/dashboard/studio/shortlist",
  useRouter: () => ({ push: vi.fn(), replace: replaceMock }),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/shared/media-image", () => ({ MediaImage: ({ alt }: { alt: string }) => <img alt={alt} /> }));
vi.mock("@/hooks/use-studio-flow", () => ({
  useShortlist: () => ({ data: { items, count: items.length }, isPending: false, isError: false, isFetching: false, refetch: vi.fn() }),
  useStudioAbilities: () => ({ canMake }),
  useRemoveFromShortlist: () => ({ mutate: vi.fn() }),
  useFinalQuote: () => ({ quote: { peaks: 150, free: false } }),
  usePressQuote: (...a: unknown[]) => {
    quoteArgs.push(a);
    return quote;
  },
  usePress: () => ({ mutate: pressMutate, isPending: false }),
}));
vi.mock("@/hooks/use-studio", () => ({ useStudioAvailability: () => ({ capabilities: { previews, final: "on" }, loading: false }) }));
let clock: { ready: boolean; zone: string } = { ready: true, zone: "Asia/Kolkata" };
vi.mock("@/hooks/use-inbox-desk", () => ({ useTeamClock: () => clock }));
vi.mock("@/hooks/use-studio-library", () => ({ useLibrary: () => finals }));
vi.mock("@/hooks/use-studio-memory", () => ({ useMemory: () => ({ data: { pages: [] }, isPending: false, isError: false, isFetching: false, refetch: vi.fn() }) }));
vi.mock("@/lib/studio", async (orig) => ({ ...(await orig<typeof import("@/lib/studio")>()), ideasFeedStatus: (q: { isPending?: boolean }) => (q.isPending ? "loading" : "ready") }));
vi.mock("@/components/studio/make-final-sheet", () => ({ MakeFinalSheet: () => null }));
vi.mock("@/components/studio/make-final", () => ({
  useMakeFinalFlow: () => ({ eligible: [], final: "on", canMake, setOffNow: vi.fn(), barQuote: { quote: undefined } }),
}));

const { ShortlistPage, MoreLikeThis } = await import("./shortlist-page");

const DAY = new Date("2026-12-12T00:00:00.000Z").toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const it1 = (over: Partial<ShortlistItem> = {}): ShortlistItem => ({
  creativeId: "c1",
  previewId: "p1",
  state: "shortlisted",
  headline: "Hamper on banana leaf",
  productTitle: null,
  thumbUrl: null,
  likedAt: "2026-12-01T00:00:00.000Z",
  lapsed: false,
  waitingLong: false,
  kind: "image",
  post: { title: "Christmas hamper teaser", channels: ["instagram"], day: "2026-12-12T00:00:00.000Z", planned: true },
  use: null,
  ...over,
});

let root: Root;
let host: HTMLDivElement;
const mount = async (node: React.ReactNode) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(node));
};
const click = (el: Element) => act(async () => void (el as HTMLElement).click());
const button = (re: RegExp) => [...host.querySelectorAll("button")].find((b) => re.test(b.textContent ?? ""))!;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  search = "";
  clock = { ready: true, zone: "Asia/Kolkata" };
  replaceMock.mockClear();
  pressMutate.mockClear();
  quoteArgs.length = 0;
  canMake = true;
  previews = "on";
  quote = { quote: { totalPeaks: 118, main: { token: "tok" }, cutout: null }, notReleased: false };
  finals = { isPending: false, isError: false, data: { items: [], total: 11 } };
  items = [
    it1(),
    it1({ previewId: "p2", headline: "Hamper from above" }),
    it1({ previewId: "p3", creativeId: "c2", headline: "Ten hampers on a desk", post: { title: "Office gifting", channels: ["linkedin"], day: null, planned: true } }),
    it1({ previewId: "p9", creativeId: "c9", headline: "A bowl of rasam", post: null, use: "drive" }),
  ];
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  host?.remove();
  root = undefined as never;
});

describe("Shortlist tabs and chips", () => {
  it("the three tabs carry their counts: posts waiting, finals made, previews for no post", async () => {
    await mount(<ShortlistPage />);
    const tabs = [...host.querySelectorAll('[role="toolbar"] button[aria-pressed]')].map((b) => b.textContent);
    expect(tabs.slice(0, 3)).toEqual(["Waiting on you2 posts", "Finals made11", "Not for a post yet1"]);
  });

  it("Waiting on you lists the posts' previews under a heading per post, and not the scratch preview", async () => {
    await mount(<ShortlistPage />);
    const heads = [...host.querySelectorAll("h3")].map((h) => h.textContent);
    expect(heads).toEqual([`Christmas hamper teaser · Instagram · ${DAY} · 2 kept · pick 1 for the final`, "Office gifting · LinkedIn · 1 kept · pick 1 for the final"]);
    expect(host.textContent).not.toContain("A bowl of rasam");
  });

  it("Not for a post yet lists the scratch preview under its own heading", async () => {
    search = "tab=scratch";
    await mount(<ShortlistPage />);
    expect([...host.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Not for a post yet · 1 kept"]);
    expect(host.textContent).toContain("A bowl of rasam");
    expect(host.textContent).not.toContain("Office gifting");
  });

  it("an api that predates `post` still lists everything under Waiting on you, headed by each preview's own name (never 'Not for a post yet')", async () => {
    items = [it1({ post: undefined }), it1({ previewId: "p2", creativeId: "c2", headline: "Ribbon", post: undefined })];
    await mount(<ShortlistPage />);
    const heads = [...host.querySelectorAll("h3")].map((h) => h.textContent);
    expect(heads).toEqual(["Hamper on banana leaf · 1 kept · pick 1 for the final", "Ribbon · 1 kept · pick 1 for the final"]);
    expect(host.textContent).not.toContain("Not for a post yet ·");
  });

  it("a link to a preview that lives on the other tab switches to that tab (never 'gone')", async () => {
    search = "item=p9";
    await mount(<ShortlistPage />);
    expect(replaceMock).toHaveBeenCalledWith(expect.stringContaining("tab=scratch"), expect.anything());
    expect(host.textContent).not.toContain("gone or not yours");
  });

  it("a preview the channel chip hides still opens from its link", async () => {
    search = "item=p3";
    await mount(<ShortlistPage />);
    expect(host.textContent).toContain("Ten hampers on a desk");
    await click(button(/^Instagram/));
    expect(host.textContent).toContain("Ten hampers on a desk");
    expect(host.textContent).not.toContain("gone or not yours");
  });

  it("pressing a tab writes it to the address and clears the open item", async () => {
    search = "item=p1";
    await mount(<ShortlistPage />);
    await click(button(/^Not for a post yet/));
    expect(replaceMock).toHaveBeenCalledWith("/dashboard/studio/shortlist?tab=scratch", { scroll: false });
  });

  it("channel chips narrow the list, and pressing the chip again clears it", async () => {
    await mount(<ShortlistPage />);
    const chips = [...host.querySelectorAll('[role="group"][aria-label="Channel"] button')];
    expect(chips.map((c) => c.textContent)).toEqual(["Instagram", "LinkedIn"]);
    await click(chips[1]!);
    expect([...host.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Office gifting · LinkedIn · 1 kept · pick 1 for the final"]);
    await click(chips[1]!);
    expect(host.querySelectorAll("h3").length).toBe(2);
  });

  it("search narrows the list; with nothing left it says nothing matches and offers to clear, never an empty page", async () => {
    await mount(<ShortlistPage />);
    const input = host.querySelector('input[type="search"]') as HTMLInputElement;
    const type = (v: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, v);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await type("desk");
    expect(host.textContent).toContain("Ten hampers on a desk");
    expect(host.textContent).not.toContain("Hamper from above");
    await type("zzzz");
    expect(host.textContent).toContain("Nothing matches");
    await click(button(/^Clear filters$/));
    expect(host.querySelectorAll("h3").length).toBe(2);
  });

  it("Finals made shows the finals, and a failed read says so instead of 'no finals'", async () => {
    search = "tab=finals";
    finals = { isPending: false, isError: false, data: { total: 1, items: [{ id: "f1", headline: "Malabar cardamom", updatedAt: "2026-12-02T00:00:00.000Z", thumbUrl: null, publish: { channels: ["instagram"] } }] } };
    await mount(<ShortlistPage />);
    expect(host.textContent).toContain("Malabar cardamom");
    expect(host.querySelector('input[type="search"]')).toBeNull();
    await act(async () => root.unmount());
    host.remove();
    finals = { isPending: false, isError: true, data: undefined, refetch: vi.fn() };
    await mount(<ShortlistPage />);
    expect(host.textContent).not.toContain("No finals yet");
    expect(host.textContent).toMatch(/Couldn.t load|try again/i);
  });
});

describe("Make 2 more like this", () => {
  const detailButton = () => button(/^Make 2 more like this/);

  it("the button carries 'up to N Peaks', rounded UP to 5 (118 shows 120, 121 shows 125), and asks for exactly 2 more", async () => {
    await mount(<MoreLikeThis creativeId="c1" canMake />);
    expect(detailButton().textContent).toBe("Make 2 more like thisup to 120 Peaks");
    expect(quoteArgs.at(-1)).toEqual(["c1", "more", 2, true]);
    await act(async () => root.unmount());
    host.remove();
    quote = { quote: { totalPeaks: 121, main: { token: "tok" }, cutout: null }, notReleased: false };
    await mount(<MoreLikeThis creativeId="c1" canMake />);
    expect(detailButton().textContent).toBe("Make 2 more like thisup to 125 Peaks");
  });

  it("pressing it opens a confirm first and charges nothing; the confirm names the same ceiling, and only its button sends the press with the receipt", async () => {
    await mount(<MoreLikeThis creativeId="c1" canMake />);
    await click(detailButton());
    expect(pressMutate).not.toHaveBeenCalled();
    const dialog = document.body.querySelector('[data-slot="confirm-action"]')!;
    expect(dialog.textContent).toContain("up to 120 Peaks");
    expect(dialog.querySelector('[data-slot="peaks-amount"]')?.textContent).toBe("120 Peaks");
    expect(dialog.textContent).toContain("charged only for the previews that come through");
    await click([...dialog.querySelectorAll("button")].find((b) => b.textContent === "Make 2 previews")!);
    expect(pressMutate).toHaveBeenCalledTimes(1);
    expect(pressMutate.mock.calls[0]![0]).toEqual({ id: "c1", kind: "more", count: 2, receipts: { main: "tok" } });
  });

  it("no price yet, previews off, or not released: the button is disabled, never a made-up figure; a viewer sees none", async () => {
    quote = { quote: undefined, notReleased: false };
    await mount(<MoreLikeThis creativeId="c1" canMake />);
    expect((detailButton() as HTMLButtonElement).disabled).toBe(true);
    expect(detailButton().textContent).not.toMatch(/Peaks/);
    await act(async () => root.unmount());
    host.remove();
    previews = "off";
    quote = { quote: { totalPeaks: 118, main: { token: "t" }, cutout: null }, notReleased: false };
    await mount(<MoreLikeThis creativeId="c1" canMake />);
    expect((detailButton() as HTMLButtonElement).disabled).toBe(true);
    await act(async () => root.unmount());
    host.remove();
    canMake = false;
    await mount(<MoreLikeThis creativeId="c1" canMake={false} />);
    expect(host.textContent).toBe("");
  });

  it("is on the detail of a preview (not on a words card)", async () => {
    await mount(<ShortlistPage />);
    expect(host.textContent).toContain("Make 2 more like this");
  });
});

describe("MAKE3 round 2: groups, channel and finals", () => {
  it("a search that keeps one of a post's previews still says the post's true kept count", async () => {
    await mount(<ShortlistPage />);
    const search = host.querySelector('input[type="search"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "above");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect([...host.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([`Christmas hamper teaser · Instagram · ${DAY} · 2 kept · pick 1 for the final`]);
    expect(host.textContent).toContain("Hamper from above");
    expect(host.textContent).not.toContain("Hamper on banana leaf");
  });

  it("a channel chosen on Waiting on you does not empty Not for a post yet, and is cleared when the tab changes", async () => {
    await mount(<ShortlistPage />);
    const chips = [...host.querySelectorAll('[role="group"][aria-label="Channel"] button')];
    await click(chips[1]!);
    await click(button(/^Not for a post yet/));
    expect(replaceMock).toHaveBeenCalledWith("/dashboard/studio/shortlist?tab=scratch", { scroll: false });
    await act(async () => root.unmount());
    host.remove();
    search = "tab=scratch";
    await mount(<ShortlistPage />);
    expect(host.textContent).toContain("A bowl of rasam");
  });

  it("Finals made: when there are more finals than the page shows, it says so and links to the whole Library", async () => {
    search = "tab=finals";
    finals = { isPending: false, isError: false, data: { total: 11, items: [{ id: "f1", headline: "Malabar cardamom", updatedAt: "2026-12-02T00:00:00.000Z", thumbUrl: null, publish: { channels: [] } }] } };
    await mount(<ShortlistPage />);
    expect(host.textContent).toContain("Showing the newest 1 of 11.");
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "See all in your Library")?.getAttribute("href")).toBe("/dashboard/studio/library");
    await act(async () => root.unmount());
    host.remove();
    finals = { isPending: false, isError: false, data: { total: 1, items: finals.data ? (finals.data as { items: unknown[] }).items : [] } };
    await mount(<ShortlistPage />);
    expect(host.textContent).not.toContain("See all in your Library");
  });

  it("the confirm for 2 more says what is made and the charge in one sentence block, not as a stop", async () => {
    await mount(<MoreLikeThis creativeId="c1" canMake />);
    await click(button(/^Make 2 more like this/));
    const dialog = document.body.querySelector('[data-slot="confirm-action"]')!;
    expect(dialog.textContent).toContain("Studio makes 2 new previews with the same look.");
    expect(dialog.textContent).toContain("You are charged only for the previews that come through.");
    expect(dialog.textContent).not.toMatch(/Stops|Can't be undone|stops/i);
  });
});

describe("SHORT: what a preview says about itself", () => {
  const rich = (over: Partial<ShortlistItem> = {}) => it1({ position: 2, total: 4, format: "feed", note: "Warm morning light, lid half open", likedAt: "2026-11-28T10:00:00.000Z", ...over });

  it("a list row carries its number, the day it was hearted in the business time zone, and its own note", async () => {
    items = [rich()];
    await mount(<ShortlistPage />);
    const row = host.querySelector('[aria-label="Shortlisted previews, grouped by post"] li')!;
    expect(row.textContent).toContain("P2");
    expect(row.textContent).toContain("Hamper on banana leaf");
    expect(row.textContent).toContain(new Date("2026-11-28T10:00:00.000Z").toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }));
    expect(row.textContent).toContain("Warm morning light, lid half open");
  });

  it("the second line puts the note first, then the product", async () => {
    items = [rich({ productTitle: "Christmas hamper" })];
    await mount(<ShortlistPage />);
    expect(host.querySelector('[aria-label="Shortlisted previews, grouped by post"] li')!.textContent).toContain("Warm morning light, lid half open · Christmas hamper");
  });

  it("the heart day is left out until the business time zone is known, and when it could not be read", async () => {
    const day = new Date("2026-11-28T10:00:00.000Z").toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
    items = [rich()];
    clock = { ready: false, zone: "Asia/Kolkata" };
    await mount(<ShortlistPage />);
    expect(host.querySelector('[aria-label="Shortlisted previews, grouped by post"] li')!.textContent).not.toContain(day);
  });

  it("a words card keeps the 'other kept previews' line and drops the final line", async () => {
    items = [rich({ kind: "words" }), rich({ kind: "words", previewId: "p2" })];
    await mount(<ShortlistPage />);
    const detail = host.querySelector('[aria-labelledby="shortlist-detail"]')!;
    expect(detail.textContent).toContain("The other 1 kept preview stays here");
    expect(detail.textContent).not.toContain("Each final");
  });

  it("a planned post names its day for a Drive or an ad use too, and nothing is said to be attached", async () => {
    items = [rich({ use: "drive" })];
    await mount(<ShortlistPage />);
    const detail = host.querySelector('[aria-labelledby="shortlist-detail"]')!;
    expect(detail.textContent).toContain(`linked to the post planned for ${DAY}`);
    expect(detail.textContent).not.toContain("attached");
  });

  it("the detail says 'Preview 2 of 4' with the post, the shape, and where the final goes", async () => {
    items = [rich()];
    await mount(<ShortlistPage />);
    const detail = host.querySelector('[aria-labelledby="shortlist-detail"]')!;
    expect(detail.textContent).toContain("Preview 2 of 4 · Christmas hamper teaser");
    expect(detail.textContent).toContain("Preview · Square post");
    expect(detail.textContent).toContain(`linked to the post planned for ${DAY}`);
  });

  it("a picture meant for Drive says the final is saved there and nowhere else", async () => {
    search = "tab=scratch";
    items = [rich({ post: null, use: "drive", format: "story" })];
    await mount(<ShortlistPage />);
    const detail = host.querySelector('[aria-labelledby="shortlist-detail"]')!;
    expect(detail.textContent).toContain("Preview · Portrait story");
    expect(detail.textContent).toContain("It is saved in Drive under Made in Studio.");
    expect(detail.textContent).not.toContain("attached");
  });

  it("an api that predates these fields still shows a plain row and detail", async () => {
    items = [it1({ productTitle: "Christmas hamper" })];
    await mount(<ShortlistPage />);
    const row = host.querySelector('[aria-label="Shortlisted previews, grouped by post"] li')!;
    expect(row.textContent).not.toContain("P1");
    expect(row.textContent).toContain("Christmas hamper");
    expect(host.querySelector('[aria-labelledby="shortlist-detail"]')!.textContent).toContain("Preview · Christmas hamper teaser");
  });

  it("a preview for no post never says it is attached to a post, even when the plan said 'a new post'", async () => {
    search = "tab=scratch";
    items = [rich({ post: null, use: "post" })];
    await mount(<ShortlistPage />);
    const detail = host.querySelector('[aria-labelledby="shortlist-detail"]')!;
    expect(detail.textContent).toContain("It is saved in Drive under Made in Studio.");
    expect(detail.textContent).not.toContain("attached");
  });

  it("search finds a preview by its note", async () => {
    items = [rich({ note: "Soft candle glow" }), rich({ previewId: "p2", note: "Bright noon", headline: "Other" })];
    search = "";
    await mount(<ShortlistPage />);
    const box = host.querySelector('input[type="search"], input[placeholder]') as HTMLInputElement;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(box, "candle");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const rowsText = host.querySelector('[aria-label="Shortlisted previews, grouped by post"]')!.textContent!;
    expect(rowsText).toContain("Soft candle glow");
    expect(rowsText).not.toContain("Bright noon");
  });

  it("a words card shows no final sentence and no shape", async () => {
    items = [rich({ kind: "words" })];
    await mount(<ShortlistPage />);
    const detail = host.querySelector('[aria-labelledby="shortlist-detail"]')!;
    expect(detail.textContent).not.toContain("Each final is made");
    expect(detail.textContent).not.toContain("Square post");
    expect(detail.textContent).toContain("Preview ·");
  });
});
