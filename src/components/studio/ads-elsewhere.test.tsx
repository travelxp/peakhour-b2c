// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/** A designed ad met outside the simple Make page: making it final from the Shortlist or the creative page, and the creative page's change panel. */

const calls: Array<{ method: string; path: string; body?: unknown; headers?: Record<string, string> }> = [];
type Obj = Record<string, unknown>;
let view: Obj;
let refuse: Error | null = null;
let tweakFails = false;
const shortItem = { creativeId: "c1", previewId: "v1", state: "shortlisted", kind: "image" as const, format: "feed" as const, headline: "H", productTitle: null, thumbUrl: null, likedAt: null, lapsed: false, waitingLong: false, ad: { needsReset: true } };
const batch = { id: "b1", status: "ready", quote: null, products: 1, done: 1, failedProducts: 0, creatives: ["c1"], previews: [{ id: "v1", creativeId: "c1", state: "shortlisted", liked: true, index: 0, thumbUrl: null, productTitle: "Hamper", headline: "H", lapsed: false, ad: { needsReset: true } }] };

async function route(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<unknown> {
  calls.push({ method, path, body, headers });
  const [p, qs] = path.split("?") as [string, string?];
  const q = new URLSearchParams(qs);
  if (p === "/v1/creative/studio/availability") return { capabilities: { previews: "on", final: "on" }, designedAds: "on", settings: {} };
  if (p === "/v1/creative/c1") return view;
  if (/\/tweak$/.test(p) && tweakFails) throw new ApiError("SERVER", "boom", 500);
  if (p === "/v1/creative/c1/quote") return { main: { action: q.get("kind"), peaks: 190, token: `q-${q.get("kind")}`, expiresAt: Date.now() + 900_000 }, cutout: null, totalPeaks: 190 };
  if (p === "/v1/peaks/quote") return { action: "creative.make_final", peaks: 400 * Number(q.get("units") ?? 1), units: Number(q.get("units") ?? 1), token: "final", expiresAt: Date.now() + 900_000, free: false };
  if (p === "/v1/creative/shortlist") return { items: [shortItem], count: 1 };
  if (p === "/v1/creative/batches/b1") return batch;
  if (p === "/v1/creative/finals" && refuse) {
    const no = refuse;
    refuse = null;
    throw no;
  }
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

const { MakeFinalSheet } = await import("./make-final");
const { CreativeWorkspace } = await import("./creative-workspace");
const { studioRefusal } = await import("@/lib/studio-flow");
const { editorFor } = await import("@/hooks/use-ad-edits");
const { ShortlistPage } = await import("./shortlist-page");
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
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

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
  it.each(["NOT_FOR_DESIGNED", "NOT_OPEN", "ALREADY_OPEN", "NO_PRODUCT", "OPEN_FAILED", "NOT_DESIGNED", "AVOIDED_WORD", "CLAIM_NOT_ALLOWED", "AD_WORDS_TOO_LONG"])("%s: the api's own sentence", (code) => {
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
