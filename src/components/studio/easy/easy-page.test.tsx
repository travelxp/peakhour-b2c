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

const preview = (id: string, state = "ready") => ({ id, index: 0, state, imageUrl: null, thumbUrl: null, headline: "Head", productTitle: "Christmas hamper", liked: false });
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

async function route(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<unknown> {
  calls.push({ method, path, body, headers });
  const p = path.split("?")[0]!;
  if (p === "/v1/creative/studio/easy/suggestions") {
    if (failSuggestions) throw new ApiError("INTERNAL", "boom", 500);
    return { suggestions };
  }
  if (p === "/v1/creative/studio/availability") return { capabilities: { previews: "on", wholePicture: "on", final: finalCapability, easyPlan: planCapability }, proTools: false, settings: {} };
  if (p === "/v1/creative/briefs") {
    view = creative();
    return { creativeId: "c1", brief: { productIds: ["p1"] }, warnings: [] };
  }
  if (p === "/v1/creative/c1/brief") return { brief: {}, warnings: [] };
  if (p === "/v1/creative/c1") {
    if (!view) throw new ApiError("NOT_FOUND", "gone", 404);
    return view;
  }
  if (p === "/v1/creative/c1/quote") {
    const q = new URLSearchParams(path.split("?")[1]);
    const n = Number(q.get("count") ?? 1);
    return { main: { action: "x", peaks: n * 60, token: `q-${q.get("kind")}-${n}`, expiresAt: Date.now() + 900_000 }, cutout: null, totalPeaks: n * 60 };
  }
  if (p === "/v1/creative/c1/previews") {
    if (loseNextPreviews === "refused") throw new ApiError("CREDITS_EXHAUSTED", "Not enough Peaks.", 402, undefined, { needed: 240, remaining: 0 });
    if (loseNextPreviews === "lost") {
      loseNextPreviews = "no";
      // no answer: whether the api did the work is for the test to say
      throw new ApiError("NETWORK", "no answer", 0);
    }
    view = creative({ status: "making_previews", jobs: [{ id: "j", kind: "previews", state: "running", done: 0, total: 4 }] });
    return { creativeId: "c1", jobId: "j", setId: "s", previewIds: [], repeated: false };
  }
  if (p === "/v1/creative/studio/c1/pick") return pickAnswer;
  if (p === "/v1/creative/c1/previews/v2/shortlist") return { liked: true, shortlistCount: 1 };
  if (p === "/v1/creative/finals") return { jobId: "f", jobIds: ["f"], finals: [{ id: "f1", creativeId: "c1", previewId: "v2" }] };
  if (p.startsWith("/v1/peaks/quote")) return { action: "creative.make_final", peaks: 150, token: "final-1", expiresAt: Date.now() + 900_000, units: 1, free: false };
  if (p === "/v1/dashboard/credits") return balance;
  if (p === "/v1/integrations") return { integrations: connected ? [{ provider: "instagram", connected: true }] : [] };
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
vi.mock("@/components/studio/product-picker", () => ({ ProductPicker: () => null }));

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
