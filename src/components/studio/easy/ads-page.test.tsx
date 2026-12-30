// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
  wordingOptions: [HEADLINES[i], "Open early"],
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
    return { action: "creative.make_final", peaks: 400 * units, units, token: `final-${units}`, expiresAt: Date.now() + 900_000, free: false };
  }
  if (p === "/v1/creative/c1/previews" && method === "POST") {
    view = creative({ status: "making_previews", jobs: [{ id: "j", kind: "previews", state: "running", done: 0, total: 4, pictures: [0, 1, 2, 3].map((i) => ({ id: `v${i + 1}`, state: "rendering" })) }], previews: [0, 1, 2, 3].map((i) => preview(i, { state: "rendering", ad: adOf(i, { stage: ["idea", "designing", "checking", "designing"][i] }) })) });
    return { creativeId: "c1", jobId: "j", setId: "s", previewIds: [], repeated: false };
  }
  if (p === "/v1/creative/studio/c1/pick") return { previewId: "v1", why: "It is closest to the pictures you have kept before: the background is plain." };
  if (/\/shortlist$/.test(p)) {
    setPreview(p.split("/")[5]!, { state: "shortlisted", liked: true });
    return { liked: true, shortlistCount: 1 };
  }
  if (p === "/v1/creative/finals") {
    const items = (body as { items: Array<{ previewId: string }> }).items;
    view = { ...view!, status: "has_final", finals: items.map((x) => ({ id: `f-${x.previewId}`, previewId: x.previewId, state: "ready" })) };
    for (const x of items) setPreview(x.previewId, { state: "final_ready" });
    return { jobId: "f", jobIds: ["f"], finals: [] };
  }
  if (/\/open$/.test(p)) {
    const id = p.split("/")[5]!;
    const part = (body as { part: "words" | "product" }).part;
    const at = previews().findIndex((x) => x.id === id);
    setPreview(id, { ad: adOf(at, { opened: { words: part === "words", product: part === "product" } }) });
    return { creativeId: "c1", jobId: "o", setId: "s", previewIds: [id], repeated: false };
  }
  if (/\/layers$/.test(p)) {
    return {
      layoutVersion: previews().find((x) => x.id === p.split("/")[5])!.layoutVersion,
      plateUrl: "https://x/plate.jpg",
      product: null,
      words: [{ part: "headline", url: "https://x/h.webp", x: 0.1, y: 0.1, w: 0.5, h: 0.2 }],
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
    const next = { ...held, layoutVersion: (held.layoutVersion as number) + 1, canUndo: true, ad: b.op.op === "words.set" ? { ...ad, [b.op.part === "headline" ? "headline" : "small"]: b.op.text } : ad };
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
  useAuth: () => ({ isAuthenticated: true, isLoading: false, user: { _id: "u1" }, org: { _id: "o1" }, business: { _id: "b1", name: "B" }, orgs: [{ _id: "o1", role: role ? "editor" : "viewer" }] }),
  useOptionalAuth: () => null,
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/dashboard/studio", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
// The two screens loaded on demand are loaded at once here.
vi.mock("next/dynamic", async () => {
  const edit = await import("./ads-edit");
  const posts = await import("./ads-posts");
  return { default: (load: () => Promise<unknown>) => (String(load).includes("ads-edit") ? edit.AdsEdit : posts.AdsPosts) };
});

const { EasyMake } = await import("./easy-page");

let root: Root;
let host: HTMLDivElement;
const tick = async (n = 8) => {
  for (let i = 0; i < n; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
const wait = async (ms: number) => {
  await act(async () => void (await new Promise((r) => setTimeout(r, ms))));
  await tick();
};
const mount = async () => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <EasyMake />
      </QueryClientProvider>,
    ),
  );
  await tick(20);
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
  await press(/Edit this one/);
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
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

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

  it("does not patch a draft saved as classic: a designed one is made", async () => {
    view = creative({ brief: { productIds: ["p1"], count: 4, format: "feed" } });
    store.set("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", asked: true }));
    await mount();
    expect(sent("PATCH", /\/brief$/)).toHaveLength(0);
    expect((sent("POST", /\/briefs$/)[0]!.body as Obj).style).toBe("ad");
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
    expect(text()).toContain("Your ads are ready. Pick one or more.");
    expect(button(/^Use this one · 400 Peaks$/)).toBeTruthy();
    await act(async () => boxes()[1]!.click());
    await tick();
    expect(button(/Use the ticked one · 400 Peaks/)).toBeTruthy();
    await act(async () => boxes()[2]!.click());
    await tick(20);
    // ★Owner, 2026-12-30: an ad that is not ticked is never faded, greyed or dimmed.
    for (const el of host.querySelectorAll('[role="group"] div, [role="group"] button, [role="group"] img')) expect(el.getAttribute("class") ?? "").not.toMatch(/opacity|grayscale|brightness|saturate/);
    await press(/Use the 2 ticked · 800 Peaks/);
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
    await press(/Use this one · 590 Peaks/);
    expect(sent("POST", /\/v1\/creative\/finals$/)[0]!.headers!["x-peaks-quote-words"]).toBe("q-open_words-v1");
  });

  it("a viewer compares and cannot finish", async () => {
    role = false;
    await atPick();
    expect(text()).toContain("Ask an editor to finish this");
    expect(button(/Use this one|Edit this one|Make 2 more/)).toBeUndefined();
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
    expect(button(/^Use this one/)!.parentElement!.className).toContain("invisible");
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
    await press(/^Use this one · 400 Peaks$/);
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
    await press(/Edit this one/);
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
    await press(/Use the 2 ticked/);
    await tick(30);
  };
  const committed = () => sent("POST", /\/v1\/scheduler\/plans$/);

  it("gives each ad its own words and day, and schedules each by itself", async () => {
    await atPosts();
    expect(text()).toContain("2 posts are ready. Are they right?");
    const areas = [...host.querySelectorAll("textarea")];
    expect(areas.map((a) => a.value)).toEqual([`${HEADLINES[0]}\nPacked by hand`, `${HEADLINES[1]}\nPacked by hand`]);
    expect(text()).toContain("Fri, 12 Dec");
    expect(text()).toContain("Mon, 15 Dec");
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
    expect(text()).toContain("Mon, 15 Dec");
    expect(text()).not.toContain("Fri, 12 Dec");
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
