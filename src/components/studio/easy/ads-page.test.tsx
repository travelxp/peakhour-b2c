// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/**
 * Designed ads on the simple Make page (prototype `#studio-ads`), against a fake api at the real route paths with the real hooks between: what each priced press sends,
 * that the free edits are saved one after another, and that several posts are scheduled each on its own.
 */

const store = new Map<string, string>();
const memory = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() };
Object.defineProperty(window, "localStorage", { configurable: true, value: memory });
Object.defineProperty(window, "sessionStorage", { configurable: true, value: memory });

let role = true;
let designed = true;
let balance = 5000;
const calls: Array<{ method: string; path: string; body?: unknown; headers?: Record<string, string> }> = [];
const sent = (method: string, path: RegExp) => calls.filter((c) => c.method === method && path.test(c.path));
type Obj = Record<string, unknown>;
let view: Obj | null = null;
/** What the next tweaks are refused with, in order. */
let tweakRefusals: ApiError[] = [];
/** Holds the answer to a tweak until the test lets it go. */
let holdTweak: Promise<void> | null = null;
let resets = new Set<string>();
const plans = new Map<string, { body: string; id: string }>();
/** Commits whose caption holds this are refused. */
let refuseCaption: string | null = null;
let query = "";
/** Holds every read of the creative made after the next press for finals. */
let holdReadsAfterFinals: Promise<void> | null = null;
let businessId = "b1";
/** The next press for finals starts only the first of these and says this. */
let finalsRefused: { code: string; message: string } | null = null;
/** Previews whose final does not come through on the next press. */
let finalsFail = new Set<string>();
let openRefused: ApiError | null = null;
/** An open that is accepted and then does not work. */
let openFails = false;
/** Holds the answer to an open until the test lets it go. */
let holdOpen: Promise<void> | null = null;
/** The next press for finals is taken and its answer never arrives. */
let finalsLost = false;
/** The next press for finals is refused with this. */
let finalsError: ApiError | null = null;
/** Holds the answer to a heart until the test lets it go. */
let holdHeart: Promise<void> | null = null;
/** A tweak takes the heart off, as for a look approved through a link. */
let lapses = false;
/** Holds the price of a final. */
let holdQuote: Promise<void> | null = null;

const PLAN = {
  title: "A first look at your Christmas hamper",
  why: "Christmas is close.",
  products: [{ id: "p1", title: "Christmas hamper", mediaId: "m1", photoUrl: "https://x/photo.jpg" }],
  line: "A first look at our Christmas hamper",
  language: "en",
  channel: { key: "instagram", label: "Instagram", connected: true },
  suggestedAt: "2031-12-12T04:30:00.000Z",
  format: "feed",
  timeZone: "Asia/Kolkata",
};

const HEADLINES = ["Christmas has landed", "The first hamper", "Season of giving", "Christmas is casting its shadow"];
const adOf = (i: number, over: Obj = {}) => ({
  stage: "done",
  name: `Idea ${i + 1}`,
  headline: HEADLINES[i],
  small: "Packed by hand",
  cta: null,
  designedCta: null,
  others: ["Open early"],
  check: { words: true, product: true, smallText: i === 3 },
  opened: { words: false, product: false },
  canOpen: { words: true, product: true },
  needsReset: resets.has(`v${i + 1}`),
  designedHeadline: HEADLINES[i],
  designedSmall: "Packed by hand",
  colours: { headline: null, offer: null },
  offerConfirmed: false,
  ...over,
});
const preview = (i: number, over: Obj = {}) => ({
  id: `v${i + 1}`,
  index: i,
  state: "ready",
  imageUrl: `https://x/${i + 1}.jpg`,
  thumbUrl: `https://x/${i + 1}t.jpg`,
  headline: HEADLINES[i],
  offer: "Packed by hand",
  productId: "p1",
  productTitle: "Christmas hamper",
  layoutVersion: 1,
  liked: false,
  canUndo: false,
  wordingOptions: [{ headline: HEADLINES[i]!, offer: "Starring: the table" }, { headline: "Open early", offer: "Starring: the table" }],
  chosenOption: 0,
  ad: adOf(i),
  ...over,
});
const creative = (over: Obj = {}) => ({
  id: "c1",
  kind: "image",
  status: "brief",
  brief: { productIds: ["p1"], count: 4, format: "feed", style: "ad" },
  palette: [{ key: "primary", name: "Brand green", hex: "#174720" }],
  previews: [],
  earlier: [],
  finals: [],
  versions: [],
  jobs: [],
  safetySummary: { dropped: 0, notes: [] },
  lastPress: null,
  ...over,
});
const ready = () => creative({ status: "previews_ready", previews: [0, 1, 2, 3].map((i) => preview(i)) });
const previews = () => (view!.previews as Obj[]);
const setPreview = (id: string, over: Obj) => {
  view = { ...view!, previews: previews().map((p) => (p.id === id ? { ...p, ...over } : p)) };
};

async function route(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<unknown> {
  calls.push({ method, path, body, headers });
  const [p, qs] = path.split("?") as [string, string?];
  const q = new URLSearchParams(qs);
  if (p === "/v1/creative/studio/availability") return { capabilities: { previews: "on", wholePicture: "on", final: "on", easyPlan: "on" }, designedAds: designed ? "on" : "coming_soon", settings: {} };
  if (p === "/v1/creative/studio/easy/suggestions") return { suggestions: [PLAN] };
  if (p === "/v1/creative") return { items: [] };
  if (p === "/v1/creative/briefs") {
    view = creative({ brief: { productIds: ["p1"], count: 4, format: "feed", ...((body as Obj).style ? { style: "ad" } : {}) } });
    return { creativeId: "c1", brief: {}, warnings: [] };
  }
  if (p === "/v1/creative/c1/brief") return { brief: {}, warnings: [] };
  if (p === "/v1/creative/c1") {
    if (holdReadsAfterFinals && calls.some((c) => c.path === "/v1/creative/finals")) await holdReadsAfterFinals;
    if (!view) throw new ApiError("NOT_FOUND", "gone", 404);
    return view;
  }
  if (p === "/v1/creative/c1/quote") {
    const kind = q.get("kind")!;
    const n = Number(q.get("count") ?? 1);
    const peaks = kind === "open_words" ? 190 : kind === "open_product" ? 325 : n * 210;
    return { main: { action: kind, peaks, token: `q-${kind}-${q.get("previewId") ?? n}`, expiresAt: Date.now() + 900_000 }, cutout: null, totalPeaks: peaks };
  }
  if (p === "/v1/peaks/quote") {
    const units = Number(q.get("units") ?? 1);
    if (holdQuote && units > 1) await holdQuote;
    return { action: "creative.make_final", peaks: 400 * units, units, token: `final-${units}`, expiresAt: Date.now() + 900_000, free: false };
  }
  if (p === "/v1/creative/c1/previews" && method === "POST") {
    view = creative({ status: "making_previews", jobs: [{ id: "j", kind: "previews", state: "running", done: 0, total: 4, pictures: [0, 1, 2, 3].map((i) => ({ id: `v${i + 1}`, state: "rendering" })) }], previews: [0, 1, 2, 3].map((i) => preview(i, { state: "rendering", ad: adOf(i, { stage: ["idea", "designing", "checking", "designing"][i] }) })) });
    return { creativeId: "c1", jobId: "j", setId: "s", previewIds: [], repeated: false };
  }
  if (p === "/v1/creative/studio/c1/pick") return { previewId: "v1", why: "It is closest to the pictures you have kept before: the background is plain." };
  if (/\/shortlist$/.test(p)) {
    const on = (body as { on: boolean }).on;
    if (holdHeart) await holdHeart;
    setPreview(p.split("/")[5]!, on ? { state: "shortlisted", liked: true } : { state: "ready", liked: false });
    return { liked: on, shortlistCount: 1 };
  }
  if (p === "/v1/creative/finals") {
    const no = finalsError;
    finalsError = null;
    if (no) throw no;
    const items = (body as { items: Array<{ previewId: string }> }).items;
    const refused = finalsRefused;
    finalsRefused = null;
    const taken = refused ? items.slice(0, 1) : items;
    const reset = taken.filter((x) => resets.has(x.previewId));
    const plain = taken.filter((x) => !resets.has(x.previewId));
    const rows = plain.map((x) => ({ id: (view!.finals as Obj[]).some((f) => f.previewId === x.previewId) ? `f-${x.previewId}-again` : `f-${x.previewId}`, previewId: x.previewId, state: finalsFail.has(x.previewId) ? "failed" : "ready" }));
    finalsFail = new Set();
    view = { ...view!, status: "has_final", finals: [...rows, ...(view!.finals as Obj[])], jobs: reset.length > 0 ? [{ id: "o", kind: "open_words", state: "running", then: "final", done: 0, total: 1, pictures: reset.map((x) => ({ id: x.previewId, state: "rendering" })) }] : [] };
    for (const r of rows) setPreview(r.previewId, { state: r.state === "ready" ? "final_ready" : "final_failed" });
    for (const x of reset) setPreview(x.previewId, { state: "rendering" });
    if (finalsLost) {
      finalsLost = false;
      throw new ApiError("NETWORK", "gone", 0);
    }
    return {
      jobId: "f",
      jobIds: ["f"],
      finals: rows.map((r) => ({ id: r.id, creativeId: "c1", previewId: r.previewId })),
      ...(reset.length > 0 ? { opening: reset.map((x) => ({ creativeId: "c1", previewId: x.previewId, jobId: "o" })) } : {}),
      ...(refused ? { refused } : {}),
    };
  }
  if (/\/open$/.test(p)) {
    const id = p.split("/")[5]!;
    const part = (body as { part: "words" | "product" }).part;
    const at = previews().findIndex((x) => x.id === id);
    if (holdOpen) await holdOpen;
    const no = openRefused;
    openRefused = null;
    if (no?.status === 0) setPreview(id, { state: "rendering" });
    if (no) throw no;
    if (openFails) return { creativeId: "c1", jobId: "o", setId: "s", previewIds: [id], repeated: false };
    setPreview(id, { ad: adOf(at, { opened: { words: part === "words", product: part === "product" } }) });
    return { creativeId: "c1", jobId: "o", setId: "s", previewIds: [id], repeated: false };
  }
  if (/\/layers$/.test(p)) {
    return {
      layoutVersion: previews().find((x) => x.id === p.split("/")[5])!.layoutVersion,
      plateUrl: "https://x/plate.jpg",
      product: null,
      words: [{ part: "headline", url: "https://x/h.webp", x: 0.1, y: 0.1, w: 0.5, h: 0.2 }],
      logo: { url: "https://x/logo.png", x: 0.7, y: 0.9, w: 0.2, h: 0.05 },
    };
  }
  if (/\/tweak$/.test(p)) {
    if (holdTweak) await holdTweak;
    const id = p.split("/")[5]!;
    const b = body as { baseVersion: number; op: Obj };
    const held = previews().find((x) => x.id === id)!;
    const refusal = tweakRefusals.shift();
    if (refusal) throw refusal;
    if (b.baseVersion !== held.layoutVersion) throw new ApiError("VERSION_CONFLICT", "This was just changed by someone else. Showing the latest.", 409);
    const ad = held.ad as Obj;
    const next = { ...held, layoutVersion: (held.layoutVersion as number) + 1, canUndo: true, ad: b.op.op === "words.set" ? { ...ad, [b.op.part === "headline" ? "headline" : b.op.part === "cta" ? "cta" : "small"]: b.op.part === "cta" && !b.op.text ? null : b.op.text } : ad };
    // As the api does: an emptied line has no layer to colour.
    if (b.op.op === "words.colour" && !(ad as Obj)[b.op.part === "headline" ? "headline" : b.op.part === "cta" ? "cta" : "small"]) throw new ApiError("LAYER_MISSING", "This ad has no place for that.", 422);
    if (lapses) Object.assign(next, { state: "ready", liked: false });
    if (b.op.op === "words.colour") Object.assign(next, { ad: { ...(ad as Obj), colours: { ...(ad.colours as Obj), [b.op.part as string]: b.op.paletteKey } } });
    // Words that did not fit, typed shorter: they fit now, and the changed look has lost its heart.
    if (b.op.op === "words.set" && (ad.finalRefused as Obj | null | undefined)?.code === "AD_WORDS_TOO_LONG") Object.assign(next, { state: "ready", liked: false, ad: { ...(next.ad as Obj), needsReset: false, finalRefused: null } });
    setPreview(id, next);
    return { layoutVersion: next.layoutVersion, lapsed: false, approval: { lookApproved: false }, preview: next };
  }
  if (p === "/v1/creative/placements") return { placements: [{ key: "instagram", channel: "instagram", label: "Portrait", format: "feed", kind: "ready", width: 1080, height: 1350 }] };
  if (/\/versions\/render$/.test(p)) {
    const f = p.split("/")[5]!;
    return { versions: [{ id: `ver-${f}`, finalId: f, key: "instagram", channel: "instagram", label: "Portrait", width: 1080, height: 1350, state: "ready" }] };
  }
  if (p === "/v1/creative/c1/handoff") return { media: [{ versionId: (body as { versionIds: string[] }).versionIds[0], url: "https://x/post.jpg" }], caption: { text: "" } };
  if (p === "/v1/creative/c1/handoff/confirm") return { versions: [] };
  if (/\/finals\/[^/]+$/.test(p)) return { imageUrl: null };
  if (p === "/v1/scheduler/plans" && method === "POST") {
    if (refuseCaption && JSON.stringify(body).includes(refuseCaption)) throw new ApiError("VALIDATION_ERROR", "Instagram did not take this one.", 422);
    const key = headers!["Idempotency-Key"]!;
    const made = plans.get(key) ?? { body: JSON.stringify(body), id: `item-${plans.size + 1}` };
    plans.set(key, made);
    return { planId: "pl", scheduledItemIds: [made.id], requestId: "r", resolvedTimes: [] };
  }
  if (p.startsWith("/v1/scheduler/items/")) return { item: { status: "queued" } };
  if (p === "/v1/dashboard/credits") return { remaining: balance, unlimited: false, state: "active" };
  if (p === "/v1/integrations") return { integrations: [{ provider: "instagram", connected: true }] };
  if (p === "/v1/inbox-desk/team-zone") return { businessTimeZone: "Asia/Kolkata", hoursTimeZone: null };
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
  useAuth: () => ({ isAuthenticated: true, isLoading: false, user: { _id: "u1" }, org: { _id: "o1" }, business: { _id: businessId, name: "B" }, orgs: [{ _id: "o1", role: role ? "editor" : "viewer" }] }),
  useOptionalAuth: () => null,
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query), usePathname: () => "/dashboard/studio", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
// The two screens loaded on demand are loaded at once here.
vi.mock("next/dynamic", async () => {
  const edit = await import("./ads-edit");
  const posts = await import("./ads-posts");
  return { default: (load: () => Promise<unknown>) => (String(load).includes("ads-edit") ? edit.AdsEdit : posts.AdsPosts) };
});

const { EasyMake } = await import("./easy-page");
const { holdOnItsWay, isOnItsWay } = await import("@/lib/studio-on-the-way");
const { editorFor } = await import("@/hooks/use-ad-edits");

let root: Root;
let host: HTMLDivElement;
const tick = async (n = 8) => {
  for (let i = 0; i < n; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
const wait = async (ms: number) => {
  await act(async () => void (await new Promise((r) => setTimeout(r, ms))));
  await tick();
};
let rerender = async () => {};
/** The client of the page on screen, for what is shared with the rest of Studio. */
let shared: QueryClient;
const mount = async () => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const client = (shared = new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  rerender = async () => {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <EasyMake />
        </QueryClientProvider>,
      ),
    );
    await tick(20);
  };
  await rerender();
};
const text = () => host.textContent ?? "";
const button = (name: RegExp) => [...host.querySelectorAll<HTMLElement>("button, a")].find((b) => name.test(b.textContent || b.getAttribute("aria-label") || ""));
const press = async (name: RegExp) => {
  const b = button(name);
  if (!b) throw new Error(`no button ${name}: ${text()}`);
  await act(async () => b.click());
  await tick(20);
};
const boxes = () => [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
const type = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const headlineBox = () => host.querySelector<HTMLInputElement>('input[id$="-headline"]')!;
const smallBox = () => host.querySelector<HTMLInputElement>('input[id$="-offer"]')!;
const tweaks = () => sent("PATCH", /\/tweak$/).map((c) => c.body as { baseVersion: number; op: Obj });

/** On the pick screen with four ads, as a visit that comes back to them. */
const atPick = async () => {
  view = ready();
  store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
  await mount();
};
/** On the Edit screen of the first ad with its words open. */
const atEdit = async () => {
  await atPick();
  await press(/Continue with this one/);
  await press(/Change the words/);
  await tick(20);
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  store.clear();
  calls.length = 0;
  role = true;
  designed = true;
  balance = 5000;
  view = null;
  tweakRefusals = [];
  holdTweak = null;
  resets = new Set();
  plans.clear();
  refuseCaption = null;
  query = "";
  holdReadsAfterFinals = null;
  businessId = "b1";
  finalsRefused = null;
  finalsFail = new Set();
  openRefused = null;
  openFails = false;
  holdQuote = null;
  holdOpen = null;
  finalsLost = false;
  finalsError = null;
  holdHeart = null;
  lapses = false;
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

// The whole page is mounted and typing is saved after a real 700 ms: on a loaded machine a long journey passes 5 s, and one timed-out test fails the next.
vi.setConfig({ testTimeout: 20_000 });

// The day is written in the locale of the machine that runs this (12 Dec, or Dec 12).
const FRI = /Fri, (12 Dec|Dec 12)/;
const MON = /Mon, (15 Dec|Dec 15)/;

describe("start and making", () => {
  it("saves a designed brief and shows the drawn button and line", async () => {
    await mount();
    expect((sent("POST", /\/briefs$/)[0]!.body as Obj).style).toBe("ad");
    expect(text()).toContain("Make 4 ads · up to 840 Peaks");
    expect(text()).toContain("Instagram, portrait post");
    expect(text()).toContain("You get four different ads, each with its own idea, headline and look, in your brand colours.");
  });

  it("is today's page while designed ads are not on", async () => {
    designed = false;
    await mount();
    expect((sent("POST", /\/briefs$/)[0]!.body as Obj).style).toBeUndefined();
    expect(text()).toContain("Make 4 options · up to 840 Peaks");
    expect(text()).not.toContain("four different ads");
  });

  it("says the style on the draft already saved, and makes no second one", async () => {
    view = creative({ brief: { productIds: ["p1"], count: 4, format: "feed" } });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    expect((sent("PATCH", /\/brief$/)[0]!.body as Obj).style).toBe("ad");
    expect(sent("POST", /\/briefs$/)).toHaveLength(0);
  });

  it("says each ad's own stage while they are made", async () => {
    await mount();
    await press(/Make 4 ads/);
    expect(text()).toContain("Making 4 ads for your Christmas hamper");
    expect(text()).toContain("0 of 4 ready. This takes about a minute.");
    const captions = [...host.querySelectorAll('[data-slot="first-light"] li span')].map((s) => s.textContent);
    expect(captions).toEqual(["Finding an idea", "Designing: “The first hamper”", "Checking the words and the Christmas hamper", "Designing: “Christmas is casting its shadow”"]);
    expect(host.querySelectorAll('.first-light[data-shape="portrait"]')).toHaveLength(4);
  });
});

describe("pick", () => {
  it("ticks add up, nothing is faded, and one press uses the ticked ads", async () => {
    await atPick();
    expect(text()).toContain("Your ads are ready. Tick the ones you like.");
    expect(button(/^Continue with this one$/)).toBeTruthy();
    expect(button(/^Skip editing · 400 Peaks$/)).toBeTruthy();
    await act(async () => boxes()[1]!.click());
    await tick();
    expect(button(/Continue with the ticked one/)).toBeTruthy();
    await act(async () => boxes()[2]!.click());
    await tick(20);
    // ★Owner, 2026-12-30: an ad that is not ticked is never faded, greyed or dimmed.
    for (const el of host.querySelectorAll('[role="group"] div, [role="group"] button, [role="group"] img')) expect(el.getAttribute("class") ?? "").not.toMatch(/opacity|grayscale|brightness|saturate/);
    // ★No tick touches a heart: only the paid press does.
    expect(sent("POST", /\/shortlist$/)).toHaveLength(0);
    await press(/Skip editing · 800 Peaks/);
    const made = sent("POST", /\/v1\/creative\/finals$/);
    expect(made).toHaveLength(1);
    expect((made[0]!.body as { items: Obj[] }).items.map((i) => i.previewId)).toEqual(["v2", "v3"]);
    expect(made[0]!.headers!["x-peaks-quote"]).toBe("final-2");
    expect(made[0]!.headers!["Idempotency-Key"]).toBeTruthy();
    expect(made[0]!.headers!["x-peaks-quote-words"]).toBeUndefined();
    expect(sent("POST", /\/shortlist$/)).toHaveLength(2);
  });

  it("adds the price of setting words again, and sends its receipt", async () => {
    resets = new Set(["v1"]);
    await atPick();
    expect(text()).toContain("Includes setting your words in a real font. You can edit them for free after that.");
    await press(/Skip editing · 590 Peaks/);
    expect(sent("POST", /\/v1\/creative\/finals$/)[0]!.headers!["x-peaks-quote-words"]).toBe("q-open_words-v1");
  });

  it("a viewer compares and cannot finish", async () => {
    role = false;
    await atPick();
    expect(text()).toContain("Ask an editor to finish this");
    expect(button(/Continue with|Skip editing|Make 2 more/)).toBeUndefined();
    await press(/Compare with your photo/);
    expect(text()).toContain("Look closely at small details");
  });
});

describe("edit", () => {
  it("opens the words with their price, then saves typing once, against the version before it", async () => {
    await atEdit();
    const open = sent("POST", /\/previews\/v1\/open$/);
    expect(open).toHaveLength(1);
    expect(open[0]!.body).toEqual({ part: "words" });
    expect(open[0]!.headers!["x-peaks-quote"]).toBe("q-open_words-v1");
    expect(open[0]!.headers!["Idempotency-Key"]).toBeTruthy();
    await type(headlineBox(), "Christmas");
    await type(headlineBox(), "Christmas is here");
    expect(tweaks()).toHaveLength(0);
    await wait(900);
    expect(tweaks()).toEqual([{ baseVersion: 1, op: { op: "words.set", part: "headline", text: "Christmas is here" } }]);
  });

  it("never runs two saves at once: the second takes the version the first left", async () => {
    await atEdit();
    let release = () => {};
    holdTweak = new Promise<void>((r) => (release = r));
    await type(headlineBox(), "One");
    await wait(900);
    await type(smallBox(), "Two");
    await wait(900);
    expect(tweaks()).toHaveLength(1);
    holdTweak = null;
    await act(async () => release());
    await tick(20);
    expect(tweaks().map((t) => t.baseVersion)).toEqual([1, 2]);
  });

  it("asks whether a new offer is real, and saves it once confirmed", async () => {
    await atEdit();
    tweakRefusals = [new ApiError("OFFER_NOT_IN_PLAN", "offer", 422)];
    await type(headlineBox(), "20% off hampers");
    await wait(900);
    expect(text()).toContain("You’ve added an offer that wasn’t in the plan. Is it real, and can customers get it?");
    expect(button(/^Make it in full quality/)!.parentElement!.className).toContain("invisible");
    await press(/Yes, it’s a real offer/);
    expect(tweaks()[1]!.op).toEqual({ op: "words.set", part: "headline", text: "20% off hampers", offerConfirmed: true });
  });

  it("says when the ad was changed somewhere else", async () => {
    await atEdit();
    tweakRefusals = [new ApiError("VERSION_CONFLICT", "x", 409)];
    await type(headlineBox(), "Mine");
    await wait(900);
    expect(text()).toContain("This was just changed by someone else. Showing the latest.");
    expect(headlineBox().value).toBe(HEADLINES[0]);
  });

  it("saves what was typed when the screen is left before the pause", async () => {
    await atEdit();
    await type(headlineBox(), "Leaving");
    await press(/Back to the four ads/);
    expect(tweaks()).toEqual([{ baseVersion: 1, op: { op: "words.set", part: "headline", text: "Leaving" } }]);
  });

  it("saves what was typed before using the ad", async () => {
    await atEdit();
    await type(headlineBox(), "Last word");
    await press(/^Make it in full quality · 400 Peaks$/);
    const order = calls.filter((c) => /\/tweak$|\/v1\/creative\/finals$/.test(c.path)).map((c) => c.path.split("/").pop());
    expect(order).toEqual(["tweak", "finals"]);
  });

  it("moves a part with the arrow keys", async () => {
    await atEdit();
    const part = host.querySelector<HTMLElement>('[data-part="headline"]')!;
    expect(part.getAttribute("aria-label")).toBe("Headline. Drag it, or use the arrow keys.");
    await act(async () => void part.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    await wait(600);
    const op = tweaks()[0]!.op;
    expect(op).toMatchObject({ op: "part.move", part: "headline", y: 0.1 });
    expect(op.x as number).toBeCloseTo(0.1 + 8 / 1024, 6);
  });
});

describe("not enough Peaks", () => {
  it("says what changing the words costs, and what using the ad as it is needs", async () => {
    balance = 130;
    await atPick();
    await press(/Continue with this one/);
    expect(text()).toContain("Changing the words costs 190 Peaks. You have 130 Peaks. The ad can still be used as it is once you have 400 Peaks.");
    expect(button(/Change the words/)).toBeUndefined();
    expect(button(/Add Peaks/)).toBeTruthy();
  });
});

describe("several posts", () => {
  const atPosts = async () => {
    await atPick();
    await act(async () => boxes()[0]!.click());
    await act(async () => boxes()[1]!.click());
    await tick(20);
    await press(/Skip editing · 800 Peaks/);
    await tick(30);
  };
  const committed = () => sent("POST", /\/v1\/scheduler\/plans$/);

  it("gives each ad its own words and day, and schedules each by itself", async () => {
    await atPosts();
    expect(text()).toContain("2 posts are ready. Are they right?");
    const areas = [...host.querySelectorAll("textarea")];
    expect(areas.map((a) => a.value)).toEqual([`${HEADLINES[0]}\nPacked by hand`, `${HEADLINES[1]}\nPacked by hand`]);
    expect(text()).toMatch(FRI);
    expect(text()).toMatch(MON);
    expect(text()).toContain("the same Christmas hamper twice in a day");
    await press(/Approve and schedule both · free/);
    await tick(30);
    expect(committed()).toHaveLength(2);
    expect(committed().map((c) => c.headers!["Idempotency-Key"])).toEqual(["studio-easy-f-v1-0", "studio-easy-f-v2-0"]);
    expect(text()).toContain("2 posts are scheduled");
    expect(text()).toContain("They go to Instagram by themselves");
  });

  it("keeps the one that went, and tries only the other again", async () => {
    await atPosts();
    refuseCaption = HEADLINES[1]!;
    await press(/Approve and schedule both/);
    await tick(30);
    expect(text()).toContain("One post wasn't scheduled. The others are.");
    expect(text()).toContain("Instagram did not take this one.");
    expect(committed()).toHaveLength(2);
    refuseCaption = null;
    await press(/Try again/);
    await tick(30);
    expect(committed()).toHaveLength(3);
    expect(committed()[2]!.headers!["Idempotency-Key"]).toBe("studio-easy-f-v2-0");
    expect(text()).toContain("2 posts are scheduled");
  });

  it("starts the one still to post after the day already taken, on a later visit", async () => {
    await atPosts();
    refuseCaption = HEADLINES[1]!;
    await press(/Approve and schedule both/);
    await tick(30);
    view = { ...view!, versions: [{ id: "ver-f-v1", finalId: "f-v1", state: "scheduled" }] };
    await act(async () => root.unmount());
    host.remove();
    await mount();
    await tick(30);
    expect(text()).toContain("Ready to post. Is this right?");
    expect(text()).toMatch(MON);
    expect(text()).not.toMatch(FRI);
  });

  it("leaves one out", async () => {
    await atPosts();
    await press(/Don't post this one/);
    expect(text()).toContain("Ready to post. Is this right?");
    await press(/Approve and schedule · free/);
    await tick(30);
    expect(committed()).toHaveLength(1);
  });
});

/** The page reads the creative again, as when the window is looked at again. */
const reread = async () => {
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  await tick(30);
  focusManager.setFocused(undefined);
};
const useBoth = async () => {
  await atPick();
  await act(async () => boxes()[0]!.click());
  await act(async () => boxes()[1]!.click());
  await tick(20);
  await press(/Skip editing · (800|990) Peaks/);
  await tick(30);
};
const finalsSent = () => sent("POST", /\/v1\/creative\/finals$/).map((c) => (c.body as { items: Obj[] }).items.map((i) => i.previewId));

describe("used ads are not lost", () => {
  it("stays on the full-quality screen while an ad is still having its words set, then offers both", async () => {
    resets = new Set(["v1"]);
    await useBoth();
    expect(text()).toContain("Making the full-quality pictures");
    expect(text()).not.toContain("Ready to post");
    view = { ...view!, jobs: [], finals: [{ id: "f-v1", previewId: "v1", state: "ready" }, ...(view!.finals as Obj[])] };
    setPreview("v1", { state: "final_ready" });
    await reread();
    expect(text()).toContain("2 posts are ready. Are they right?");
  });

  it("says which ad was not started and why, and makes it again", async () => {
    finalsRefused = { code: "CREDITS_EXHAUSTED", message: "You're out of Peaks." };
    await useBoth();
    expect(text()).toContain("Ready to post. Is this right?");
    expect(text()).toContain("“The first hamper” wasn’t started. You're out of Peaks.");
    await press(/Make it again · 400 Peaks/);
    await tick(30);
    expect(finalsSent().at(-1)).toEqual(["v2"]);
    expect(text()).toContain("2 posts are ready. Are they right?");
    expect(text()).not.toContain("wasn’t started");
  });

  it("names an ad whose final did not come through, and offers it again", async () => {
    finalsFail = new Set(["v2"]);
    await useBoth();
    expect(text()).toContain("“The first hamper” didn’t come through. You weren’t charged for it.");
    await press(/Make it again · 400 Peaks/);
    await tick(30);
    expect(finalsSent().at(-1)).toEqual(["v2"]);
    expect(text()).toContain("2 posts are ready. Are they right?");
  });

  it("does not end the posting screen when everything reads as sent", async () => {
    await useBoth();
    view = { ...view!, versions: [{ id: "a", finalId: "f-v1", state: "scheduled" }, { id: "b", finalId: "f-v2", state: "scheduled" }] };
    await reread();
    expect(text()).toContain("2 posts are ready. Are they right?");
  });
});

describe("edit faults", () => {
  it("says nothing of a failed lift when the press was refused", async () => {
    await atPick();
    await press(/Continue with this one/);
    openRefused = new ApiError("QUOTE_NOT_HONOURED", "price", 409);
    await press(/Change the words/);
    await press(/^Retry$/);
    expect(text()).not.toContain("We couldn't lift the words");
    expect(button(/^Change the words · 190 Peaks/)).toBeTruthy();
  });

  it("keeps the price on the button that tries a failed lift again", async () => {
    await atPick();
    await press(/Continue with this one/);
    openFails = true;
    await press(/Change the words/);
    expect(text()).toContain("We couldn't lift the words off this ad. You weren't charged.");
    const again = button(/^Try again · 190 Peaks/);
    expect(again).toBeTruthy();
    expect(again!.querySelector("svg, img")).toBeTruthy();
  });

  it("holds the colours, headlines and dragging while something is being lifted", async () => {
    await atEdit();
    view = { ...view!, jobs: [{ id: "o", kind: "open_product", state: "running", done: 0, total: 1, pictures: [{ id: "v1", state: "rendering" }] }] };
    setPreview("v1", { state: "rendering" });
    await reread();
    expect(headlineBox().disabled).toBe(true);
    const colours = [...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Headline colour"] button')];
    expect(colours.every((b) => b.disabled)).toBe(true);
    expect(button(/^Open early$/) as HTMLButtonElement).toHaveProperty("disabled", true);
    await act(async () => void host.querySelector('[data-part="headline"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    await wait(600);
    expect(tweaks()).toHaveLength(0);
  });

  it("asks for the background once more when it cannot be loaded, then says so", async () => {
    await atEdit();
    const plate = () => host.querySelector<HTMLImageElement>('img[src="https://x/plate.jpg"]')!;
    const before = sent("GET", /\/layers$/).length;
    await act(async () => void plate().dispatchEvent(new Event("error")));
    await tick(20);
    await act(async () => void plate().dispatchEvent(new Event("error")));
    await tick(20);
    await act(async () => void plate().dispatchEvent(new Event("error")));
    await tick(20);
    expect(sent("GET", /\/layers$/)).toHaveLength(before + 1);
    expect(text()).toContain("We couldn't read the parts of this ad.");
  });

  it("draws the logo with the layers, and the designed colour on As designed", async () => {
    await atPick();
    setPreview("v1", { ad: adOf(0, { opened: { words: true, product: false }, designedColour: { headline: "#aa3311", offer: null } }) });
    await reread();
    await press(/Continue with this one/);
    await tick(20);
    expect(host.querySelector('img[src="https://x/logo.png"]')).toBeTruthy();
    const swatch = host.querySelector<HTMLElement>('[aria-label="Headline colour"] button[aria-label="As designed"] span')!;
    expect(swatch.style.background).toBe("rgb(170, 51, 17)");
  });

  it("keeps everything but Use open while the price is on its way", async () => {
    let release = () => {};
    holdQuote = new Promise<void>((r) => (release = r));
    await atPick();
    await act(async () => boxes()[1]!.click());
    await act(async () => boxes()[2]!.click());
    await tick(20);
    expect((button(/Skip editing · 800 Peaks/) as HTMLButtonElement).disabled).toBe(true);
    expect((button(/Make 2 more/) as HTMLButtonElement).disabled).toBe(false);
    release();
    await tick(20);
  });

  it("opens the Edit screen of the ad an address names", async () => {
    view = ready();
    query = "edit=c1&ad=v2";
    await mount();
    await tick(30);
    expect(text()).toContain("Edit your ad");
    expect(button(/Make it in full quality · 400 Peaks/)).toBeTruthy();
    expect(host.querySelector<HTMLImageElement>('[data-slot="studio-ads-canvas"] img')!.getAttribute("src")).toBe("https://x/2.jpg");
  });
});

describe("what came through", () => {
  it("is said only of a press that made previews", async () => {
    view = { ...ready(), lastPress: { kind: "open_words", state: "done", delivered: 0, dropped: 0, failed: 1, charged: null } };
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    expect(text()).not.toMatch(/came through/i);
  });
});

/** A creative whose first ad is made and already scheduled. */
const oneSent = () => ({ ...ready(), status: "has_final", previews: [preview(0, { state: "final_ready" }), preview(1), preview(2), preview(3)], finals: [{ id: "f-v1", previewId: "v1", state: "ready" }], versions: [{ id: "a", finalId: "f-v1", state: "scheduled" }] });
const stored = () => JSON.parse(store.get("studio.easy.u1.b1") ?? "null") as Obj | null;

describe("what happens next", () => {
  it("keeps the work when an ad is used from a linked Edit screen", async () => {
    view = oneSent();
    query = "edit=c1&ad=v2";
    await mount();
    let release = () => {};
    holdReadsAfterFinals = new Promise<void>((r) => (release = r));
    await press(/Make it in full quality · 400 Peaks/);
    await tick(30);
    expect(stored()?.creativeId).toBe("c1");
    holdReadsAfterFinals = null;
    await act(async () => release());
    await tick(30);
    expect(text()).toContain("Ready to post. Is this right?");
    expect(stored()?.creativeId).toBe("c1");
  });

  it("goes back from a linked Edit screen to the ads that are left", async () => {
    view = oneSent();
    query = "edit=c1&ad=v2";
    await mount();
    await press(/Back to the/);
    expect(text()).toContain("Your ads are ready. Tick the ones you like.");
    expect(stored()?.creativeId).toBe("c1");
  });

  it("does not offer a posted ad again from a link to it", async () => {
    view = oneSent();
    query = "edit=c1&ad=v1";
    await mount();
    await tick(30);
    expect(text()).not.toContain("Ready to post");
    expect(text()).not.toContain("Edit your ad");
    expect(stored()?.fromCreative).toBeUndefined();
  });

  it("uses a link once: another business opens Make as usual", async () => {
    view = ready();
    query = "edit=c1&ad=v2";
    await mount();
    query = "";
    businessId = "b2";
    calls.length = 0;
    await rerender();
    await tick(30);
    expect(text()).not.toContain("Edit your ad");
    // (b2's own draft is made as usual; nothing of the link is in it)
    expect(JSON.parse(store.get("studio.easy.u1.b2") ?? "null")?.fromCreative).toBeUndefined();
  });

  it("waits between the words being set and the final, and does not call the ad missing", async () => {
    resets = new Set(["v1"]);
    await useBoth();
    view = { ...view!, jobs: [] };
    setPreview("v1", { state: "shortlisted", ad: adOf(0, { opened: { words: true, product: false }, needsReset: false }) });
    await reread();
    expect(text()).toContain("Making the full-quality pictures");
    expect(text()).not.toContain("made");
    view = { ...view!, finals: [{ id: "f-v1", previewId: "v1", state: "ready" }, ...(view!.finals as Obj[])] };
    setPreview("v1", { state: "final_ready" });
    await wait(2300);
    expect(text()).toContain("2 posts are ready. Are they right?");
  });

  it("keeps the other ready ad beside the one made again, when this browser does not know what was pressed", async () => {
    view = { ...ready(), status: "has_final", previews: [preview(0, { state: "final_failed" }), preview(1, { state: "final_ready" }), preview(2), preview(3)], finals: [{ id: "f-v1", previewId: "v1", state: "failed" }, { id: "f-v2", previewId: "v2", state: "ready" }] };
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await press(/Make it again/);
    await tick(30);
    expect(text()).toContain("2 posts are ready. Are they right?");
  });

  it("keeps the words and channel typed for the other ads when one is made again", async () => {
    finalsFail = new Set(["v2"]);
    await useBoth();
    await type(host.querySelector("textarea")!, "My own words");
    await press(/Make it again/);
    await tick(30);
    expect(text()).toContain("2 posts are ready");
    expect(host.querySelector("textarea")!.value).toBe("My own words");
  });

  it("does not say nothing was charged when the words were", async () => {
    finalsFail = new Set(["v2"]);
    await useBoth();
    setPreview("v2", { ad: adOf(1, { opened: { words: true, product: false } }) });
    await reread();
    expect(text()).toContain("Its words were set and charged. Only the full-quality picture wasn’t made");
    expect(text()).not.toContain("You weren’t charged for it.");
  });

  it("names the missing ads on the pick screen too", async () => {
    view = { ...ready(), status: "has_final", previews: [preview(0, { state: "final_failed" }), preview(1), preview(2), preview(3)], finals: [{ id: "f-v1", previewId: "v1", state: "failed" }] };
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    expect(text()).toContain("Your ads are ready");
    expect(text()).toContain("“Christmas has landed” didn’t come through.");
    // Each missing ad says what was charged: no second line says nothing was.
    expect(text()).not.toContain("You weren't charged.");
  });

  it("still knows a lift failed when the press was never answered", async () => {
    await atPick();
    await press(/Continue with this one/);
    openRefused = new ApiError("NETWORK", "gone", 0);
    await press(/Change the words/);
    await reread();
    setPreview("v1", { state: "ready" });
    await wait(2300);
    expect(text()).toContain("We couldn't lift the words off this ad.");
  });
});

describe("a final that could not start after the words were set", () => {
  it("says the ad's own reason at once, as the api wrote it", async () => {
    resets = new Set(["v1"]);
    await useBoth();
    const message = "You need 400 and have 0. Your words are set. The full-quality picture wasn't charged.";
    view = { ...view!, jobs: [] };
    setPreview("v1", { state: "shortlisted", ad: adOf(0, { opened: { words: true, product: false }, needsReset: false, finalRefused: { code: "CREDITS_EXHAUSTED", message } }) });
    await reread();
    expect(text()).not.toContain("Making the full-quality pictures");
    expect(text()).toContain(`wasn’t made in full quality. ${message}`);
  });
});

describe("the steps: Pick, Edit, Post", () => {
  const stepNow = () => host.querySelector('[aria-current="step"] b')?.textContent ?? null;
  const hearts = () => sent("POST", /\/shortlist$/).map((c) => [c.path.split("/")[5], (c.body as { on: boolean }).on]);
  const rows = () => [...host.querySelectorAll('[aria-label="The ads you picked"] button')].map((b) => b.textContent);
  const made = () => sent("POST", /\/v1\/creative\/finals$/);
  const tick2 = async () => {
    await act(async () => boxes()[0]!.click());
    await act(async () => boxes()[1]!.click());
    await tick(20);
  };
  const atEdit2 = async () => {
    await atPick();
    await tick2();
    await press(/^Continue with 2 ads$/);
    await tick(30);
  };
  /** Leaves and comes back, as a reload does. */
  const reload = async () => {
    await act(async () => root.unmount());
    host.remove();
    await mount();
    await tick(30);
  };

  it("Continue is free and touches nothing: Edit opens with the ticked ads in a row", async () => {
    await atPick();
    expect(stepNow()).toBe("1. Pick");
    await tick2();
    await press(/^Continue with 2 ads$/);
    await tick(30);
    expect(stepNow()).toBe("2. Edit");
    expect(text()).toContain("Edit your ads: 1 of 2");
    expect(rows()).toEqual(["Our pickEditing now", "Ad 2To look at"]);
    expect(hearts()).toEqual([]);
    expect(made()).toHaveLength(0);
    expect(text()).toContain("Nothing is charged for this step. Your edits save by themselves.");
    expect(document.activeElement?.id).toBe("studio-easy-edit");
  });

  it("marks each ad ready, then makes them all with one press", async () => {
    await atEdit2();
    await press(/^This one is ready\. Next ad$/);
    expect(text()).toContain("Edit your ads: 2 of 2");
    expect(rows()).toEqual(["Our pick✓ Ready", "Ad 2Editing now"]);
    expect(made()).toHaveLength(0);
    expect(hearts()).toEqual([]);
    await press(/^Make both in full quality · 800 Peaks$/);
    await tick(30);
    expect(hearts()).toEqual([["v1", true], ["v2", true]]);
    expect(made()).toHaveLength(1);
    expect((made()[0]!.body as { items: Obj[] }).items.map((i) => i.previewId)).toEqual(["v1", "v2"]);
    expect(stepNow()).toBe("3. Post");
    expect(text()).toContain("2 posts are ready. Are they right?");
    expect(document.activeElement?.id).toBe("studio-easy-post");
  });

  it("is one ad: no row, one button, and nothing to leave out", async () => {
    await atPick();
    await press(/^Continue with this one$/);
    await tick(30);
    expect(text()).toContain("Edit your ad");
    expect(rows()).toEqual([]);
    expect(button(/^Leave this one out$/)).toBeUndefined();
    expect(button(/^Make it in full quality · 400 Peaks$/)).toBeTruthy();
  });

  it("leaves one out, and Back keeps the rest ticked", async () => {
    await atEdit2();
    await press(/^Leave this one out$/);
    await tick(20);
    expect(hearts()).toEqual([]);
    expect(rows()).toEqual([]);
    expect(button(/^Make it in full quality/)).toBeTruthy();
    await press(/^Back to the four ads$/);
    expect(stepNow()).toBe("1. Pick");
    expect(boxes().map((b) => b.checked)).toEqual([false, true, false, false]);
  });

  it("comes back at the step left, with the ticks and the ready marks", async () => {
    await atEdit2();
    await press(/^This one is ready\. Next ad$/);
    await reload();
    expect(text()).toContain("Edit your ads: 2 of 2");
    expect(rows()).toEqual(["Our pick✓ Ready", "Ad 2Editing now"]);
  });

  it("on another device starts at Pick with the hearted ads ticked", async () => {
    view = { ...ready(), previews: [preview(0), preview(1, { state: "shortlisted", liked: true }), preview(2), preview(3)] };
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await tick(20);
    expect(stepNow()).toBe("1. Pick");
    expect(boxes().map((b) => b.checked)).toEqual([false, true, false, false]);
  });

  it("saves every ad's edits before the one press, not only the one on show", async () => {
    await atEdit2();
    await press(/Change the words/);
    await tick(20);
    await type(headlineBox(), "Typed on the first");
    await press(/^Ad 2/);
    await tick(20);
    await press(/^This one is ready\. Next ad$/);
    await press(/^Make both in full quality/);
    await tick(30);
    const order = calls.filter((c) => /\/tweak$|\/v1\/creative\/finals$/.test(c.path)).map((c) => c.path.split("/").pop());
    expect(order).toEqual(["tweak", "finals"]);
  });

  it("buys nothing while an ad has an unanswered offer question, and goes to that ad", async () => {
    await atEdit2();
    await press(/^This one is ready\. Next ad$/);
    await press(/^Our pick/);
    await press(/Change the words/);
    await tick(20);
    tweakRefusals = [new ApiError("OFFER_NOT_IN_PLAN", "offer", 422)];
    await type(headlineBox(), "20% off");
    await wait(900);
    await press(/^Ad 2/);
    await press(/^Make both in full quality/);
    await tick(30);
    expect(made()).toHaveLength(0);
    expect(text()).toContain("Edit your ads: 1 of 2");
    expect(text()).toContain("Our pick has an offer to confirm before it can be made.");
    expect(button(/Yes, it’s a real offer/)).toBeTruthy();
  });

  it("waits for words still being lifted on another ad, and says so", async () => {
    view = { ...ready(), previews: [preview(0), preview(1, { state: "rendering", ad: adOf(1) }), preview(2), preview(3)] };
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true, ticks: ["v1", "v2"], round: { step: "edit", picked: ["v1", "v2"], ready: ["v2"], current: "v1" } }));
    await mount();
    await tick(30);
    expect(rows()).toEqual(["Our pickEditing now", "Ad 2Lifting the words…"]);
    expect((button(/^Make both in full quality/) as HTMLButtonElement).disabled).toBe(true);
    expect(text()).toContain("Ad 2 is still being worked on. The button is ready when it is.");
  });

  it("has no steps on the classic page", async () => {
    designed = false;
    view = creative({ brief: { productIds: ["p1"], count: 4, format: "feed" }, status: "previews_ready", previews: [0, 1].map((i) => preview(i, { ad: null })) });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await tick(20);
    expect(host.querySelector('[data-slot="studio-ads-steps"]')).toBeNull();
  });
});

const STUCK = "Shorten the words on this ad first: they don't fit, so it can't be made in full quality yet. Changing them is free.";
/** Words opened that did not fit as live text: the api says both `needsReset` and why. */
const stuckAd = () => adOf(0, { headline: "क्रिसमस आ गया है", opened: { words: true, product: false }, needsReset: true, finalRefused: { code: "AD_WORDS_TOO_LONG", message: STUCK } });

describe("words that did not fit in a script set again", () => {
  const made = () => sent("POST", /\/v1\/creative\/finals$/);
  const stuck = async (session: Obj = {}) => {
    view = ready();
    setPreview("v1", { state: "shortlisted", liked: true, ad: stuckAd() });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true, ...session }));
    await mount();
    await tick(30);
  };
  const onEdit = { ticks: ["v1"], round: { step: "edit", picked: ["v1"], ready: [], current: "v1" } };

  it("says so at the field to shorten, leaves the words' price out, and buys nothing", async () => {
    await stuck(onEdit);
    expect(text()).toContain(STUCK);
    expect(headlineBox().getAttribute("aria-invalid")).toBe("true");
    expect(smallBox().getAttribute("aria-invalid")).not.toBe("true");
    await press(/^Make it in full quality · 400 Peaks$/);
    await tick(30);
    expect(made()).toHaveLength(0);
    expect(text()).toContain("The words on Our pick are too long. Make them shorter first.");
    expect(document.activeElement).toBe(headlineBox());
  });

  it("shortened and pressed at once: saved, hearted again and made in the one press", async () => {
    await stuck(onEdit);
    await type(headlineBox(), "क्रिसमस");
    await press(/^Make it in full quality · 400 Peaks$/);
    await tick(30);
    const order = calls.filter((c) => /\/(tweak|shortlist|finals)$/.test(c.path)).map((c) => c.path.split("/").pop());
    expect(order).toEqual(["tweak", "shortlist", "finals"]);
    expect(made()[0]!.headers?.["x-peaks-quote-words"]).toBeUndefined();
  });

  it("Skip editing opens that ad to be shortened instead of being refused", async () => {
    await stuck();
    await press(/^Skip editing/);
    await tick(30);
    expect(made()).toHaveLength(0);
    expect(text()).toContain("Edit your ad");
    expect(text()).toContain(STUCK);
  });
});

describe("the button words", () => {
  const buttonBox = () => host.querySelector<HTMLInputElement>('input[id$="-cta"]');

  it("has a third field only for an ad with a button, once its words are open", async () => {
    await atEdit();
    expect(buttonBox()).toBeNull();
  });

  it("has none while the words are still in the picture", async () => {
    view = ready();
    setPreview("v1", { ad: adOf(0, { cta: "Order now" }) });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await press(/^Continue with this one$/);
    await tick(30);
    expect(buttonBox()).toBeNull();
  });

  it("is saved like the small line, and stays when emptied", async () => {
    view = ready();
    setPreview("v1", { ad: adOf(0, { cta: "Order now", designedCta: "Order now", opened: { words: true, product: false } }) });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await press(/^Continue with this one$/);
    await tick(30);
    expect(host.querySelector(`label[for="${buttonBox()!.id}"]`)?.textContent).toBe("Button words");
    await type(buttonBox()!, "");
    await wait(900);
    expect(tweaks().at(-1)!.op).toEqual({ op: "words.set", part: "cta", text: "" });
    expect(buttonBox()!.value).toBe("");
    expect(text()).toContain("The button words are empty, so they won’t show.");
  });
});

const finalsMade = () => sent("POST", /\/v1\/creative\/finals$/);
const atEditTwo = async () => {
  await atPick();
  await act(async () => boxes()[0]!.click());
  await act(async () => boxes()[1]!.click());
  await tick(20);
  await press(/^Continue with 2 ads$/);
  await tick(30);
};
const held = () => {
  let go = () => {};
  const promise = new Promise<void>((r) => (go = r));
  return { promise, go: async () => {
    await act(async () => go());
    await tick(40);
  } };
};

describe("no paid press past a change that is not saved", () => {
  const boom = () => new ApiError("SERVER", "boom", 500);

  it("buys nothing while a closed ad has a save that failed, and goes to it", async () => {
    view = ready();
    setPreview("v1", { state: "shortlisted", liked: true, ad: adOf(0, { opened: { words: true, product: false } }) });
    setPreview("v2", { state: "shortlisted", liked: true });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true, ticks: ["v1", "v2"], round: { step: "edit", picked: ["v1", "v2"], ready: ["v1", "v2"], current: "v1" } }));
    await mount();
    await tick(30);
    const slow = held();
    holdTweak = slow.promise;
    tweakRefusals = [boom()];
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Brand green"]')!.click());
    await press(/^Ad 2/);
    holdTweak = null;
    await slow.go();
    await press(/^Make both in full quality/);
    await tick(30);
    expect(finalsMade()).toHaveLength(0);
    expect(text()).toContain("Edit your ads: 1 of 2");
    expect(text()).toContain("A change on Our pick wasn’t saved.");
  });

  it("holds the row, Leave this one out, Back and the boxes while the one press is on its way", async () => {
    await atEditTwo();
    await press(/^This one is ready\. Next ad$/);
    await press(/Change the words/);
    await tick(20);
    const slow = held();
    holdTweak = slow.promise;
    await type(headlineBox(), "Typed just before");
    await press(/^Make both in full quality/);
    for (const name of [/^Our pick/, /^Leave this one out$/, /^Back to the four ads$/]) expect((button(name) as HTMLButtonElement).disabled).toBe(true);
    expect(headlineBox().disabled).toBe(true);
    holdTweak = null;
    await slow.go();
    expect(finalsMade()).toHaveLength(1);
  });

  it("Skip editing stops at an unanswered offer and opens that ad", async () => {
    await atEdit();
    tweakRefusals = [new ApiError("OFFER_NOT_IN_PLAN", "offer", 422)];
    await type(headlineBox(), "20% off");
    await wait(900);
    await press(/^Back to the four ads$/);
    await press(/^Skip editing/);
    await tick(30);
    expect(finalsMade()).toHaveLength(0);
    expect(text()).toContain("Edit your ad");
    expect(text()).toContain("Our pick has an offer to confirm before it can be made.");
  });

  it("a failed save on a stuck ad gives its reason", async () => {
    view = ready();
    setPreview("v1", { state: "shortlisted", liked: true, ad: stuckAd() });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true, ticks: ["v1"], round: { step: "edit", picked: ["v1"], ready: [], current: "v1" } }));
    await mount();
    await tick(30);
    tweakRefusals = [boom()];
    await type(headlineBox(), "क्रिसमस");
    await wait(900);
    expect(text()).toContain("We couldn't save that change.");
  });
});

describe("after the press", () => {
  it("clears the round when the answer is lost and the finals are there", async () => {
    await atEditTwo();
    await press(/^This one is ready\. Next ad$/);
    finalsLost = true;
    await press(/^Make both in full quality/);
    await tick(40);
    await wait(100);
    expect(text()).toContain("2 posts are ready");
    expect(finalsMade()).toHaveLength(1);
  });

  it("says on Pick that an ad waits to be posted, and goes there", async () => {
    view = { ...ready(), status: "has_final", previews: [preview(0, { state: "final_ready" }), preview(1), preview(2), preview(3)], finals: [{ id: "f-v1", previewId: "v1", state: "ready" }] };
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true, using: ["v1"], round: { step: "edit", picked: ["v2"], ready: [], current: "v2" } }));
    await mount();
    await tick(30);
    await press(/^Back to the/);
    expect(text()).toContain("1 ad is ready to post.");
    await press(/^Go to Post$/);
    await tick(30);
    expect(text()).toContain("Ready to post. Is this right?");
  });

  it("a refused lift stays with its own ad", async () => {
    await atEditTwo();
    const slow = held();
    holdOpen = slow.promise;
    openRefused = new ApiError("CREDITS_EXHAUSTED", "You need 190 Peaks.", 402);
    await press(/Change the words/);
    await press(/^Ad 2/);
    await slow.go();
    expect(text()).toContain("Edit your ads: 2 of 2");
    expect(text()).not.toContain("You need 190");
    expect(button(/^Try again$/)).toBeUndefined();
    await press(/^Our pick/);
    expect(text()).toContain("You need 190");
    expect(sent("POST", /\/open$/)).toHaveLength(1);
  });
});

describe("designed button words", () => {
  it("keeps the field after it was emptied and opened again, with colours like the small line", async () => {
    view = ready();
    setPreview("v1", { ad: adOf(0, { cta: "Order now", designedCta: "Order now", opened: { words: true, product: false } }) });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await press(/^Continue with this one$/);
    await tick(30);
    expect(host.querySelector('input[id$="-cta"]')).not.toBeNull();
    const group = host.querySelector('[aria-label="Button words colour"]')!;
    await act(async () => group.querySelector<HTMLButtonElement>('[aria-label="Brand green"]')!.click());
    await tick(20);
    expect(tweaks().at(-1)!.op).toEqual({ op: "words.colour", part: "cta", paletteKey: "primary" });
    expect(group.querySelector('[aria-label="Brand green"]')!.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("retries", () => {
  it("a tick after a refused Skip editing drops its Try again, which held the old ticks", async () => {
    await atPick();
    await act(async () => boxes()[0]!.click());
    await tick(20);
    finalsError = new ApiError("INTERNAL", "Something went wrong.", 500);
    await press(/^Skip editing/);
    await tick(30);
    expect(button(/^Try again$/)).toBeTruthy();
    await act(async () => boxes()[1]!.click());
    await tick(20);
    expect(button(/^Try again$/)).toBeUndefined();
  });

  it("a lift drops the line that stopped the press before", async () => {
    await atEditTwo();
    await press(/^This one is ready\. Next ad$/);
    await press(/^Our pick/);
    await press(/Change the words/);
    await tick(20);
    tweakRefusals = [new ApiError("OFFER_NOT_IN_PLAN", "offer", 422)];
    await type(headlineBox(), "20% off");
    await wait(900);
    await press(/^Ad 2/);
    await press(/^Make both in full quality/);
    await tick(30);
    expect(text()).toContain("has an offer to confirm");
    await press(/Yes, it’s a real offer/);
    await tick(20);
    await press(/^Move or resize/);
    await tick(20);
    expect(text()).not.toContain("has an offer to confirm");
  });

  it("has no colour to press on a line with no words", async () => {
    await atEdit();
    await type(smallBox(), "");
    await wait(900);
    const swatches = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Small line colour"] button')];
    expect(swatches.length).toBeGreaterThan(0);
    expect(swatches.every((b) => b.disabled)).toBe(true);
    expect([...host.querySelectorAll<HTMLButtonElement>('[aria-label="Headline colour"] button')].some((b) => b.disabled)).toBe(false);
  });

  it("holds the paid lift while the edits are being saved", async () => {
    await atEditTwo();
    await press(/Change the words/);
    await tick(20);
    const slow = held();
    holdTweak = slow.promise;
    await type(headlineBox(), "Typed just before");
    await press(/^This one is ready\. Next ad$/);
    expect((button(/^Move or resize/) as HTMLButtonElement).disabled).toBe(true);
    holdTweak = null;
    await slow.go();
  });
});

const heartCalls = () => sent("POST", /\/shortlist$/).map((c) => [c.path.split("/")[5], (c.body as { on: boolean }).on]);
const session = () => JSON.parse(store.get("studio.easy.u1.b1")!) as Obj;

describe("the only heart the flow gives is inside the paid press", () => {
  it("ticking, unticking, Continue, ready, leaving out and Back change no heart, the merchant's own included", async () => {
    view = ready();
    setPreview("v2", { state: "shortlisted", liked: true });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await tick(20);
    await act(async () => boxes()[0]!.click());
    await tick(20);
    await press(/^Continue with 2 ads$/);
    await tick(30);
    await press(/^This one is ready\. Next ad$/);
    await press(/^Leave this one out$/);
    await tick(20);
    await press(/^Back to the four ads$/);
    await act(async () => boxes()[0]!.click());
    await tick(20);
    expect(heartCalls()).toEqual([]);
  });

  it("the press hearts just the bought ads that lack one", async () => {
    view = ready();
    setPreview("v2", { state: "shortlisted", liked: true });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await tick(20);
    await act(async () => boxes()[0]!.click());
    await tick(20);
    await press(/^Skip editing · 800 Peaks$/);
    await tick(30);
    expect(heartCalls()).toEqual([["v1", true]]);
    expect(finalsMade()).toHaveLength(1);
  });

  it("a refused press leaves the heart it gave", async () => {
    await atEditTwo();
    await press(/^This one is ready\. Next ad$/);
    finalsError = new ApiError("INTERNAL", "Something went wrong.", 500);
    await press(/^Make both in full quality/);
    await tick(30);
    expect(heartCalls()).toEqual([["v1", true], ["v2", true]]);
  });

  it("loads a session kept with the old heart lists", async () => {
    view = ready();
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true, hearted: ["v1"], own: ["v2"], ticks: ["v1"], round: { step: "edit", picked: ["v1"], ready: [], current: "v1" } }));
    await mount();
    await tick(30);
    expect(text()).toContain("Edit your ad");
    await press(/^Back to the four ads$/);
    await act(async () => boxes()[0]!.click());
    await tick(20);
    expect(heartCalls()).toEqual([]);
    expect(session().ticks).toEqual([]);
  });
});

describe("leaving the page stops the press that was on its way", () => {
  /** Leaves, lets the slow answer come, and comes back so the after-each has a page to take down. */
  const leaveThen = async (go: () => Promise<void>) => {
    await act(async () => root.unmount());
    host.remove();
    await go();
    await mount();
  };

  it("while the edits are being saved: nothing is bought and no heart is given", async () => {
    await atEditTwo();
    await press(/^This one is ready\. Next ad$/);
    await press(/Change the words/);
    await tick(20);
    const slow = held();
    holdTweak = slow.promise;
    await type(headlineBox(), "Typed just before");
    await press(/^Make both in full quality/);
    holdTweak = null;
    await leaveThen(slow.go);
    expect(finalsMade()).toHaveLength(0);
    expect(heartCalls()).toEqual([]);
  });

  it("while another ad's edits are being saved for Skip editing: nothing is bought", async () => {
    await atEdit();
    const slow = held();
    holdTweak = slow.promise;
    await type(headlineBox(), "Typed just before");
    await press(/^Back to the four ads$/);
    await press(/^Skip editing/);
    holdTweak = null;
    await leaveThen(slow.go);
    expect(finalsMade()).toHaveLength(0);
    expect(heartCalls()).toEqual([]);
  });

  it("while the heart is being given: nothing is bought", async () => {
    await atPick();
    const slow = held();
    holdHeart = slow.promise;
    await press(/^Skip editing/);
    holdHeart = null;
    await leaveThen(slow.go);
    expect(finalsMade()).toHaveLength(0);
  });

  it("while the edits before a lift are being saved: nothing is opened", async () => {
    await atEdit();
    const slow = held();
    holdTweak = slow.promise;
    await type(headlineBox(), "Typed just before");
    await press(/^Move or resize/);
    holdTweak = null;
    await leaveThen(slow.go);
    expect(sent("POST", /\/open$/)).toHaveLength(1);
  });

  it("on the classic page too", async () => {
    designed = false;
    view = creative({ brief: { productIds: ["p1"], count: 4, format: "feed" }, status: "previews_ready", previews: [0, 1].map((i) => preview(i, { ad: null })) });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await tick(20);
    const slow = held();
    holdHeart = slow.promise;
    await press(/^Use this/);
    expect(heartCalls()).toHaveLength(1);
    holdHeart = null;
    await leaveThen(slow.go);
    expect(finalsMade()).toHaveLength(0);
  });
});

describe("an ad another screen has on its way", () => {
  it("is not bought from Make: said as on its way, with no heart and no Try again", async () => {
    await atPick();
    await act(async () => holdOnItsWay(shared, "b1", ["v1"], true));
    await press(/^Skip editing/);
    await tick(30);
    expect(finalsMade()).toHaveLength(0);
    expect(heartCalls()).toEqual([]);
    expect(text()).toContain("This is already being made. You'll be charged once.");
    expect(button(/^Try again$/)).toBeUndefined();
  });

  it("is not bought from the classic page either", async () => {
    designed = false;
    view = creative({ brief: { productIds: ["p1"], count: 4, format: "feed" }, status: "previews_ready", previews: [0, 1].map((i) => preview(i, { ad: null })) });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await tick(20);
    await act(async () => holdOnItsWay(shared, "b1", ["v1"], true));
    await press(/^Use this/);
    await tick(30);
    expect(finalsMade()).toHaveLength(0);
    expect(heartCalls()).toEqual([]);
  });
});

describe("this page's own press, once it has an answer or none", () => {
  const skip = async () => {
    await press(/^Skip editing/);
    await tick(30);
  };
  afterEach(() => onlineManager.setOnline(true));

  it("lets go at once when the api refused, so the next press is not told one is being made", async () => {
    await atPick();
    holdReadsAfterFinals = new Promise<void>(() => {});
    finalsError = new ApiError("SOMETHING", "x", 422);
    await skip();
    expect(isOnItsWay(shared, "b1", "v1")).toBe(false);
  });

  it("stays busy after a lost answer until what is there has been read", async () => {
    await atPick();
    let read = () => {};
    holdReadsAfterFinals = new Promise<void>((r) => (read = r));
    finalsLost = true;
    await skip();
    expect(text()).toContain("We didn't hear back, so we can't tell if this started.");
    expect((button(/^Skip editing/) as HTMLButtonElement).disabled).toBe(true);
    if (button(/^Try again$/)) await press(/^Try again$/);
    expect(text()).not.toContain("This is already being made.");
    expect(finalsMade()).toHaveLength(1);
    holdReadsAfterFinals = null;
    await act(async () => read());
    await tick(60);
    expect(isOnItsWay(shared, "b1", "v1")).toBe(false);
  });

  it("names the one already being made, says the rest were not started, and waits only for that one", async () => {
    await atEditTwo();
    await press(/^This one is ready\. Next ad$/);
    finalsError = new ApiError("ACT_ALREADY_RUNNING", "x", 409, undefined, { previewId: "v2" });
    await press(/^Make both in full quality/);
    await tick(40);
    expect(text()).toContain("Ad 2 is already being made. You'll be charged for it once. The rest were not started.");
    expect(session().using).toEqual(["v2"]);
  });

  it("buys nothing offline, then or later", async () => {
    await atPick();
    onlineManager.setOnline(false);
    await skip();
    expect(text()).toContain("Something went wrong. You weren't charged.");
    await act(async () => onlineManager.setOnline(true));
    await tick(60);
    expect(heartCalls()).toEqual([]);
    expect(finalsMade()).toHaveLength(0);
  });
});

describe("a press refused for a look that already has its final", () => {
  it("unticks that one, so the next press goes without it", async () => {
    await atEditTwo();
    await press(/^This one is ready\. Next ad$/);
    finalsError = new ApiError("FINAL_EXISTS", "This picture already has its final.", 409, undefined, { previewId: "v2", previewIds: ["v2"] });
    await press(/^Make both in full quality/);
    await tick(40);
    expect(text()).toContain("Ad 2: This picture already has its final. The rest were not started.");
    expect((session().round as Obj).picked).toEqual(["v1"]);
    await press(/in full quality/);
    await tick(40);
    expect((finalsMade()[1]!.body as { items: Obj[] }).items.map((i) => i.previewId)).toEqual(["v1"]);
  });
});

describe("a line that drops after the press", () => {
  afterEach(() => onlineManager.setOnline(true));
  const dropThenReturn = async (release: () => Promise<void>) => {
    onlineManager.setOnline(false);
    await release();
    await tick(60);
    expect(finalsMade()).toHaveLength(0);
    await act(async () => onlineManager.setOnline(true));
    await tick(60);
    expect(finalsMade()).toHaveLength(0);
  };

  it("buys nothing later when it drops before the ad is read again", async () => {
    await atPick();
    const slow = held();
    const flush = vi.spyOn(editorFor(shared, "c1", "v1"), "flush").mockImplementationOnce(() => slow.promise.then(() => true));
    await press(/^Skip editing/);
    await tick(10);
    await dropThenReturn(slow.go);
    flush.mockRestore();
  });

  it("buys nothing later when it drops while the ad is hearted", async () => {
    await atPick();
    const slow = held();
    holdHeart = slow.promise;
    await press(/^Skip editing/);
    await tick(10);
    await dropThenReturn(slow.go);
  });
});

describe("Pick with a look that already has its final", () => {
  const exists = () => new ApiError("FINAL_EXISTS", "This picture already has its final.", 409, undefined, { previewId: "v1", previewIds: ["v1"] });

  it("after the refusal does not offer the same ad again", async () => {
    await atPick();
    finalsError = exists();
    await press(/^Skip editing/);
    await tick(40);
    expect(text()).toContain("Already made");
    await press(/^Skip editing/);
    await tick(40);
    expect((finalsMade()[1]!.body as { items: Obj[] }).items.map((i) => i.previewId)).not.toContain("v1");
  });

  it("neither prices nor offers one the list says is made, ticked or shown", async () => {
    view = ready();
    setPreview("v1", { finalEnded: true });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true, ticks: ["v1", "v2"] }));
    await mount();
    await tick(30);
    expect(text()).toContain("Already made");
    await press(/^Skip editing/);
    await tick(40);
    expect((finalsMade()[0]!.body as { items: Obj[] }).items.map((i) => i.previewId)).toEqual(["v2"]);
  });

  it("on the classic page takes the one press off a made picture", async () => {
    designed = false;
    view = creative({ brief: { productIds: ["p1"], count: 4, format: "feed" }, status: "previews_ready", previews: [0, 1].map((i) => preview(i, { ad: null })) });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    await tick(30);
    finalsError = exists();
    await press(/^Use this/);
    await tick(40);
    await press(/^Use this/);
    await tick(40);
    expect((finalsMade()[1]!.body as { items: Obj[] }).items.map((i) => i.previewId)).toEqual(["v2"]);
  });
});
