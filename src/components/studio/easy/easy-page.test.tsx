// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/**
 * The simple Make page against a fake api at the real route paths, with the real hooks between: what it saves, what each priced press sends, that a lost answer never buys
 * twice, that nothing but a price button spends, and that planning shows only the lines the api sent.
 */

// A plain in-memory storage: the same on every runner.
const store = new Map<string, string>();
const memory = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() };
Object.defineProperty(window, "localStorage", { configurable: true, value: memory });
Object.defineProperty(window, "sessionStorage", { configurable: true, value: memory });

let role = true;
const calls: Array<{ method: string; path: string; body?: unknown; headers?: Record<string, string> }> = [];
const sent = (method: string, path: RegExp) => calls.filter((c) => c.method === method && path.test(c.path));
/** Priced presses only: the routes that spend. */
const spends = () => calls.filter((c) => c.method === "POST" && /\/(previews|finals)$/.test(c.path.split("?")[0]!) );

let view: Record<string, unknown> | null = null;
let suggestions: unknown[] = [];
let failSuggestions = false;
let pickAnswer: unknown = { previewId: null };
let loseNextPreviews: "no" | "lost" | "refused" = "no";
let balance = { remaining: 1000, unlimited: false, state: "active" };
let connected = true;
let finalCapability = "on";
let planCapability = "on";
let library: Record<string, unknown[]> = {};
let quoteExtra: Record<string, unknown> = {};
let loseFinals = false;
let loseMore = false;
let refusePreviews = false;
let commitFails = false;
let itemStatus: Record<string, string> = {};
let drive: { onSelect?: (a: Array<{ id: string; url: string }>) => void } = {};
let picker: { onChange?: (ids: string[], p: unknown[]) => void; max?: number } = {};
let noPlanNow = false;
/** Presses whose work is DONE but whose answer is lost. */
const loseAnswer = new Set<"previews" | "final" | "commit">();
/** Holds the answer to a route until the test lets it go. */
let holdBrief: Promise<void> | null = null;
let failRead = false;
let languageUnread = false;
/** A picture made elsewhere (another device, a teammate, Advanced): not this browser's draft. */
let elsewhere: Record<string, unknown> | null = null;
/** Holds a save of the draft, and what the api's draft really holds. */
let holdPatch: Promise<void> | null = null;
let apiHolds: string[] = [];
let failPlanList = false;
let integrationRows: unknown[] | null = null;
const purposes: Array<string | undefined> = [];
const lost = () => new ApiError("NETWORK", "no answer", 0);
/** Plans the fake scheduler holds, by Idempotency-Key: the body it was made from and the item's id. */
const plans = new Map<string, { body: string; id: string }>();

const PLAN = {
  ideaId: "i1",
  ideaKind: "festival",
  title: "A first look at your Christmas hamper",
  why: "Christmas is close and 38 hampers are in stock.",
  products: [{ id: "p1", title: "Christmas hamper", mediaId: "m1" }],
  scene: "in warm morning light",
  line: "This year's hamper is here",
  language: "en",
  channel: { key: "instagram", label: "Instagram", connected: true },
  format: "feed",
  timeZone: "Asia/Kolkata",
};

const preview = (id: string, state = "ready") => ({ id, index: 0, state, imageUrl: null, thumbUrl: null, headline: "Head", productId: "p1", productTitle: "Christmas hamper", liked: false });
const creative = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  kind: "image",
  status: "brief",
  brief: { productIds: ["p1"], count: 4, format: "feed" },
  previews: [],
  earlier: [],
  finals: [],
  versions: [],
  jobs: [],
  safetySummary: { dropped: 0, notes: [] },
  lastPress: null,
  ...over,
});

/** The plan as GET /v1/scheduler/plans gives it back: `meta` verbatim. */
function planDto(made: { body: string; id: string }) {
  const b = JSON.parse(made.body) as { meta?: unknown; timezone: string; canonicalScheduledAtUtc: string; source: unknown };
  return { _id: `plan-${made.id}`, status: "active", source: b.source, meta: b.meta, timezone: b.timezone, canonicalScheduledAtUtc: b.canonicalScheduledAtUtc };
}

async function route(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<unknown> {
  calls.push({ method, path, body, headers });
  const p = path.split("?")[0]!;
  if (p === "/v1/creative/studio/easy/suggestions") {
    if (languageUnread) throw new ApiError("LANGUAGE_NOT_READ", "I couldn't read your shop's language just now. Nothing was made or charged. Try again.", 503);
    if (failSuggestions) throw new ApiError("INTERNAL", "boom", 500);
    return { suggestions };
  }
  if (p === "/v1/creative") return { items: library[new URLSearchParams(path.split("?")[1]).get("status") ?? ""] ?? [] };
  if (p === "/v1/creative/c1/finals/f1") return { imageUrl: null };
  if (p === "/v1/creative/placements") {
    const channel = path.includes("facebook") ? "facebook" : "instagram";
    return { placements: [{ key: channel, channel, label: "Square", format: "feed", kind: "ready", width: 1080, height: 1080 }] };
  }
  if (p === "/v1/creative/c1/finals/f1/versions/render") {
    const channel = JSON.stringify(body).includes("facebook") ? "facebook" : "instagram";
    return { versions: [{ id: `ver-${channel}`, finalId: "f1", key: channel, channel, label: "Square", width: 1080, height: 1080, state: "ready" }] };
  }
  if (p.startsWith("/v1/media/product-images")) return { items: path.includes("productId=p2") ? [{ productId: "p2", productTitle: "Gift box" }] : [], imports: [] };
  if (p === "/v1/creative/c1/handoff") return { media: [{ versionId: "ver1", url: "https://x/1.jpg" }], caption: { text: "Our caption" } };
  if (p === "/v1/creative/c1/handoff/confirm") return { versions: [] };
  if (p === "/v1/scheduler/plans" && method === "GET") {
    if (failPlanList) throw new ApiError("INTERNAL", "boom", 500);
    return { plans: [...plans.values()].map(planDto), nextCursor: null };
  }
  if (p.startsWith("/v1/scheduler/plans/")) {
    const made = [...plans.values()].find((x) => p.endsWith(`plan-${x.id}`))!;
    const b = JSON.parse(made.body) as { channels: Array<{ channel: string; payload: unknown }>; canonicalScheduledAtUtc: string };
    return { plan: planDto(made), items: [{ _id: made.id, planId: `plan-${made.id}`, channel: b.channels[0]!.channel, status: itemStatus[made.id] ?? "queued", payload: b.channels[0]!.payload, scheduledAtUtc: b.canonicalScheduledAtUtc }] };
  }
  if (p === "/v1/scheduler/plans") {
    const key = headers!["Idempotency-Key"]!;
    const held = plans.get(key);
    if (held && held.body !== JSON.stringify(body)) throw new ApiError("IDEMPOTENCY_KEY_REUSED", "used", 409);
    const made = held ?? { body: JSON.stringify(body), id: `item-${plans.size + 1}` };
    plans.set(key, made);
    if (loseAnswer.delete("commit")) throw lost();
    if (commitFails) {
      commitFails = false;
      throw new ApiError("NETWORK", "no answer", 0);
    }
    return { planId: "pl", scheduledItemIds: [made.id], requestId: "r", resolvedTimes: [] };
  }
  if (p.startsWith("/v1/scheduler/items/")) return { item: { status: itemStatus[p.split("/").pop()!] ?? "queued" } };
  if (p === "/v1/creative/studio/availability") return { capabilities: { previews: "on", wholePicture: "on", final: finalCapability, easyPlan: planCapability }, proTools: false, settings: {} };
  if (p === "/v1/creative/briefs") {
    if (holdBrief) await holdBrief;
    apiHolds = (body as { productIds: string[] }).productIds;
    view = creative();
    return { creativeId: "c1", brief: { productIds: ["p1"] }, warnings: [] };
  }
  if (p === "/v1/creative/c1/brief" && (body as { productIds?: string[] }).productIds) {
    if (holdPatch) await holdPatch;
    apiHolds = (body as { productIds: string[] }).productIds;
  }
  if (p === "/v1/creative/c1/brief") return { brief: {}, warnings: [] };
  if (p === "/v1/creative/c9") return elsewhere;
  if (p === "/v1/creative/c9/quote") return { totalPeaks: 120, main: { action: "x", peaks: 120, token: "q9", expiresAt: Date.now() + 900_000 }, cutout: null };
  if (p === "/v1/creative/studio/c9/pick") return { previewId: null };
  if (p === "/v1/creative/c1") {
    if (failRead) throw new ApiError("INTERNAL", "boom", 500);
    if (!view) throw new ApiError("NOT_FOUND", "gone", 404);
    return view;
  }
  if (p === "/v1/creative/c1/quote") {
    const q = new URLSearchParams(path.split("?")[1]);
    const n = Number(q.get("count") ?? 1);
    return { main: { action: "x", peaks: n * 60, token: `q-${q.get("kind")}-${n}`, expiresAt: Date.now() + 900_000 }, cutout: null, totalPeaks: n * 60, ...quoteExtra };
  }
  if (p === "/v1/creative/c1/previews") {
    if (refusePreviews) throw new ApiError("CREDITS_EXHAUSTED", "Not enough Peaks.", 402, undefined, { needed: 240, remaining: 0 });
    if (loseMore) throw new ApiError("NETWORK", "no answer", 0);
    if (loseNextPreviews === "refused") throw new ApiError("CREDITS_EXHAUSTED", "Not enough Peaks.", 402, undefined, { needed: 240, remaining: 0 });
    if (loseNextPreviews === "lost") {
      loseNextPreviews = "no";
      // no answer: whether the api did the work is for the test to say
      throw new ApiError("NETWORK", "no answer", 0);
    }
    const more = !!view && view.status === "previews_ready";
    view = more
      ? creative({ ...view, jobs: [{ id: "j2", kind: "more", state: "running", done: 0, total: 2 }] })
      : creative({ status: "making_previews", jobs: [{ id: "j", kind: "previews", state: "running", done: 0, total: 4 }] });
    if (loseAnswer.delete("previews")) throw lost();
    return { creativeId: "c1", jobId: "j", setId: "s", previewIds: [], repeated: false };
  }
  if (p === "/v1/creative/studio/c1/pick") return pickAnswer;
  if (p === "/v1/creative/c1/previews/v2/shortlist") return { liked: true, shortlistCount: 1 };
  if (p === "/v1/creative/finals" && loseFinals) throw new ApiError("NETWORK", "no answer", 0);
  if (p === "/v1/creative/finals" && loseAnswer.delete("final")) {
    view = creative({ ...view, previews: [preview("v2", "finalizing")], finals: [{ id: "f1", previewId: "v2", state: "making" }] });
    throw lost();
  }
  if (p === "/v1/creative/finals") return { jobId: "f", jobIds: ["f"], finals: [{ id: "f1", creativeId: "c1", previewId: "v2" }] };
  if (p.startsWith("/v1/peaks/quote")) return { action: "creative.make_final", peaks: 150, token: "final-1", expiresAt: Date.now() + 900_000, units: 1, free: false };
  if (p === "/v1/dashboard/credits") return balance;
  if (p === "/v1/integrations" && integrationRows) return { integrations: integrationRows };
  if (p === "/v1/integrations") return { integrations: connected ? [{ provider: "instagram", connected: true }, { provider: "facebook_pages", connected: true }] : [] };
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
vi.mock("@/components/studio/product-picker", () => ({
  ProductPicker: (p: typeof picker) => {
    picker = p;
    return null;
  },
}));
vi.mock("@/components/drive/drive-picker", () => ({
  DrivePicker: (p: typeof drive & { trigger: React.ReactNode }) => {
    drive = p;
    return p.trigger;
  },
}));
vi.mock("@/components/studio/studio-quote", async (orig) => ({ ...(await orig<object>()), useStudioNoPlan: () => noPlanNow }));

vi.mock("@/lib/integrations-meta", async (orig) => {
  const actual = await orig<typeof import("@/lib/integrations-meta")>();
  return {
    ...actual,
    withMetaLoginPurpose: (path: string, purpose: "content" | "ads" | undefined) => {
      purposes.push(purpose);
      return actual.withMetaLoginPurpose(path, purpose);
    },
  };
});
vi.mock("@/components/integrations/connect-target-dialog", () => ({
  ConnectTargetDialog: (p: { open: boolean; onConfirm: () => void }) => (p.open ? <button onClick={p.onConfirm}>confirm-connect</button> : null),
}));

const { EasyMake } = await import("./easy-page");

let root: Root;
let host: HTMLDivElement;
const tick = async (n = 6) => {
  for (let i = 0; i < n; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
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
  await tick(12);
};
const unmount = async () => {
  await act(async () => root.unmount());
  host.remove();
};
const text = () => host.textContent ?? "";
const button = (name: RegExp) => [...host.querySelectorAll<HTMLElement>("button, a")].find((b) => name.test(b.textContent ?? ""));
const press = async (name: RegExp) => {
  const b = button(name);
  if (!b) throw new Error(`no button ${name}: ${text()}`);
  await act(async () => b.click());
  await tick(12);
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  calls.length = 0;
  role = true;
  view = null;
  suggestions = [PLAN];
  failSuggestions = false;
  pickAnswer = { previewId: null };
  loseNextPreviews = "no";
  balance = { remaining: 1000, unlimited: false, state: "active" };
  connected = true;
  finalCapability = "on";
  planCapability = "on";
  library = {};
  quoteExtra = {};
  loseFinals = loseMore = refusePreviews = commitFails = noPlanNow = false;
  itemStatus = {};
  plans.clear();
  picker = {};
  drive = {};
  loseAnswer.clear();
  holdBrief = null;
  failRead = languageUnread = false;
  elsewhere = null;
  holdPatch = null;
  apiHolds = [];
  failPlanList = false;
  integrationRows = null;
  purposes.length = 0;
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
});

describe("the suggestion and its price", () => {
  it("shows the plan with the price on the button, saves one draft WITHOUT the idea, and spends nothing", async () => {
    await mount();
    expect(text()).toContain("A first look at your Christmas hamper");
    expect(text()).toContain("Christmas hamper, in warm morning light");
    expect(button(/Make 4 options · up to 240 Peaks/)).toBeTruthy();
    const made = sent("POST", /^\/v1\/creative\/briefs$/);
    expect(made).toHaveLength(1);
    expect(made[0]!.body).not.toHaveProperty("ideaId");
    expect(made[0]!.body).toMatchObject({ productIds: ["p1"], photoMediaIds: ["m1"], count: 4 });
    expect(spends()).toHaveLength(0);
    // ★the only price on the page is the one button's
    expect(host.querySelectorAll('[data-slot="peaks-amount"]')).toHaveLength(1);
  });

  it("★a suggestion with no words, setting, channel or time shows no row for them", async () => {
    suggestions = [{ ...PLAN, scene: undefined, line: undefined, channel: undefined }];
    await mount();
    expect([...host.querySelectorAll("dt")].map((d) => d.textContent)).toEqual(["Shows"]);
  });

  it("the press links the idea, sends the price that was shown with one Idempotency-Key, and moves to making", async () => {
    await mount();
    await press(/Make 4 options/);
    expect(sent("PATCH", /\/brief$/).at(-1)!.body).toEqual({ ideaId: "i1", ideaKind: "festival" });
    expect(spends()).toHaveLength(1);
    expect(spends()[0]!.body).toEqual({ count: 4 });
    expect(spends()[0]!.headers).toMatchObject({ "x-peaks-quote": "q-previews-4" });
    expect(spends()[0]!.headers!["Idempotency-Key"]).toBeTruthy();
    expect(text()).toContain("Making 4 options for your Christmas hamper post");
  });

  it("★First light: one box per picture, a line that agrees with them, and the options once it is over", async () => {
    await mount();
    await press(/Make 4 options/);
    const ids = ["v1", "v2", "v3", "v4"];
    const job = (states: string[]) => [{ id: "j", kind: "previews", state: "running", done: states.filter((x) => x !== "rendering").length, total: 4, pictures: ids.map((id, i) => ({ id, state: states[i] })) }];
    const boxes = () => [...host.querySelectorAll('[data-slot="first-light"] li')].map((b) => b.getAttribute("data-state"));
    view = creative({ status: "making_previews", previews: [preview("v1"), preview("v3", "rendering"), preview("v4", "rendering")], jobs: job(["ready", "dropped", "rendering", "rendering"]) });
    await vi.waitFor(() => expect(boxes()).toEqual(["ready", "failed", "making", "making"]), { timeout: 4000 });
    expect(text()).toContain("1 of 4 ready");
    view = creative({ status: "previews_ready", previews: [preview("v1"), preview("v3"), preview("v4")], jobs: [] });
    await vi.waitFor(() => expect(text()).toContain("3 of 4 came through."), { timeout: 4000 });
    expect(boxes()).toEqual(["ready", "failed", "ready", "ready"]);
    await vi.waitFor(() => expect(host.querySelector('[data-slot="studio-easy-pick"]')).toBeTruthy(), { timeout: 4000 });
    expect(host.querySelector('[data-slot="first-light"]')).toBeNull();
  }, 15_000);

  it("★a lost answer never buys twice: the next press reads first and opens what was made", async () => {
    loseNextPreviews = "lost";
    await mount();
    await press(/Make 4 options/);
    expect(spends()).toHaveLength(1);
    expect(text()).toContain("didn't");
    // the api had done the work; the page finds out only when the next press reads
    view = creative({ status: "making_previews", jobs: [{ id: "j", kind: "previews", state: "running", done: 1, total: 4 }] });
    await press(/Try again/);
    expect(spends()).toHaveLength(1);
    expect(text()).toContain("Making 4 options");
  });

  it("a lost answer for a press the api never took is pressed again", async () => {
    loseNextPreviews = "lost";
    await mount();
    await press(/Make 4 options/);
    await press(/Try again/);
    expect(spends()).toHaveLength(2);
  });

  it("a viewer sees the plan and who can make it; nothing is saved or spent", async () => {
    role = false;
    await mount();
    await press(/Ask an editor to make this/);
    expect(text()).toContain("Only an editor can make pictures");
    expect(button(/Make 4 options|Change something|Plan it for me/)).toBeUndefined();
    expect(calls.filter((c) => c.method !== "GET")).toHaveLength(0);
  });

  it("a short balance offers Add Peaks and two options, not a button that would be refused", async () => {
    balance = { remaining: 130, unlimited: false, state: "active" };
    await mount();
    expect(text()).toContain("4 options need up to 240 Peaks. You have 130 Peaks.");
    expect(button(/Add Peaks/)).toBeTruthy();
    expect(button(/Make 4 options/)).toBeUndefined();
    await press(/Make 2 options · up to 120 Peaks/);
    expect(spends()[0]!.body).toEqual({ count: 2 });
    expect(spends()[0]!.headers).toMatchObject({ "x-peaks-quote": "q-previews-2" });
  });

  it("with no suggestion, it speaks of the box above only when there is one", async () => {
    suggestions = [];
    await mount();
    expect(text()).toContain("Say what you want above");
    act(() => root.unmount());
    planCapability = "coming_soon";
    await mount();
    expect(text()).toContain("No suggestion today");
    expect(text()).not.toContain("above");
  });

  it("a failed read offers a retry, never 'no suggestion'", async () => {
    failSuggestions = true;
    await mount();
    expect(text()).toContain("your suggestions");
    expect(text()).not.toContain("No suggestion today");
  });
});

describe("the options", () => {
  const ready = () => creative({ status: "previews_ready", previews: [preview("v1"), preview("v2")], lastPress: { kind: "previews", delivered: 2, failed: 1, dropped: 0, charged: { units: 2, peaks: 120 } } });
  const resume = async () => {
    window.localStorage.setItem("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1" }));
    view = ready();
    await mount();
  };

  it("claims no favourite without history, and says what came through", async () => {
    await resume();
    expect(text()).toContain("Pick the one you like.");
    expect(text()).not.toContain("Our pick");
    expect(text()).toContain("2 of 3 came through. You were charged for 2.");
    expect(spends()).toHaveLength(0);
  });

  it("one picture tried twice is one picture that failed, not two", async () => {
    window.localStorage.setItem("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1" }));
    view = creative({ ...ready(), previews: [preview("v1"), preview("v2", "final_failed")], finals: [{ id: "f2", previewId: "v2", state: "failed" }, { id: "f1", previewId: "v2", state: "failed" }] });
    await mount();
    expect(text()).toContain("We couldn't make the full-quality picture.");
  });

  it("our pick is chosen with its reason; Use this one hearts it and makes one final at the price shown", async () => {
    pickAnswer = { previewId: "v2", why: "It is like the pictures you kept before." };
    await resume();
    expect(text()).toContain("We'd use this one.");
    expect(text()).toContain("It is like the pictures you kept before.");
    await press(/Use this one · 150 Peaks/);
    expect(sent("POST", /\/previews\/v2\/shortlist$/)).toHaveLength(1);
    expect(sent("POST", /^\/v1\/creative\/finals$/)).toHaveLength(1);
    expect(sent("POST", /^\/v1\/creative\/finals$/)[0]).toMatchObject({ body: { items: [{ creativeId: "c1", previewId: "v2" }] }, headers: { "x-peaks-quote": "final-1" } });
  });

  it("final switched off: no final price and no button for it", async () => {
    finalCapability = "coming_soon";
    await resume();
    expect(button(/Use this one/)).toBeUndefined();
  });
});

describe("planning", () => {
  const stream = (blocks: string[]) =>
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ method: "STREAM", path: url, body: JSON.parse(init.body as string) });
      const enc = new TextEncoder();
      return new Response(
        new ReadableStream({
          start(c) {
            for (const b of blocks) c.enqueue(enc.encode(b));
            c.close();
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      );
    });
  const ev = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
  const say = async (words: string) => {
    const box = [...host.querySelectorAll("textarea")].at(-1)!;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(box, words);
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press(/Plan it for me · free/);
  };

  it("★shows only the lines the api sent, asks one question, and answers it free", async () => {
    vi.stubGlobal("fetch", stream([ev("step", { key: "count", text: "Looking through your 199 products" }), ev("question", { text: "Which one?", choices: [{ label: "Small box", productId: "p9" }] })]));
    await mount();
    await say("A post for our gift box");
    const lines = [...host.querySelectorAll('[role="log"] li')].map((l) => l.textContent);
    expect(lines).toEqual(["✓ Looking through your 199 products"]);
    expect(text()).toContain("Which one?");
    vi.stubGlobal("fetch", stream([ev("plan", { plan: { ...PLAN, title: "A post for your small box", why: "You asked for it." } })]));
    await press(/Small box/);
    expect(calls.filter((c) => c.method === "STREAM").at(-1)!.body).toEqual({ text: "A post for our gift box", answer: { productId: "p9" } });
    expect(text()).toContain("A post for your small box");
    expect(text()).toContain("Your plan");
    expect(spends()).toHaveLength(0);
  });

  it("Change something sends the plan on screen as the base", async () => {
    vi.stubGlobal("fetch", stream([ev("plan", { plan: { ...PLAN, line: "Free delivery" } })]));
    await mount();
    await press(/^Change something$/);
    const box = host.querySelector("textarea")!;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(box, "say free delivery");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press(/Update the plan · free/);
    expect(calls.find((c) => c.method === "STREAM")!.body).toMatchObject({ text: "say free delivery", base: { title: PLAN.title } });
    expect(text()).toContain("Free delivery");
  });

  it("planning that is not switched on takes its boxes away", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, error: { code: "CREATIVE_NOT_RELEASED", message: "Not yet." } }), { status: 409, headers: { "content-type": "application/json" } })));
    await mount();
    await say("A post");
    expect(button(/Plan it for me|Change something/)).toBeUndefined();
    expect(button(/Make 4 options/)).toBeTruthy();
  });
});

describe("planning switched off", () => {
  it("shows the suggestion and its price with no box to type into", async () => {
    planCapability = "coming_soon";
    await mount();
    expect(button(/Make 4 options/)).toBeTruthy();
    expect(button(/Plan it for me|Change something/)).toBeUndefined();
  });
});

describe("the post", () => {
  const posting = () =>
    creative({
      status: "has_final",
      previews: [preview("v2", "final_ready")],
      finals: [{ id: "f1", previewId: "v2", state: "ready" }],
    });

  it("a channel that is not connected offers one press to connect, and keeping the picture", async () => {
    connected = false;
    window.localStorage.setItem("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1" }));
    view = posting();
    await mount();
    expect(text()).toContain("isn't connected");
    expect(button(/Connect Instagram/)).toBeTruthy();
    await press(/Just keep the picture/);
    expect(text()).toContain("Saved in your Drive");
    expect(sent("POST", /scheduler/)).toHaveLength(0);
  });

  it("a plan already scheduled is forgotten, and Make opens on a suggestion", async () => {
    window.localStorage.setItem("studio.easy.u1.b1", JSON.stringify({ plan: { ...PLAN, title: "Old one" }, creativeId: "c1" }));
    view = { ...posting(), versions: [{ finalId: "f1", state: "scheduled" }] };
    await mount();
    expect(text()).not.toContain("Old one");
  });
});

describe("review round one", () => {
  const optionsView = (over: Record<string, unknown> = {}) => creative({ status: "previews_ready", previews: [preview("v1"), preview("v2")], lastPress: null, ...over });
  const withSession = async (v: Record<string, unknown>, session: Record<string, unknown> = {}) => {
    window.localStorage.setItem("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", ...session }));
    view = v;
    await mount();
  };
  const final = () => creative({ status: "has_final", previews: [preview("v2", "final_ready")], finals: [{ id: "f1", previewId: "v2", state: "ready" }] });
  const later = new Date(Date.now() + 86_400_000).toISOString();
  const timed = { ...PLAN, suggestedAt: later };
  const commits = () => sent("POST", /^\/v1\/scheduler\/plans$/);
  const stored = () => JSON.parse(window.localStorage.getItem("studio.easy.u1.b1")!) as { post?: { attempt: number; bodies: unknown[] } };

  it("★Try again after 2 more buys 2 more, never a final", async () => {
    loseMore = true;
    await withSession(optionsView());
    await press(/Make 2 more/);
    loseMore = false;
    await press(/Try again/);
    expect(sent("POST", /previews$/)).toHaveLength(2);
    expect(sent("POST", /finals$/)).toHaveLength(0);
  });

  it("★Try again after a two-option press asks for two, not four", async () => {
    balance = { remaining: 130, unlimited: false, state: "active" };
    loseNextPreviews = "lost";
    await mount();
    await press(/Make 2 options/);
    await press(/Try again/);
    expect(spends().map((c) => c.body)).toEqual([{ count: 2 }, { count: 2 }]);
  });

  it("★after all fail, the label, the price and the press are of one count", async () => {
    await withSession(creative({ status: "previews_failed", brief: { productIds: ["p1"], count: 2, format: "feed" } }));
    await press(/Make 2 options · up to 120 Peaks/);
    expect(spends()[0]).toMatchObject({ body: { count: 2 }, headers: { "x-peaks-quote": "q-previews-2" } });
  });

  it("★a refused press links no idea", async () => {
    refusePreviews = true;
    await mount();
    await press(/Make 4 options/);
    expect(sent("PATCH", /brief$/).filter((c) => "ideaId" in (c.body as object))).toHaveLength(0);
  });

  it("★the draft is told to drop a reference and a use", async () => {
    await withSession(creative());
    expect(sent("PATCH", /brief$/)[0]!.body).toMatchObject({ referenceMediaId: null, use: null });
  });

  it("★what Advanced opens is the plan on the screen", async () => {
    window.localStorage.setItem("studio.easy.u1.b1", JSON.stringify({ plan: { ...PLAN, title: "Old suggestion" } }));
    await mount();
    expect(JSON.parse(window.sessionStorage.getItem("studio.easy.handoff")!)).toMatchObject({ businessId: "b1", creativeId: "c1", plan: { title: PLAN.title } });
  });

  it("a product with no photo: says why, offers a photo or another product, and no price button", async () => {
    quoteExtra = { missingPhoto: [{ productId: "p1", title: "Christmas hamper" }] };
    await mount();
    expect(text()).toContain("Christmas hamper has no photo Studio can use yet.");
    expect(button(/Make 4 options/)).toBeUndefined();
    expect(button(/Choose another product/)).toBeTruthy();
    quoteExtra = {};
    await act(async () => drive.onSelect!([{ id: "m2", url: "https://x/2.jpg" }]));
    await tick(12);
    expect(sent("PATCH", /brief$/).at(-1)!.body).toMatchObject({ photoMediaIds: ["m2"] });
    expect(picker.max).toBe(1);
  });

  it("no active plan on the options card shows the choose-a-plan step", async () => {
    noPlanNow = true;
    await withSession(optionsView());
    expect(text()).not.toContain("Working out what this costs");
    expect(button(/Choose a subscription/)?.getAttribute("href")).toBe("/dashboard/settings/billing");
  });

  it("★the plan's channel cannot be used: nothing is posted until the merchant chooses", async () => {
    await withSession(final(), { plan: { ...timed, channel: { key: "x", label: "X", connected: true } } });
    expect(text()).toContain("Studio can't post to X. Choose where to post.");
    expect(button(/Approve and schedule/)).toBeUndefined();
    await press(/^Facebook$/);
    await press(/Approve and schedule/);
    expect((commits()[0]!.body as { channels: Array<{ channel: string }> }).channels[0]!.channel).toBe("facebook");
  });

  it("★a plan with no channel posts nowhere until the merchant chooses", async () => {
    await withSession(final(), { plan: { ...timed, channel: undefined } });
    expect(text()).toContain("Choose where to post.");
    expect(button(/Approve and schedule/)).toBeUndefined();
    await press(/^Instagram$/);
    expect(button(/Approve and schedule/)).toBeTruthy();
  });

  it("★an unconfirmed schedule survives a reload and is asked again under the same key", async () => {
    commitFails = true;
    await withSession(final(), { plan: timed });
    await press(/Approve and schedule/);
    expect(stored().post!.bodies).toHaveLength(1);
    await unmount();
    await mount();
    expect(text()).toContain("We couldn't confirm it was scheduled.");
    await press(/Approve and schedule/);
    expect(commits().map((c) => c.headers!["Idempotency-Key"])).toEqual(["studio-easy-f1-0", "studio-easy-f1-0"]);
    expect(plans.size).toBe(1);
    expect(text()).toContain("Scheduled for");
  });

  it("★a replayed post that was cancelled is not called scheduled: a new key is used", async () => {
    await withSession(final(), { plan: timed });
    plans.set("studio-easy-f1-0", { body: "something else", id: "old" });
    itemStatus = { old: "cancelled" };
    await unmount();
    window.localStorage.setItem("studio.easy.u1.b1", JSON.stringify({ plan: timed, creativeId: "c1", post: { finalId: "f1", attempt: 0, bodies: [] } }));
    plans.clear();
    commitFails = true;
    await mount();
    await press(/Approve and schedule/);
    itemStatus = { [plans.get("studio-easy-f1-0")!.id]: "cancelled" };
    await press(/Approve and schedule/);
    expect(commits().at(-1)!.headers!["Idempotency-Key"]).toBe("studio-easy-f1-1");
    expect(plans.size).toBe(2);
    expect(text()).toContain("Scheduled for");
  });

  it("old work is not picked up", async () => {
    library = { previews_ready: [{ id: "c1", kind: "image", updatedAt: new Date(Date.now() - 9 * 86_400_000).toISOString(), publish: { state: "none", inAd: false } }] };
    view = optionsView();
    await mount();
    expect(text()).toContain("A first look at your Christmas hamper");
    expect(text()).not.toContain("Your options are ready.");
  });
});

const typeInto = async (box: HTMLTextAreaElement, words: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => {
    set.call(box, words);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const sayBox = () => [...host.querySelectorAll("textarea")].at(-1)!;
const session = (s: Record<string, unknown>) => window.localStorage.setItem("studio.easy.u1.b1", JSON.stringify({ plan: PLAN, creativeId: "c1", ...s }));
const recent = () => ({ previews_ready: [{ id: "c9", kind: "image", updatedAt: new Date().toISOString(), publish: { state: "none", inAd: false } }] });
const options = (over: Record<string, unknown> = {}) =>
  creative({ status: "previews_ready", brief: { productIds: ["p1"], count: 4, format: "feed", language: "en" }, previews: [preview("v1"), preview("v2")], ...over });
const made = () => creative({ status: "has_final", previews: [preview("v2", "final_ready")], finals: [{ id: "f1", previewId: "v2", state: "ready" }] });
const inADay = () => new Date(Date.now() + 86_400_000).toISOString();
const commits = () => sent("POST", /^\/v1\/scheduler\/plans$/);
const confirms = () => sent("POST", /handoff\/confirm$/).map((c) => c.body);
const posting = async (over: Record<string, unknown> = {}) => {
  session({ plan: { ...PLAN, suggestedAt: inADay(), ...over } });
  view = made();
  await mount();
};

describe("review round two", () => {
  it("★saving the first draft never takes the typed words away", async () => {
    let release = () => {};
    holdBrief = new Promise<void>((r) => (release = r));
    await mount();
    await typeInto(sayBox(), "my own words");
    await act(async () => release());
    await tick(12);
    expect(sayBox().value).toBe("my own words");
  });

  it("★a draft that cannot be read back leaves the page, with a retry", async () => {
    failRead = true;
    await mount();
    expect(text()).toContain("A first look at your Christmas hamper");
    expect(text()).toContain("We couldn't read what you were making.");
    await typeInto(sayBox(), "kept");
    failRead = false;
    await press(/Try again/);
    expect(sayBox().value).toBe("kept");
    expect(button(/Make 4 options/)).toBeTruthy();
  });

  it("★the options have a free way out, and what was left is not offered again", async () => {
    suggestions = [PLAN, { ...PLAN, ideaId: "i2", title: "Another idea" }];
    session({});
    view = options();
    await mount();
    await press(/^Back$/);
    expect(button(/Show the options/)).toBeTruthy();
    await press(/Show the options/);
    await press(/Suggest something else/);
    expect(text()).toContain("Another idea");
    expect(spends()).toHaveLength(0);
    await unmount();
    window.localStorage.removeItem("studio.easy.u1.b1");
    library = { previews_ready: [{ id: "c1", kind: "image", updatedAt: new Date().toISOString(), publish: { state: "none", inAd: false } }] };
    view = options();
    await mount();
    expect(button(/Continue your/)).toBeUndefined();
  });

  it("★work found elsewhere is offered as a line, never put over the page", async () => {
    library = recent();
    elsewhere = options({ id: "c9" });
    await mount();
    expect(text()).toContain("A first look at your Christmas hamper");
    expect(text()).not.toContain("Your options are ready.");
    await press(/Continue your Christmas hamper post/);
    expect(text()).toContain("Your options are ready.");
  });

  it("★every product of resumed work is kept, with names looked up", async () => {
    library = recent();
    elsewhere = options({ id: "c9", brief: { productIds: ["p1", "p2"], photoMediaIds: ["m1"], count: 4, format: "feed", language: "en" }, previews: [{ ...preview("v1"), productId: "p1" }] });
    await mount();
    await press(/Continue your Christmas hamper post/);
    const handed = JSON.parse(window.sessionStorage.getItem("studio.easy.handoff")!) as { plan: { products: unknown[] } };
    expect(handed.plan.products).toEqual([
      { id: "p1", title: "Christmas hamper", mediaId: "m1" },
      { id: "p2", title: "Gift box" },
    ]);
  });

  it("★two products without a photo are asked for in turn, and the first photo stays", async () => {
    suggestions = [{ ...PLAN, products: [{ id: "p1", title: "Christmas hamper" }, { id: "p2", title: "Gift box" }] }];
    quoteExtra = { missingPhoto: [{ productId: "p1", title: "Christmas hamper" }, { productId: "p2", title: "Gift box" }] };
    await mount();
    quoteExtra = { missingPhoto: [{ productId: "p2", title: "Gift box" }] };
    await act(async () => drive.onSelect!([{ id: "ph1", url: "https://x/1.jpg" }]));
    await tick(12);
    expect(sent("PATCH", /brief$/).at(-1)!.body).toMatchObject({ productIds: ["p1", "p2"], photoMediaIds: ["ph1"] });
    expect(text()).toContain("Gift box has no photo Studio can use yet.");
    quoteExtra = {};
    await act(async () => drive.onSelect!([{ id: "ph2", url: "https://x/2.jpg" }]));
    await tick(12);
    expect(sent("PATCH", /brief$/).at(-1)!.body).toMatchObject({ productIds: ["p1", "p2"], photoMediaIds: ["ph1", "ph2"] });
  });

  it("★a photo chosen for the second product is sent even while the first has none", async () => {
    suggestions = [{ ...PLAN, products: [{ id: "p1", title: "Christmas hamper" }, { id: "p2", title: "Gift box", mediaId: "ph2" }] }];
    await mount();
    expect(sent("POST", /briefs$/)[0]!.body).toMatchObject({ productIds: ["p2", "p1"], photoMediaIds: ["ph2"] });
  });

  it("★all set aside is not a failure: two more at their price, or a new plan", async () => {
    session({});
    view = options({ previews: [], earlier: [preview("v1", "skipped"), preview("v2", "skipped")] });
    await mount();
    expect(text()).toContain("You set all of these aside");
    expect(text()).not.toContain("None of the options came through");
    expect(button(/Start a new plan/)).toBeTruthy();
    await press(/Make 2 more · up to 120 Peaks/);
    expect(spends()).toHaveLength(1);
    expect(spends()[0]).toMatchObject({ body: { count: 2 }, headers: { "x-peaks-quote": "q-more-2" } });
  });

  it("★the time shown in the picker is the time that is scheduled", async () => {
    session({ plan: PLAN });
    view = made();
    await mount();
    await press(/Choose a time/);
    const shown = `${host.querySelector<HTMLInputElement>("#schedule-date")!.value}T${host.querySelector<HTMLInputElement>("#schedule-time")!.value}`;
    await press(/Approve and schedule/);
    const at = (commits()[0]!.body as { canonicalScheduledAtUtc: string }).canonicalScheduledAtUtc;
    const local = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" }).format(new Date(at));
    expect(local.replace(" ", "T")).toBe(shown);
  });

  it("★the channel can be changed wherever it is set", async () => {
    connected = false;
    await posting();
    expect(text()).toContain("isn't connected");
    await press(/Post somewhere else/);
    expect(text()).toContain("Choose where to post.");
    expect(text()).not.toContain("can't post to");
    connected = true;
    await unmount();
    await mount();
    await press(/Post somewhere else/);
    await press(/^Facebook$/);
    await press(/Approve and schedule/);
    expect((commits()[0]!.body as { channels: Array<{ channel: string }> }).channels[0]!.channel).toBe("facebook");
  });

  it("★a post that is already out says posted", async () => {
    await posting();
    itemStatus = { "item-1": "published" };
    await press(/Approve and schedule/);
    expect(text()).toContain("Posted to Instagram");
    expect(text()).not.toContain("Scheduled for");
    expect(confirms()).toEqual([{ versionIds: ["ver-instagram"], state: "published" }]);
  });

  it.each([
    ["failed", "didn't go out"],
    ["skipped", "was skipped"],
    ["needs_action", "waiting for you in the calendar"],
  ])("★a %s post is not called scheduled, and can be tried again", async (status, said) => {
    await posting();
    itemStatus = { "item-1": status };
    await press(/Approve and schedule/);
    expect(text()).toContain(said);
    expect(text()).not.toContain("Scheduled for");
    expect(confirms()).toHaveLength(0);
    await press(/Approve and schedule/);
    expect(commits().map((c) => c.headers!["Idempotency-Key"])).toEqual(["studio-easy-f1-0", "studio-easy-f1-1"]);
    expect(text()).toContain("Scheduled for");
  });

  it("★an earlier press that was the one scheduled is said so, shown, and recorded for its own size", async () => {
    await posting();
    loseAnswer.add("commit");
    await press(/Approve and schedule/);
    await press(/Post somewhere else/);
    await press(/^Facebook$/);
    await press(/Approve and schedule/);
    expect(text()).toContain("An earlier press had scheduled this for Instagram");
    expect(text()).toContain("Our caption");
    expect(button(/Change it in the calendar/)?.getAttribute("href")).toBe("/dashboard/calendar");
    expect(plans.size).toBe(1);
    expect(confirms()).toEqual([{ versionIds: ["ver-instagram"], state: "scheduled" }]);
  });

  it("★after a lost press that did go through, the next press is not swallowed", async () => {
    await mount();
    loseAnswer.add("previews");
    await press(/Make 4 options/);
    view = options();
    await unmount();
    await mount();
    await press(/Make 2 more/);
    expect(spends()).toHaveLength(2);
  });

  it("★a plan goes back exactly as it came", async () => {
    suggestions = [{ ...PLAN, timeAsked: true, addedLater: "kept" }];
    const fetch_ = vi.fn(async (_u: string, init: RequestInit) => {
      calls.push({ method: "STREAM", path: _u, body: JSON.parse(init.body as string) });
      return new Response("", { headers: { "content-type": "text/event-stream" } });
    });
    vi.stubGlobal("fetch", fetch_);
    await mount();
    await press(/^Change something$/);
    await typeInto(host.querySelector("textarea")!, "shorter");
    await press(/Update the plan · free/);
    expect((calls.find((c) => c.method === "STREAM")!.body as { base: unknown }).base).toMatchObject({ timeAsked: true, addedLater: "kept" });
  });

  it("★a shop language that could not be read is said plainly, with a retry", async () => {
    languageUnread = true;
    await mount();
    expect(text()).toContain("I couldn't read your shop's language just now.");
    languageUnread = false;
    await press(/Try again|Retry/);
    expect(text()).toContain("A first look at your Christmas hamper");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: false, error: { code: "LANGUAGE_NOT_READ", message: "I couldn't read your shop's language just now. Try again." } }), { status: 503, headers: { "content-type": "application/json" } })),
    );
    await typeInto(sayBox(), "A post");
    await press(/Plan it for me · free/);
    expect(text()).toContain("I couldn't read your shop's language just now.");
    expect(button(/Try again/)).toBeTruthy();
  });
});

describe("the whole page, end to end", () => {
  it("★suggestion, make, two more, pick, final and schedule, losing every answer once: nothing is bought or posted twice", async () => {
    suggestions = [{ ...PLAN, suggestedAt: inADay() }];
    const reopen = async () => {
      await unmount();
      await mount();
    };

    await mount();
    expect(spends()).toHaveLength(0);
    // Each priced press twice: lost before the api took it (pressed again), then lost after (never pressed again).
    loseNextPreviews = "lost";
    await press(/Make 4 options · up to 240 Peaks/);
    expect(text()).toContain("didn't");
    loseAnswer.add("previews");
    await press(/Try again/);
    expect(spends()).toHaveLength(2);
    expect(text()).toContain("Making 4 options");
    expect(button(/Try again/)).toBeUndefined();

    view = options();
    await reopen();
    loseMore = true;
    await press(/Make 2 more · up to 120 Peaks/);
    expect(spends()).toHaveLength(3);
    loseMore = false;
    loseAnswer.add("previews");
    await press(/Try again/);
    expect(spends()).toHaveLength(4);
    expect(text()).toContain("Making 2 more options");
    expect(button(/Try again/)).toBeUndefined();

    view = options({ previews: [preview("v1"), preview("v2"), preview("v3"), preview("v4")] });
    pickAnswer = { previewId: "v2", why: "Like the ones you kept." };
    await reopen();
    const finalPresses = () => sent("POST", /^\/v1\/creative\/finals$/);
    loseFinals = true;
    await press(/Use this one · 150 Peaks/);
    expect(finalPresses()).toHaveLength(1);
    loseFinals = false;
    loseAnswer.add("final");
    await press(/Try again/);
    expect(finalPresses()).toHaveLength(2);
    expect(text()).toContain("Making the full-quality picture");

    view = made();
    await reopen();
    expect(text()).toContain("Ready to post. Is this right?");
    expect(commits()).toHaveLength(0);
    loseAnswer.add("commit");
    await press(/Approve and schedule/);
    expect(text()).toContain("We couldn't confirm it was scheduled.");
    await press(/Approve and schedule/);
    expect(commits().map((c) => c.headers!["Idempotency-Key"])).toEqual(["studio-easy-f1-0", "studio-easy-f1-0"]);
    expect(plans.size).toBe(1);
    expect(text()).toContain("Scheduled for");
    expect(confirms()).toEqual([{ versionIds: ["ver-instagram"], state: "scheduled" }]);
    expect(spends()).toHaveLength(6);
    expect(sent("POST", /briefs$/)).toHaveLength(1);
  });
});

describe("final review", () => {
  const other = { ...PLAN, ideaId: "i2", title: "A gift box post", products: [{ id: "p2", title: "Gift box", mediaId: "m2" }] };

  it.each([
    ["while the save of this one is still going", false],
    ["while the save of the other one is still going", true],
  ])("★never presses a plan the api is not holding: %s", async (_name, holdTheOther) => {
    suggestions = [PLAN, other];
    await mount();
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    if (holdTheOther) holdPatch = gate;
    await press(/Suggest something else/);
    if (!holdTheOther) holdPatch = gate;
    await press(/Suggest something else/);
    expect(text()).toContain(PLAN.title);
    const early = button(/Make 4 options/);
    if (early) await press(/Make 4 options/);
    expect(spends()).toHaveLength(0);
    holdPatch = null;
    await act(async () => release());
    await tick(24);
    await press(/Make 4 options · up to 240 Peaks/);
    expect(spends()).toHaveLength(1);
    expect(apiHolds).toEqual(["p1"]);
  });

  it("★nothing left to take because it is older than the view keeps is set aside too", async () => {
    session({});
    view = options({ previews: [], earlier: [] });
    await mount();
    expect(text()).toContain("You set all of these aside");
    expect(text()).not.toContain("None of the options came through");
  });

  const otherDevice = async () => {
    await posting();
    await press(/Approve and schedule/);
    await unmount();
    window.localStorage.clear();
    await posting();
    await typeInto(host.querySelector<HTMLTextAreaElement>("#studio-easy-caption")!, "Different words here");
  };

  it("★scheduled on another device: the post that exists is shown, never a second one", async () => {
    await otherDevice();
    await press(/Approve and schedule/);
    expect(text()).toContain("An earlier press had scheduled this for Instagram");
    expect(text()).toContain("Our caption");
    expect(plans.size).toBe(1);
    expect(confirms().at(-1)).toEqual({ versionIds: ["ver-instagram"], state: "scheduled" });
  });

  it("★a post from another device that was cancelled lets the next attempt go", async () => {
    await otherDevice();
    itemStatus = { "item-1": "cancelled" };
    await press(/Approve and schedule/);
    expect(commits().at(-1)!.headers!["Idempotency-Key"]).toBe("studio-easy-f1-1");
    expect(plans.size).toBe(2);
    expect(text()).toContain("Scheduled for");
  });

  it("★what can't be read is said, with Try again, and nothing new is sent", async () => {
    await otherDevice();
    failPlanList = true;
    await press(/Approve and schedule/);
    expect(text()).toContain("We couldn't confirm it was scheduled.");
    expect(plans.size).toBe(1);
    failPlanList = false;
    await press(/Try again/);
    expect(text()).toContain("An earlier press had scheduled this");
    expect(plans.size).toBe(1);
  });

  it.each([
    ["a dead shared login is replaced by an all-purpose one", "expired", undefined],
    ["a working shared login connects for content", "active", "content"],
  ])("★connect: %s", async (_name, status, purpose) => {
    // The api's own row: one `facebook` connection serving Pages and Instagram.
    integrationRows = [{ provider: "facebook", connected: false, status, metaLogin: { content: true, ads: true }, metaConnections: [{ purpose: null, status }], account: { extra: {} } }];
    await posting();
    await press(/Connect Instagram/);
    await press(/confirm-connect/);
    expect(purposes.at(-1)).toBe(purpose);
  });
});
