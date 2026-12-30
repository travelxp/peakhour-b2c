// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect, useState } from "react";
import { onlineManager, QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { FINALS_LIMIT_MS, holdOnItsWay, isOnItsWay } from "@/lib/studio-on-the-way";
import { ApiError } from "@/lib/api";

/** A designed ad met outside the simple Make page: making it final from the Shortlist or the creative page, and the creative page's change panel. */

const calls: Array<{ method: string; path: string; body?: unknown; headers?: Record<string, string> }> = [];
type Obj = Record<string, unknown>;
let view: Obj;
let refuse: Error | null = null;
let tweakFails = false;
/** Holds the answer to a tweak until the test lets it go. */
let holdTweak: Promise<void> | null = null;
/** The read of the creative does not come through. */
let readFails = false;
/** Holds the answer to a press for finals until the test lets it go. */
let holdFinals: Promise<void> | null = null;
/** What the next press for finals answers, when it is not the usual. */
let finalsAnswer: Obj | null = null;
const toasts = vi.hoisted(() => ({ plain: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign((t: string) => toasts.plain(t), { success: toasts.success, error: toasts.error }) }));
/** What is waiting on the Shortlist. */
let waiting: Obj[] = [];
/** Creatives that are not there any more: a read of one is a 404, and its ads leave the Shortlist. */
let deleted: string[] = [];
const shortItem = { creativeId: "c1", previewId: "v1", state: "shortlisted", kind: "image" as const, format: "feed" as const, headline: "H", productTitle: null, thumbUrl: null, likedAt: null, lapsed: false, waitingLong: false, ad: { needsReset: true } };
const batch = { id: "b1", status: "ready", quote: null, products: 1, done: 1, failedProducts: 0, creatives: ["c1"], previews: [{ id: "v1", creativeId: "c1", state: "shortlisted", liked: true, index: 0, thumbUrl: null, productTitle: "Hamper", headline: "H", lapsed: false, ad: { needsReset: true } }] };

/** What the api holds of these ads now: hearted unless said otherwise. */
const looks = (...ads: Array<[string, boolean, Obj?]>): Obj => ({ id: "c1", previews: ads.map(([id, needsReset, over]) => ({ id, state: "shortlisted", liked: true, layoutVersion: 1, ad: { stage: "done", needsReset }, ...over })) });

async function route(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<unknown> {
  calls.push({ method, path, body, headers });
  const [p, qs] = path.split("?") as [string, string?];
  const q = new URLSearchParams(qs);
  if (p === "/v1/creative/studio/availability") return { capabilities: { previews: "on", final: "on" }, designedAds: "on", settings: {} };
  if (deleted.some((id) => p === `/v1/creative/${id}`)) {
    waiting = waiting.filter((i) => p !== `/v1/creative/${i.creativeId}`);
    throw new ApiError("NOT_FOUND", "Not found", 404);
  }
  if (p === "/v1/creative/c1") {
    if (readFails) throw new ApiError("SERVER", "boom", 500);
    return view;
  }
  if (/\/tweak$/.test(p) && holdTweak) await holdTweak;
  // As the api answers: the look it left, so what was done counts as saved.
  if (/\/tweak$/.test(p) && holdTweak) return { layoutVersion: 2, lapsed: false, approval: { lookApproved: false }, preview: { id: "v1", layoutVersion: 2, state: "shortlisted", liked: true, ad: { stage: "done", needsReset: false } } };
  if (/\/tweak$/.test(p) && tweakFails) throw new ApiError("SERVER", "boom", 500);
  if (p === "/v1/creative/c1/quote") return { main: { action: q.get("kind"), peaks: 190, token: `q-${q.get("kind")}`, expiresAt: Date.now() + 900_000 }, cutout: null, totalPeaks: 190 };
  if (p === "/v1/peaks/quote") return { action: "creative.make_final", peaks: 400 * Number(q.get("units") ?? 1), units: Number(q.get("units") ?? 1), token: "final", expiresAt: Date.now() + 900_000, free: false };
  if (p === "/v1/creative/shortlist") return { items: waiting, count: waiting.length };
  if (p === "/v1/creative/batches/b1") return batch;
  if (p === "/v1/creative/finals" && holdFinals) await holdFinals;
  if (p === "/v1/creative/finals" && refuse) {
    const no = refuse;
    refuse = null;
    throw no;
  }
  if (p === "/v1/creative/finals" && finalsAnswer) return finalsAnswer;
  if (p === "/v1/creative/finals") return { jobId: "f", jobIds: ["f"], finals: [], opening: [{ creativeId: "c1", previewId: "v1", jobId: "f" }] };
  if (p === "/v1/dashboard/credits") return { remaining: 5000, unlimited: false, state: "active" };
  return {};
}

vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<object>()),
  getCsrfToken: async () => "csrf",
  api: {
    get: (p: string, params?: Record<string, string>) => route("GET", params ? `${p}?${new URLSearchParams(params)}` : p),
    post: (p: string, body?: unknown, headers?: Record<string, string>) => route("POST", p, body, headers),
    patch: (p: string, body?: unknown) => route("PATCH", p, body),
    put: (p: string, body?: unknown) => route("PUT", p, body),
    delete: (p: string) => route("DELETE", p),
  },
}));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ isAuthenticated: true, isLoading: false, user: { _id: "u1" }, org: { _id: "o1" }, business: { _id: "b1", name: "B" }, orgs: [{ _id: "o1", role: "editor" }] }),
  useOptionalAuth: () => null,
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/dashboard/studio/c/c1", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const { MakeFinalBar } = await import("./make-final");
const { MakeFinalSheet } = await import("./make-final-sheet");
const { FLOW_KEYS } = await import("@/hooks/use-studio-flow");
const { CreativeWorkspace } = await import("./creative-workspace");
const { studioRefusal } = await import("@/lib/studio-flow");
const { editorFor } = await import("@/hooks/use-ad-edits");
const { ShortlistPage, ShortlistHeaderActions } = await import("./shortlist-page");
const { BatchScreen } = await import("./batch-grid");

let root: Root;
let host: HTMLDivElement;
const tick = async (n = 25) => {
  for (let i = 0; i < n; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
const mount = async (node: React.ReactNode, client?: QueryClient) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  client ??= new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>));
  await tick();
};
const text = () => document.body.textContent ?? "";
const button = (name: RegExp) => [...document.body.querySelectorAll<HTMLButtonElement>("button")].find((b) => name.test(b.textContent ?? ""));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as never;
  calls.length = 0;
  tweakFails = false;
  holdTweak = null;
  readFails = false;
  holdFinals = null;
  finalsAnswer = null;
  refuse = null;
  Object.values(toasts).forEach((t) => t.mockClear());
  waiting = [shortItem];
  deleted = [];
  view = looks(["v1", true]);
});
afterEach(async () => {
  onlineManager.setOnline(true);
  await act(async () => root.unmount());
  host.remove();
});

// Whole sheets are mounted and pressed: on a loaded machine a test passes 5 s, and one that times out fails those after it.
vi.setConfig({ testTimeout: 20_000 });

describe("making a designed ad final away from Make", () => {
  it("shows the price with the words set again, and sends both receipts", async () => {
    const item = { creativeId: "c1", previewId: "v1", state: "shortlisted" as const, headline: "H", productTitle: null, thumbUrl: null, likedAt: null, lapsed: false, waitingLong: false, ad: { needsReset: true } };
    await mount(<MakeFinalSheet open onOpenChange={() => {}} items={[item]} onNotReleased={() => {}} />);
    expect(text()).toContain("Includes setting your words in a real font.");
    const confirm = button(/590 Peaks/)!;
    expect(confirm).toBeTruthy();
    await act(async () => confirm.click());
    await tick();
    const made = calls.find((c) => c.method === "POST" && c.path === "/v1/creative/finals")!;
    expect(made.headers!["x-peaks-quote"]).toBe("final");
    expect(made.headers!["x-peaks-quote-words"]).toBe("q-open_words");
  });
});

describe("an ad whose words did not fit", () => {
  it("is not priced for setting them again", async () => {
    const item = { creativeId: "c1", previewId: "v1", state: "shortlisted" as const, headline: "H", productTitle: null, thumbUrl: null, likedAt: null, lapsed: false, waitingLong: false, ad: { needsReset: true, finalRefused: { code: "AD_WORDS_TOO_LONG", message: "Shorten them." } } };
    await mount(<MakeFinalSheet open onOpenChange={() => {}} items={[item]} onNotReleased={() => {}} />);
    expect(button(/400 Peaks/)).toBeTruthy();
    expect(text()).not.toContain("590");
    expect(text()).not.toContain("Includes setting your words in a real font.");
  });
});

describe("the creative page with a designed ad", () => {
  it("has no classic change controls, only the way to its Edit screen", async () => {
    view = {
      id: "c1",
      kind: "image",
      status: "previews_ready",
      brief: { productIds: ["p1"], count: 4, format: "feed", style: "ad" },
      approval: { lookApproved: false },
      palette: [],
      languages: ["en"],
      previews: [{ id: "v1", index: 0, state: "ready", imageUrl: "https://x/1.jpg", thumbUrl: "https://x/1t.jpg", headline: "H", offer: null, cta: null, productId: "p1", productTitle: "Hamper", layoutVersion: 1, liked: false, canUndo: false, wordingOptions: [], chosenOption: 0, safety: null, lapsedBecause: null, productCrop: null, headlineBackdrop: null, ad: { stage: "done", needsReset: false } }],
      earlier: [],
      finals: [],
      versions: [],
      jobs: [],
      safetySummary: { dropped: 0, notes: [] },
      lastPress: null,
    };
    await mount(<CreativeWorkspace id="c1" />);
    expect([...document.body.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain("/dashboard/studio?edit=c1&ad=v1");
    expect(document.body.querySelector('[data-slot="studio-tweak"]')).toBeNull();
    expect(document.body.querySelector("details#studio-change-preview")).toBeNull();
  });
});

describe("every price of a designed ad holds its words", () => {
  const aView = () => ({
    id: "c1",
    kind: "image",
    status: "previews_ready",
    brief: { productIds: ["p1"], count: 4, format: "feed", style: "ad" },
    approval: { lookApproved: false },
    palette: [],
    languages: ["en"],
    previews: [{ id: "v1", index: 0, state: "ready", imageUrl: "https://x/1.jpg", thumbUrl: "https://x/1t.jpg", headline: "H", offer: null, cta: null, productId: "p1", productTitle: "Hamper", layoutVersion: 1, liked: false, canUndo: false, wordingOptions: [], chosenOption: 0, safety: null, lapsedBecause: null, productCrop: null, headlineBackdrop: null, ad: { stage: "done", needsReset: true } }],
    earlier: [],
    finals: [],
    versions: [],
    jobs: [],
    safetySummary: { dropped: 0, notes: [] },
    lastPress: null,
  });

  it("on the creative page", async () => {
    view = aView();
    await mount(<CreativeWorkspace id="c1" />);
    expect(text()).toContain("590");
  });

  it("on a Shortlist item", async () => {
    await mount(<ShortlistPage />);
    const make = [...document.body.querySelectorAll("button")].filter((b) => /^Make final/.test(b.textContent ?? ""));
    expect(make.length).toBeGreaterThan(0);
    for (const b of make) expect(b.textContent).toContain("590");
  });

  it("on a batch", async () => {
    await mount(<BatchScreen id="b1" />);
    expect(button(/Make 1 final/)!.textContent).toContain("590");
  });

  it("offers as many as the balance covers, counting each one's own price and taking those without words first", async () => {
    const of = (previewId: string, needsReset: boolean) => ({ ...shortItem, previewId, state: "shortlisted" as const, ad: { needsReset } });
    refuse = new ApiError("CREDITS_EXHAUSTED", "out", 402, undefined, { needed: 1390, remaining: 850 });
    view = looks(["v1", true], ["v2", false], ["v3", false]);
    await mount(<MakeFinalSheet open onOpenChange={() => {}} items={[of("v1", true), of("v2", false), of("v3", false)]} onNotReleased={() => {}} />);
    await act(async () => button(/1,390 Peaks/)!.click());
    await tick();
    await act(async () => button(/Make 2 finals instead/)!.click());
    await tick();
    await act(async () => button(/800 Peaks/)!.click());
    await tick();
    const last = calls.filter((c) => c.path === "/v1/creative/finals").at(-1)!;
    expect((last.body as { items: Obj[] }).items.map((i) => i.previewId)).toEqual(["v2", "v3"]);
    expect(last.headers!["x-peaks-quote-words"]).toBeUndefined();
  });
});

describe("what a refused designed-ad change says", () => {
  it.each(["NOT_FOR_DESIGNED", "NOT_OPEN", "ALREADY_OPEN", "NO_PRODUCT", "OPEN_FAILED", "NOT_DESIGNED", "AVOIDED_WORD", "CLAIM_NOT_ALLOWED", "AD_WORDS_TOO_LONG", "FINAL_EXISTS", "FINAL_BLOCKED", "FINAL_FAILED"])("%s: the api's own sentence", (code) => {
    expect(studioRefusal(new ApiError(code, "Plain words.", 422)).text).toBe("Plain words.");
  });
});

describe("an ad with a change that was not saved", () => {
  it("is not made final from here: it is named, with its Edit screen", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    tweakFails = true;
    editorFor(client, "c1", "v1").move("headline", 0.2, 0.2);
    const item = { creativeId: "c1", previewId: "v1", state: "shortlisted" as const, headline: "H", productTitle: null, thumbUrl: null, likedAt: null, lapsed: false, waitingLong: false, ad: { needsReset: false } };
    await mount(<MakeFinalSheet open onOpenChange={() => {}} items={[item]} onNotReleased={() => {}} />, client);
    await act(async () => button(/400 Peaks/)!.click());
    await tick(60);
    expect(calls.some((c) => c.path === "/v1/creative/finals")).toBe(false);
    expect(text()).toContain("A change on H wasn’t saved. Check it, then press again.");
    expect([...document.body.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain("/dashboard/studio?edit=c1&ad=v1");
  });
});

const item = (over: Obj = {}) => ({ ...shortItem, state: "shortlisted" as const, ad: { needsReset: false }, ...over });
const finalsSent = () => calls.filter((c) => c.path === "/v1/creative/finals");
const sheet = (props: Partial<React.ComponentProps<typeof MakeFinalSheet>> = {}) => <MakeFinalSheet open onOpenChange={() => {}} items={[item()]} onNotReleased={() => {}} {...props} />;

describe("the looks are read again before anything is bought", () => {
  beforeEach(() => {
    view = looks(["v1", false]);
  });
  const pressIt = async () => {
    await mount(sheet());
    await act(async () => button(/400 Peaks/)!.click());
    await tick(60);
  };

  it("buys when nothing changed", async () => {
    await pressIt();
    expect(finalsSent()).toHaveLength(1);
  });

  it("stops and names an ad whose heart lapsed", async () => {
    view = looks(["v1", false, { state: "ready", liked: false }]);
    await pressIt();
    expect(finalsSent()).toHaveLength(0);
    expect(text()).toContain("H: Tap the heart on a preview to approve its look first.");
  });

  it("stops and names an ad that is no longer waiting", async () => {
    view = looks(["v1", false, { state: "rendering" }]);
    await pressIt();
    expect(finalsSent()).toHaveLength(0);
    expect(text()).toContain("H: This was just changed by someone else. Showing the latest.");
  });

  it("stops and gives an ad's own reason when its words no longer fit", async () => {
    view = looks(["v1", true, { ad: { needsReset: true, finalRefused: { code: "AD_WORDS_TOO_LONG", message: "Shorten them." } } }]);
    await pressIt();
    expect(finalsSent()).toHaveLength(0);
    expect(text()).toContain("H: Shorten them.");
  });

  it("asks for a new press when what the price is for changed", async () => {
    view = looks(["v1", true]);
    await pressIt();
    expect(finalsSent()).toHaveLength(0);
    expect(text()).toContain("The price changed. Check the new price, then press again.");
  });

  it("says it could not be done, with Try again, when the read fails", async () => {
    readFails = true;
    await pressIt();
    expect(finalsSent()).toHaveLength(0);
    expect(button(/^Try again$/)).toBeTruthy();
    readFails = false;
    await act(async () => button(/^Try again$/)!.click());
    await tick(60);
    expect(finalsSent()).toHaveLength(1);
  });

  it("says it could not be done when saving the edits throws", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const spy = vi.spyOn(editorFor(client, "c1", "v1"), "flush").mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"));
    await mount(sheet(), client);
    await act(async () => button(/400 Peaks/)!.click());
    await tick(60);
    expect(finalsSent()).toHaveLength(0);
    expect(button(/^Try again$/)).toBeTruthy();
    spy.mockRestore();
  });

  it("asks nothing more for a picture that is not a designed ad", async () => {
    await mount(sheet({ items: [item({ ad: null })] }));
    await act(async () => button(/400 Peaks/)!.click());
    await tick(60);
    expect(calls.some((c) => c.path === "/v1/creative/c1")).toBe(false);
    expect(finalsSent()).toHaveLength(1);
  });
});

describe("a press the merchant took back", () => {
  let shut = 0;
  let setOpen: (o: boolean) => void = () => {};
  function Held() {
    const [open, set] = useState(true);
    setOpen = set;
    return sheet({ open, onOpenChange: (o) => (o || shut++, set(o)) });
  }
  /** Pressed while a change is still being saved. */
  const pressSlowly = async () => {
    view = looks(["v1", false]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let go = () => {};
    holdTweak = new Promise<void>((r) => (go = r));
    editorFor(client, "c1", "v1").move("headline", 0.2, 0.2);
    shut = 0;
    await mount(<Held />, client);
    await act(async () => button(/400 Peaks/)!.click());
    await tick();
    return async () => {
      await act(async () => go());
      await tick(60);
    };
  };

  it("by Cancel: nothing is bought", async () => {
    const go = await pressSlowly();
    await act(async () => button(/^Cancel$/)!.click());
    await go();
    expect(finalsSent()).toHaveLength(0);
  });

  it("by closing and opening it again: nothing is bought, and it can be pressed", async () => {
    const go = await pressSlowly();
    await act(async () => setOpen(false));
    await act(async () => setOpen(true));
    await tick();
    expect(button(/400 Peaks/)!.disabled).toBe(false);
    await go();
    expect(finalsSent()).toHaveLength(0);
  });

  it("by leaving the page: nothing is bought", async () => {
    const go = await pressSlowly();
    await act(async () => root.unmount());
    await go();
    expect(finalsSent()).toHaveLength(0);
  });
});

describe("the way to the ad that stopped a press", () => {
  it("closes the sheet", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    tweakFails = true;
    editorFor(client, "c1", "v1").move("headline", 0.2, 0.2);
    const onOpenChange = vi.fn();
    await mount(sheet({ onOpenChange }), client);
    await act(async () => button(/400 Peaks/)!.click());
    await tick(60);
    await act(async () => [...document.body.querySelectorAll("a")].find((a) => a.textContent === "Edit this one")!.click());
    await tick();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

const shortlistReads = () => calls.filter((c) => c.method === "GET" && c.path.startsWith("/v1/creative/shortlist")).length;
const confirm = async (price: RegExp) => {
  const found = () => [...document.body.querySelectorAll<HTMLButtonElement>('[data-slot="studio-make-final-sheet"] button')].find((b) => price.test(b.textContent ?? "") && !b.disabled);
  // The price is read before it can be pressed: waited for, however busy the machine is.
  for (const end = Date.now() + 5_000; Date.now() < end && !found(); ) await tick(5);
  await act(async () => found()!.click());
  await tick(60);
};
const sheetNow = () => document.body.querySelector('[data-slot="studio-make-final-sheet"]');

describe("an ad whose creative is not there", () => {
  beforeEach(() => {
    view = looks(["v1", false]);
  });

  it("is named, and the lists are read again", async () => {
    deleted = ["c2"];
    await mount(
      <>
        <MakeFinalBar />
        <MakeFinalSheet open onOpenChange={() => {}} items={[item(), item({ creativeId: "c2", previewId: "v9", headline: "Second" })]} onNotReleased={() => {}} />
      </>,
    );
    const before = shortlistReads();
    await confirm(/800 Peaks/);
    expect(finalsSent()).toHaveLength(0);
    expect(text()).toContain("Second: This preview is gone or not yours.");
    expect(shortlistReads()).toBeGreaterThan(before);
  });

  it("reads the lists again when a read fails some other way", async () => {
    readFails = true;
    await mount(
      <>
        <MakeFinalBar />
        {sheet()}
      </>,
    );
    const before = shortlistReads();
    await confirm(/400 Peaks/);
    expect(button(/^Try again$/)).toBeTruthy();
    expect(shortlistReads()).toBeGreaterThan(before);
  });
});

describe("the reason stays when nothing is left to make", () => {
  beforeEach(() => {
    waiting = [item()];
    deleted = ["c1"];
  });
  const stays = () => {
    expect(finalsSent()).toHaveLength(0);
    expect(sheetNow()).not.toBeNull();
    expect(sheetNow()!.textContent).toContain("H: This preview is gone or not yours.");
    expect(sheetNow()!.textContent).not.toContain("Choose at least one preview.");
    expect(text()).not.toContain("Untick any you want to leave out");
    expect([...sheetNow()!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Cancel"]);
  };

  it("on the Make final bar", async () => {
    await mount(<MakeFinalBar />);
    await act(async () => button(/^Make final$/)!.click());
    await tick();
    await confirm(/400 Peaks/);
    stays();
    await act(async () => button(/^Cancel$/)!.click());
    await tick();
    expect(sheetNow()).toBeNull();
    expect(button(/^Make final$/)).toBeUndefined();
  });

  it("on the Shortlist page", async () => {
    await mount(<ShortlistPage />);
    await act(async () => button(/^Make final/)!.click());
    await tick();
    await confirm(/400 Peaks/);
    stays();
  });
});

const workspace = (): Obj => ({
  id: "c1",
  kind: "image",
  status: "previews_ready",
  brief: { productIds: ["p1"], count: 4, format: "feed", style: "ad" },
  approval: { lookApproved: true },
  palette: [],
  languages: ["en"],
  previews: [{ id: "v1", index: 0, state: "shortlisted", imageUrl: "https://x/1.jpg", thumbUrl: "https://x/1t.jpg", headline: "H", offer: null, cta: null, productId: "p1", productTitle: "Hamper", layoutVersion: 1, liked: true, canUndo: false, wordingOptions: [], chosenOption: 0, safety: null, lapsedBecause: null, productCrop: null, headlineBackdrop: null, ad: { stage: "done", needsReset: true } }],
  earlier: [],
  finals: [],
  versions: [],
  jobs: [],
  safetySummary: { dropped: 0, notes: [] },
  lastPress: null,
});

describe.each<[string, () => React.ReactNode, RegExp]>([
  ["the Make final bar", () => <MakeFinalBar />, /^Make final$/],
  ["the Shortlist panel", () => <ShortlistPage />, /^Make final/],
  ["the Shortlist header", () => <ShortlistHeaderActions />, /^Make 1 final/],
  ["a batch", () => <BatchScreen id="b1" />, /^Make 1 final/],
  ["the creative page", () => <CreativeWorkspace id="c1" />, /^Make (this )?final/i],
])("each opening of the sheet is its own: %s", (_, host_, opener) => {
  it("keeps nothing of the one before: no unticking, no refusal", async () => {
    view = workspace();
    refuse = new ApiError("INTERNAL", "boom", 500);
    await mount(host_());
    const open = async () => {
      const way = () => [...document.body.querySelectorAll("button")].find((b) => opener.test(b.textContent ?? "") && !b.closest('[data-slot="studio-make-final-sheet"]') && !b.disabled);
      // The price is asked once the count has held still for 300 ms, and a header button waits for it: by the clock, not by turns (a fast machine was too early).
      for (const end = Date.now() + 5_000; Date.now() < end && !way(); ) await tick(5);
      await act(async () => way()!.click());
      await tick(40);
    };
    const boxes = () => [...sheetNow()!.querySelectorAll('[role="checkbox"]')];
    await open();
    await confirm(/590 Peaks/);
    expect(button(/^Try again$/)).toBeTruthy();
    await act(async () => (boxes()[0] as HTMLButtonElement).click());
    await tick();
    await act(async () => (boxes()[0] as HTMLButtonElement).click());
    await act(async () => (boxes()[0] as HTMLButtonElement).click());
    await tick();
    expect(boxes()[0]!.getAttribute("aria-checked")).toBe("false");
    await act(async () => button(/^Cancel$/)!.click());
    await tick();
    await open();
    expect(boxes()[0]!.getAttribute("aria-checked")).toBe("true");
    expect(button(/^Try again$/)).toBeUndefined();
  });
});

describe("a press still on its way belongs to the sheet it was made on", () => {
  let shut = 0;
  let setOpen: (o: boolean) => void = () => {};
  let setItems: (i: ReturnType<typeof item>[]) => void = () => {};
  const A = item({ headline: "First" });
  const B = item({ previewId: "v2", headline: "Second" });
  function Held() {
    const [open, o] = useState(true);
    const [items, i] = useState([A]);
    setOpen = o;
    setItems = i;
    return <MakeFinalSheet open={open} onOpenChange={(v) => (v || shut++, o(v))} items={items} onNotReleased={() => {}} />;
  }
  const pressThenReopen = async (next: ReturnType<typeof item>) => {
    view = looks(["v1", false], ["v2", false]);
    let go = () => {};
    holdFinals = new Promise<void>((r) => (go = r));
    shut = 0;
    await mount(<Held />);
    await confirm(/400 Peaks/);
    await act(async () => button(/^Cancel$/)!.click());
    await act(async () => setItems([next]));
    await act(async () => setOpen(true));
    await tick();
    return async () => {
      await act(async () => go());
      await tick(60);
    };
  };

  it("does not close the next one when it goes through: only the toast", async () => {
    const go = await pressThenReopen(B);
    expect(button(/400 Peaks/)!.disabled).toBe(false);
    await go();
    expect(shut).toBe(1);
    expect(sheetNow()!.textContent).toContain("Second");
    expect(toasts.success).toHaveBeenCalled();
  });

  it("does not mark the next one when it is refused: only the toast", async () => {
    refuse = new ApiError("INTERNAL", "boom", 500);
    const go = await pressThenReopen(B);
    await go();
    expect(button(/^Try again$/)).toBeUndefined();
    expect(toasts.error).toHaveBeenCalled();
  });

  it("cannot be bought a second time by opening the same ad again", async () => {
    const go = await pressThenReopen(A);
    const box = sheetNow()!.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
    expect(box.disabled).toBe(true);
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(sheetNow()!.textContent).toContain("Making final");
    expect(sheetNow()!.textContent).not.toContain("Choose at least one preview.");
    await act(async () => [...sheetNow()!.querySelectorAll<HTMLButtonElement>("button")].filter((b) => /Make final|Choose/.test(b.textContent ?? "")).forEach((b) => b.click()));
    await go();
    expect(finalsSent()).toHaveLength(1);
  });

  it("shows a plain reason and only Cancel when the list empties, whatever emptied it", async () => {
    await mount(<Held />);
    await act(async () => setItems([]));
    await tick();
    expect(sheetNow()!.textContent).toContain("Nothing here is waiting to be made final.");
    expect(sheetNow()!.textContent).not.toContain("Choose at least one preview.");
    expect(text()).not.toContain("Untick any you want to leave out");
    expect([...sheetNow()!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Cancel"]);
  });
});

describe("one record of what is on its way, for every sheet", () => {
  const first = item({ headline: "First" });
  const second = item({ previewId: "v2", headline: "Second" });
  const sheets = () => [...document.body.querySelectorAll<HTMLElement>('[data-slot="studio-make-final-sheet"]')];
  const rows = (s: HTMLElement) => [...s.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')].map((b) => [b.disabled, b.getAttribute("aria-checked")]);
  const pressIn = async (s: HTMLElement, price: RegExp) => {
    await act(async () => [...s.querySelectorAll<HTMLButtonElement>("button")].find((b) => price.test(b.textContent ?? ""))!.click());
    await tick(60);
  };
  const two = (a: ReturnType<typeof item>[], b: ReturnType<typeof item>[]) => (
    <>
      <MakeFinalSheet open onOpenChange={() => {}} items={a} onNotReleased={() => {}} />
      <MakeFinalSheet open onOpenChange={() => {}} items={b} onNotReleased={() => {}} />
    </>
  );
  beforeEach(() => {
    view = looks(["v1", false], ["v2", false]);
  });
  const held = () => {
    let go = () => {};
    holdFinals = new Promise<void>((r) => (go = r));
    return async () => {
      await act(async () => go());
      await tick(60);
    };
  };

  it("holds just that ad on the other sheet, and lets it go once it is answered", async () => {
    const go = held();
    await mount(two([first], [first, second]));
    await pressIn(sheets()[0]!, /400 Peaks/);
    expect(rows(sheets()[1]!)).toEqual([[true, "false"], [false, "true"]]);
    expect(sheets()[1]!.textContent).toContain("400 Peaks");
    await go();
    expect(rows(sheets()[1]!)).toEqual([[false, "true"], [false, "true"]]);
  });

  it.each<[string, () => void]>([
    ["refused", () => (refuse = new ApiError("INTERNAL", "boom", 500))],
    ["never answered", () => (refuse = new ApiError("NETWORK", "gone", 0))],
  ])("lets it go when the press is %s", async (_, set) => {
    set();
    await mount(two([first], [first]));
    await pressIn(sheets()[0]!, /400 Peaks/);
    expect(rows(sheets()[1]!)).toEqual([[false, "true"]]);
  });

  it("stops a press whose ad was taken by the other sheet while it was still being checked", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let saved = () => {};
    const spy = vi.spyOn(editorFor(client, "c1", "v1"), "flush").mockImplementationOnce(() => new Promise<boolean>((r) => (saved = () => r(true))));
    const go = held();
    await mount(two([first], [first]), client);
    await pressIn(sheets()[0]!, /400 Peaks/);
    await pressIn(sheets()[1]!, /400 Peaks/);
    await act(async () => saved());
    await tick(60);
    await go();
    expect(finalsSent()).toHaveLength(1);
    spy.mockRestore();
  });

  it("reads an ad that the engine already has as on its way, never as a failure to try again", async () => {
    refuse = new ApiError("ACT_ALREADY_RUNNING", "This is already being made. You'll be charged once.", 409);
    await mount(sheet({ items: [first] }));
    await confirm(/400 Peaks/);
    expect(sheetNow()!.textContent).toContain("This is already being made. You'll be charged once.");
    expect(button(/^Try again$/)).toBeUndefined();
    expect(document.body.querySelector('[data-slot="studio-refusal"]')).toBeNull();
  });

  it("says the same of a read that finds it being made", async () => {
    view = looks(["v1", false, { state: "finalizing" }]);
    await mount(sheet({ items: [first] }));
    await confirm(/400 Peaks/);
    expect(sheetNow()!.textContent).toContain("First: This is already being made.");
    expect(finalsSent()).toHaveLength(0);
  });
});

describe("what is heard once the sheet is closed", () => {
  const pressAndClose = async (set: () => void) => {
    view = looks(["v1", false], ["v2", false]);
    let go = () => {};
    holdFinals = new Promise<void>((r) => (go = r));
    set();
    await mount(sheet({ items: [item(), item({ previewId: "v2" })] }));
    await confirm(/800 Peaks/);
    await act(async () => button(/^Cancel$/)!.click());
    await act(async () => go());
    await tick(60);
  };

  it("says the rest were not started when only some were", async () => {
    await pressAndClose(() => (finalsAnswer = { jobId: "f", jobIds: ["f"], finals: [{ creativeId: "c1", previewId: "v1", jobId: "f" }], refused: { code: "CREDITS_EXHAUSTED", message: "out" } }));
    expect(toasts.plain).toHaveBeenCalledWith("1 final is on the way. They're made one after another. Your Peaks cover 1 of these. The rest were not started.");
  });

  it("says finals are switched off", async () => {
    await pressAndClose(() => (refuse = new ApiError("CREATIVE_NOT_RELEASED", "off", 409)));
    expect(toasts.error).toHaveBeenCalledWith("Making a final isn't available yet. You weren't charged.");
  });

  it("does not call an ad already being made a failure", async () => {
    await pressAndClose(() => (refuse = new ApiError("ACT_ALREADY_RUNNING", "x", 409)));
    expect(toasts.error).not.toHaveBeenCalled();
    expect(toasts.plain).toHaveBeenCalledWith("This is already being made. You'll be charged once.");
  });
});

/** Keeps the Shortlist's re-read from ever coming back, so what is still held can be seen. */
function HungRead() {
  useQuery({ queryKey: [FLOW_KEYS.shortlist, "hung"], queryFn: () => new Promise<number>(() => {}), initialData: 0, staleTime: Infinity });
  return null;
}
const freshClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const pair = () => [item({ headline: "First" }), item({ previewId: "v2", headline: "Second" })];
const sentIds = () => finalsSent().map((c) => (c.body as { items: Obj[] }).items.map((i) => i.previewId));
const heard = () => [...toasts.plain.mock.calls.map((c) => ["plain", c[0]]), ...toasts.success.mock.calls.map((c) => ["success", c[0]]), ...toasts.error.mock.calls.map((c) => ["error", c[0]])];

const STARTED1 = "1 final is on the way. They're made one after another.";
const STARTED2 = "2 finals are on the way. They're made one after another.";
const NO_ANSWER_LINE = "We didn't hear back, so we can't tell if this started. Try again: we check first, so you don't pay twice.";
const RUNNING = "Second is already being made. You'll be charged for it once. The rest were not started.";
const one = { creativeId: "c1", previewId: "v1", jobId: "f" };
const partly = (code: string, message: string) => () => void (finalsAnswer = { jobId: "f", jobIds: ["f"], finals: [one], refused: { code, message } });
const fails = (e: Error) => () => void (refuse = e);

describe("every outcome of a press says what is true of the money", () => {
  afterEach(() => onlineManager.setOnline(true));

  it.each<[string, () => void, string, [string, string], string, [string, string]]>([
    [
      "started",
      () => void (finalsAnswer = { jobId: "f", jobIds: ["f"], finals: [one, { ...one, previewId: "v2" }] }),
      "",
      ["success", STARTED2],
      "",
      ["success", STARTED2],
    ],
    [
      "part started, out of Peaks",
      partly("CREDITS_EXHAUSTED", "out"),
      "Your Peaks cover 1 of these. The rest were not started.",
      ["plain", STARTED1],
      "",
      ["plain", `${STARTED1} Your Peaks cover 1 of these. The rest were not started.`],
    ],
    [
      "part started, another reason",
      partly("QUOTE_NOT_HONOURED", "That price changed."),
      `${STARTED1} The rest were not started. That price changed.`,
      ["plain", STARTED1],
      "",
      ["plain", `${STARTED1} The rest were not started. That price changed.`],
    ],
    ["refused", fails(new ApiError("SOMETHING", "x", 422)), "Something went wrong. You weren't charged.", ["", ""], "", ["error", "Something went wrong. You weren't charged."]],
    ["already running", fails(new ApiError("ACT_ALREADY_RUNNING", "x", 409, undefined, { previewId: "v2" })), RUNNING, ["", ""], "", ["plain", RUNNING]],
    ...["FINAL_EXISTS", "FINAL_BLOCKED", "FINAL_FAILED"].map((code): [string, () => void, string, [string, string], string, [string, string]] => [
      `an ended final (${code})`,
      fails(new ApiError(code, "You weren't charged.", 409, undefined, { previewId: "v2" })),
      "Second: You weren't charged. The rest were not started.",
      ["", ""],
      "",
      ["error", "Second: You weren't charged. The rest were not started."],
    ]),
    ["no answer", fails(new ApiError("NETWORK", "gone", 0)), NO_ANSWER_LINE, ["", ""], "", ["error", NO_ANSWER_LINE]],
    ["a gateway error", fails(new ApiError("PARSE_ERROR", "html", 502)), NO_ANSWER_LINE, ["", ""], "", ["error", NO_ANSWER_LINE]],
    ["offline", () => onlineManager.setOnline(false), "Something went wrong. You weren't charged.", ["", ""], "", ["", ""]],
    [
      "switched off",
      fails(new ApiError("CREATIVE_NOT_RELEASED", "off", 409)),
      "Making a final isn't available yet. You weren't charged.",
      ["", ""],
      "",
      ["error", "Making a final isn't available yet. You weren't charged."],
    ],
  ])("%s", async (name, set, openSheet, openToast, _closedSheet, closedToast) => {
    for (const closed of [false, true]) {
      view = looks(["v1", false], ["v2", false]);
      Object.values(toasts).forEach((t) => t.mockClear());
      onlineManager.setOnline(true);
      let shut = 0;
      let go = () => {};
      holdFinals = new Promise<void>((r) => (go = r));
      // Offline is set after the price is read, as it happens to a merchant.
      const offline = name === "offline";
      if (!offline) set();
      await mount(sheet({ items: pair(), onOpenChange: (o) => void (o || shut++) }));
      if (offline) set();
      await confirm(/800 Peaks/);
      if (closed) await act(async () => button(/^Cancel$/)!.click());
      await act(async () => go());
      await tick(60);
      const shown = sheetNow()?.textContent ?? "";
      if (!closed) {
        if (openSheet) expect(shown).toContain(openSheet);
        if (name === "started") expect(shut).toBe(1);
        expect(heard()).toEqual(openToast[0] ? [openToast] : []);
      } else expect(heard()).toEqual(closedToast[0] ? [closedToast] : []);
      if (name === "no answer" || name === "a gateway error") expect(shown + JSON.stringify(heard())).not.toContain("weren't charged");
      if (closed === false) {
        await act(async () => root.unmount());
        host.remove();
      }
    }
  });
});

describe("what a press that failed leaves held, and what Try again buys", () => {
  const many = () => Array.from({ length: 30 }, (_, i) => item({ previewId: `v${i + 1}`, headline: `Ad ${i + 1}` }));
  const first24 = Array.from({ length: 24 }, (_, i) => `v${i + 1}`);
  let setItems: (i: ReturnType<typeof item>[]) => void = () => {};
  function Listed({ start }: { start: ReturnType<typeof item>[] }) {
    const [items, i] = useState(start);
    useEffect(() => {
      setItems = i;
    }, []);
    return <MakeFinalSheet open onOpenChange={() => {}} items={items} onNotReleased={() => {}} />;
  }
  beforeEach(() => {
    view = looks(...Array.from({ length: 30 }, (_, i) => [`v${i + 1}`, false] as [string, boolean]));
  });

  it("buys exactly the ones pressed, less any no longer waiting, at the price of that many", async () => {
    refuse = new ApiError("NETWORK", "gone", 0);
    const client = freshClient();
    await mount(<Listed start={many()} />, client);
    await confirm(/9,600 Peaks/);
    // Three are taken elsewhere, and the list comes back in another order.
    await act(async () => holdOnItsWay(client, "b1", ["v1", "v2", "v3"], true));
    await act(async () => setItems(many().reverse()));
    await tick(40);
    await confirm(/8,400 Peaks/);
    expect(sentIds()[1]!.slice().sort()).toEqual(first24.slice(3).sort());
  });

  it("offers no other ad when every one pressed has left the list, and drops the no-answer line", async () => {
    refuse = new ApiError("NETWORK", "gone", 0);
    await mount(<Listed start={many()} />);
    await confirm(/9,600 Peaks/);
    expect(sheetNow()!.textContent).toContain(NO_ANSWER_LINE);
    await act(async () => setItems(many().slice(24)));
    await tick(40);
    expect(sheetNow()!.textContent).not.toContain(NO_ANSWER_LINE);
    expect(sheetNow()!.textContent).toContain("Choose at least one preview.");
    expect(button(/^Try again$/)).toBeUndefined();
  });

  it.each<[string, Error, boolean, boolean]>([
    ["refused", new ApiError("SOMETHING", "x", 422), false, false],
    ["already running", new ApiError("ACT_ALREADY_RUNNING", "x", 409, undefined, { previewId: "v2" }), false, true],
    ["not answered", new ApiError("NETWORK", "gone", 0), true, true],
  ])("when %s", async (_, error, firstHeld, secondHeld) => {
    refuse = error;
    const client = freshClient();
    await mount(
      <>
        <HungRead />
        {sheet({ items: pair() })}
      </>,
      client,
    );
    await confirm(/800 Peaks/);
    expect([isOnItsWay(client, "b1", "v1"), isOnItsWay(client, "b1", "v2")]).toEqual([firstHeld, secondHeld]);
  });

  it("when part started", async () => {
    finalsAnswer = { jobId: "f", jobIds: ["f"], finals: [one], refused: { code: "CREDITS_EXHAUSTED", message: "out" } };
    const client = freshClient();
    await mount(
      <>
        <HungRead />
        {sheet({ items: pair() })}
      </>,
      client,
    );
    await confirm(/800 Peaks/);
    expect([isOnItsWay(client, "b1", "v1"), isOnItsWay(client, "b1", "v2")]).toEqual([true, false]);
  });

  it("says no answer after the time limit, never that nothing was charged, and reads the lists again when the answer comes", async () => {
    const real = globalThis.setTimeout;
    const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void, ms?: number) => real(f, ms === FINALS_LIMIT_MS ? 20 : ms)) as typeof setTimeout);
    let go = () => {};
    holdFinals = new Promise<void>((r) => (go = r));
    const client = freshClient();
    await mount(sheet({ items: [item()] }), client);
    await confirm(/400 Peaks/);
    await act(async () => void (await new Promise((r) => real(r, 80))));
    await tick();
    expect(sheetNow()!.textContent).toContain(NO_ANSWER_LINE);
    expect(sheetNow()!.textContent).not.toContain("weren't charged");
    const reads = vi.spyOn(client, "invalidateQueries");
    await act(async () => go());
    await tick(40);
    expect(reads.mock.calls.map((c) => c[0]?.queryKey?.[0])).toEqual(expect.arrayContaining([FLOW_KEYS.shortlist, FLOW_KEYS.creative, FLOW_KEYS.batch]));
    spy.mockRestore();
  });

  it("is never sent later by itself when the line drops during the checks", async () => {
    const client = freshClient();
    let saved = () => {};
    const flush = vi.spyOn(editorFor(client, "c1", "v1"), "flush").mockImplementationOnce(() => new Promise<boolean>((r) => (saved = () => r(true))));
    await mount(sheet({ items: [item()] }), client);
    await confirm(/400 Peaks/);
    onlineManager.setOnline(false);
    await act(async () => saved());
    await tick(60);
    expect(finalsSent()).toHaveLength(0);
    await act(async () => onlineManager.setOnline(true));
    await tick(60);
    expect(finalsSent()).toHaveLength(0);
    flush.mockRestore();
  });
});

describe("a look that already has its final", () => {
  const trio = () => [item({ headline: "First" }), item({ previewId: "v2", headline: "Second" }), item({ previewId: "v3", headline: "Third" })];

  it("is not counted, priced or offered on the Shortlist, and its row says why", async () => {
    waiting = [item({ headline: "Done one", finalEnded: true }), item({ previewId: "v2", headline: "Second" })];
    await mount(
      <>
        <ShortlistHeaderActions />
        <ShortlistPage />
      </>,
    );
    expect(text()).toContain("Already made");
    expect(text()).not.toContain("800 Peaks");
    expect(calls.filter((c) => c.path.startsWith("/v1/peaks/quote")).every((c) => c.path.includes("units=1"))).toBe(true);
    expect(button(/^Make final/)?.textContent ?? "").not.toContain("2");
  });

  it("is not in a batch's finals, and its tile says why", async () => {
    const made = { ...batch.previews[0]!, finalEnded: true };
    batch.previews.push({ ...made, id: "v2", finalEnded: false } as (typeof batch.previews)[number]);
    batch.previews[0] = made;
    try {
      await mount(<BatchScreen id="b1" />);
      await act(async () => button(/^Approved 2/)!.click());
      await tick();
      expect(text()).toContain("Already made");
      expect(button(/Make 1 final/)).toBeTruthy();
      expect(button(/Make 2 finals/)).toBeUndefined();
    } finally {
      batch.previews.length = 1;
      delete (batch.previews[0] as Obj).finalEnded;
    }
  });

  it("is unticked after the api refuses for it, so the next press goes without it", async () => {
    view = looks(["v1", false], ["v2", false], ["v3", false]);
    refuse = new ApiError("FINAL_EXISTS", "This picture already has its final.", 409, undefined, { previewId: "v2", previewIds: ["v2", "v3"] });
    await mount(sheet({ items: trio() }));
    await confirm(/1,200 Peaks/);
    expect(sheetNow()!.textContent).toContain("Second: This picture already has its final. The rest were not started.");
    expect([...sheetNow()!.querySelectorAll('[role="checkbox"]')].map((b) => b.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    await confirm(/400 Peaks/);
    expect(sentIds()[1]).toEqual(["v1"]);
  });
});

describe("a refusal sent with a server status", () => {
  it.each(["ACTION_NOT_PRICED", "STUDIO_BUSY", "REQUEST_NOT_READ"])("%s is said as a refusal, and holds nothing", async (code) => {
    view = looks(["v1", false]);
    refuse = new ApiError(code, "Nothing was started. Try again.", code === "STUDIO_BUSY" ? 503 : 502);
    const client = freshClient();
    await mount(
      <>
        <HungRead />
        {sheet()}
      </>,
      client,
    );
    await confirm(/400 Peaks/);
    expect(sheetNow()!.textContent).toContain("Nothing was started. Try again.");
    expect(sheetNow()!.textContent).not.toContain(NO_ANSWER_LINE);
    expect(isOnItsWay(client, "b1", "v1")).toBe(false);
  });
});

describe("the ad the api says is already being made", () => {
  it("is unticked, says Making final and leaves the price at once, whatever the lists say", async () => {
    view = looks(["v1", false], ["v2", false]);
    refuse = new ApiError("ACT_ALREADY_RUNNING", "x", 409, undefined, { previewId: "v2" });
    await mount(sheet({ items: pair() }));
    await confirm(/800 Peaks/);
    await tick(40);
    const rows = [...sheetNow()!.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')].map((b) => [b.disabled, b.getAttribute("aria-checked")]);
    expect(rows).toEqual([[false, "true"], [true, "false"]]);
    expect(sheetNow()!.textContent).toContain("Making final");
    expect(button(/400 Peaks/)).toBeTruthy();
    expect(button(/800 Peaks/)).toBeUndefined();
  });

  it("says Already made on the row of one refused for having its final", async () => {
    view = looks(["v1", false], ["v2", false]);
    refuse = new ApiError("FINAL_EXISTS", "This picture already has its final.", 409, undefined, { previewId: "v2", previewIds: ["v2"] });
    await mount(sheet({ items: pair() }));
    await confirm(/800 Peaks/);
    await tick(40);
    expect(sheetNow()!.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')[1]!.disabled).toBe(true);
    expect(sheetNow()!.textContent).toContain("Already made");
    expect(button(/400 Peaks/)).toBeTruthy();
  });
});

describe("the creative page with a look that has its final", () => {
  const aView = (preview: Obj, finals: Obj[]) => ({
    id: "c1",
    kind: "image",
    status: "has_final",
    brief: { productIds: ["p1"], count: 4, format: "feed", style: "ad" },
    approval: { lookApproved: false },
    palette: [],
    languages: ["en"],
    previews: [{ id: "v1", index: 0, state: "shortlisted", imageUrl: "https://x/1.jpg", thumbUrl: "https://x/1t.jpg", headline: "H", offer: null, cta: null, productId: "p1", productTitle: "Hamper", layoutVersion: 2, liked: true, canUndo: false, wordingOptions: [], chosenOption: 0, safety: null, lapsedBecause: null, productCrop: null, headlineBackdrop: null, ad: { stage: "done", needsReset: false }, ...preview }],
    earlier: [],
    finals,
    versions: [],
    jobs: [],
    safetySummary: { dropped: 0, notes: [] },
    lastPress: null,
  });
  const aFinal = (over: Obj) => ({ id: "f1", previewId: "v1", state: "ready", width: 1080, height: 1350, match: null, ...over });
  const priced = () => calls.filter((c) => c.path.startsWith("/v1/peaks/quote"));

  it.each<[string, Obj, Obj[]]>([
    ["the list says so", { finalEnded: true }, []],
    ["its ready final is of this look", {}, [aFinal({ layoutVersion: 2 })]],
  ])("is neither priced nor offered when %s", async (_, preview, finals) => {
    view = aView(preview, finals);
    await mount(<CreativeWorkspace id="c1" />);
    expect(text()).toContain("Already made");
    expect(button(/^Make this final/)).toBeUndefined();
    expect(priced()).toEqual([]);
    // Nothing to buy, so nothing about what happens if you do.
    expect(text()).not.toContain("you pay nothing");
  });

  it("is offered again once the look has changed", async () => {
    view = aView({}, [aFinal({ layoutVersion: 1 })]);
    await mount(<CreativeWorkspace id="c1" />);
    expect(button(/^Make this final/)).toBeTruthy();
    expect(text()).not.toContain("Already made");
    expect(text()).toContain("you pay nothing");
  });
});
