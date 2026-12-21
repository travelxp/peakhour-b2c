// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({
  push: vi.fn(),
  drafts: [] as unknown[],
  suggestions: { data: undefined as unknown, isError: false },
  fromData: vi.fn(),
  created: [] as unknown[],
  search: "",
  pages: vi.fn(),
  pagePosts: vi.fn(),
  igMedia: vi.fn(),
}));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { listPages: h.pages, listPagePosts: h.pagePosts } }));
vi.mock("@/lib/api/meta-content", () => ({ metaContentApi: { igMedia: h.igMedia } }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(h.search) }));
vi.mock("sonner", () => ({ toast: { message: () => {}, error: () => {}, success: () => {} } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1", currency: "INR" }, orgs: [{ _id: "o1", role: "owner" }], business: { _id: "b1" }, entitlements: { features: [] } }) }));
vi.mock("@/hooks/use-peaks-quote", () => ({ usePeaksQuote: () => ({ quote: { peaks: 3 }, loading: false, unavailable: false }), quoteTokenFor: () => ({}) }));
vi.mock("./use-plan-context", () => ({ usePlanContext: () => ({ connections: { meta: "connected", google: "connected", linkedin: "absent", x: "absent" }, connectionsLoading: false, connectionsError: false, refetchConnections: () => {}, currency: "INR", money: (n: number) => `Rs ${n}` }) }));
vi.mock("./use-plan-drafts", () => ({
  localDay: (d: Date) => d.toISOString().slice(0, 10),
  usePlanDrafts: () => ({ drafts: h.drafts, ready: true, isError: false, refetch: () => {} }),
  usePlanSuggestions: () => h.suggestions,
  usePlanDraftFromData: () => ({ mutateAsync: h.fromData, isPending: false }),
  useCreatePlan: () => ({ mutateAsync: async (p: { name: string }) => { h.created.push(p); return { id: "saved-1" }; }, isPending: false }),
  usePlanWords: () => ({ mutateAsync: async () => ({ fields: {}, restatement: "" }), isPending: false }),
}));

const gs = vi.hoisted(() => ({ getSet: vi.fn(), listSets: vi.fn() }));
vi.mock("@/lib/api/audiences", async (orig) => ({ ...(await orig<typeof import("@/lib/api/audiences")>()), audienceLibraryApi: { getSet: gs.getSet, listSets: gs.listSets } }));

const { NewCampaignScreen, STANDARD_DRAFT_LINE, TIME_ZONE_DRAFT_LINE } = await import("./new-campaign-screen");
const { ApiError } = await import("@/lib/api");
const { readDraftBasis } = await import("./draft-basis");
const { draftPlan } = await import("@/lib/api/campaign-plan");

const CONN = { meta: "connected", google: "connected", linkedin: "absent", x: "absent" } as const;
const serverDraft = (name: string) => ({ ...draftPlan({ goal: "orders", text: "x", budget: 5000 }, { id: "new", now: new Date("2026-12-07T09:00:00Z"), currency: "INR", connections: CONN }), name });
const SUGGESTIONS = [
  { key: "occasion:christmas", kind: "occasion", title: "Christmas is in 18 days", fact: "Christmas Day is 25 December, 18 days away.", source: { label: "Peakhour occasion calendar" }, goal: "orders", text: "Christmas hampers" },
  { key: "best_seller:p1", kind: "best_seller", title: "Push your best seller", fact: "Hamper sold 42 units in the last 90 days.", source: { label: "Your orders, last 90 days" }, goal: "orders", text: "Sell Hamper" },
  { key: "rising:p2", kind: "rising", title: "Gift box is rising", fact: "Gift box sold 9 units in the recent half against 3 before.", source: { label: "Your orders, last 90 days" }, goal: "orders", text: "Sell Gift box" },
  { key: "channel:google", kind: "channel", title: "Google brings your cheapest orders", fact: "Google brought 20 orders at Rs 150 each in 90 days.", source: { label: "Ad results, last 90 days" }, goal: "orders", text: "More orders from Google" },
];

let root: Root | undefined;
let host: HTMLElement | undefined;
async function mount() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><NewCampaignScreen /></QueryClientProvider>); });
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const buttonWith = (text: string) => [...host!.querySelectorAll("button")].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;

beforeEach(() => {
  h.push.mockReset(); h.fromData.mockReset(); h.created.length = 0; h.drafts = []; h.search = "";
  h.pages.mockReset().mockResolvedValue({ pages: [], savedPageId: "555", savedInstagramId: "999" });
  h.pagePosts.mockReset().mockResolvedValue({ posts: [{ id: "555_777", message: "Spring window from Meta" }], truncated: false });
  h.igMedia.mockReset().mockResolvedValue({ media: [{ id: "17900000000000001", caption: "Tea time", mediaType: "IMAGE", timestamp: "2026-11-01T00:00:00Z" }] });
  h.suggestions = { data: { suggestions: SUGGESTIONS, gaps: [] }, isError: false };
  const store = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; vi.unstubAllGlobals(); });

const AID = "a".repeat(24);
const aset = (over: Record<string, unknown> = {}) => ({ set: { id: AID, name: "HR managers", status: "applied", channels: [{ platform: "meta", stale: false, rematerialisable: true, reachSupported: false, belowFloor: false, droppedAttributes: 0 }], ...over } });

describe("an audience chosen on its own page (?audience=)", () => {
  beforeEach(() => { gs.getSet.mockReset(); gs.listSets.mockReset().mockResolvedValue({ sets: [aset().set, { ...aset().set, id: "b".repeat(24), name: "Gift buyers" }], total: 2, limit: 50, offset: 0 }); });
  it("shows it as chosen and puts it in the plan's Who sees it", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockResolvedValue(aset());
    h.fromData.mockResolvedValue({ plan: serverDraft("p"), basis: { split: "", budget: "", gaps: [] } });
    await mount();
    await settle();
    expect(host!.querySelector('[data-testid="audience-chosen"]')?.textContent).toContain("HR managers");
    expect(host!.textContent).toContain("Not checked yet on Google, so that channel");
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect(gs.getSet).toHaveBeenCalledWith(AID, expect.anything());
    expect((h.created[0] as { audienceIds: string[] }).audienceIds).toEqual([AID]);
  });
  it("lets the person change it to another audience, or to none", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockImplementation(async (id: string) => aset({ id, name: id === AID ? "HR managers" : "Gift buyers" }));
    h.fromData.mockResolvedValue({ plan: serverDraft("p"), basis: { split: "", budget: "", gaps: [] } });
    await mount();
    await settle();
    await act(async () => { (host!.querySelector('[aria-label="Change the audience"]') as HTMLElement).click(); });
    await settle();
    await act(async () => { (host!.querySelector('[aria-label="Audience: Gift buyers"]') as HTMLElement).click(); });
    await settle();
    expect(host!.querySelector('[data-testid="audience-chosen"]')?.textContent).toContain("Gift buyers");
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect((h.created[0] as { audienceIds: string[] }).audienceIds).toEqual(["b".repeat(24)]);
  });
  it("ignores another business's audience (404) with a plain note, and still drafts", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockRejectedValue(new ApiError("NOT_FOUND", "no", 404));
    h.fromData.mockResolvedValue({ plan: serverDraft("p"), basis: { split: "", budget: "", gaps: [] } });
    await mount();
    await settle();
    expect(host!.textContent).toContain("not in this business's library");
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect((h.created[0] as { audienceIds: string[] }).audienceIds).toEqual([]);
  });
  it("says a failed read is a failed read, not a missing audience", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockRejectedValue(new ApiError("INTERNAL", "boom", 500));
    await mount();
    await settle();
    expect(host!.textContent).toContain("could not read that audience just now");
    expect(host!.textContent).not.toContain("not in this business's library");
    expect(buttonWith("Try again")).toBeTruthy();
  });
  it("does not add a discarded audience", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockResolvedValue(aset({ status: "discarded" }));
    h.fromData.mockResolvedValue({ plan: serverDraft("p"), basis: { split: "", budget: "", gaps: [] } });
    await mount();
    await settle();
    expect(host!.textContent).toContain("was discarded");
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect((h.created[0] as { audienceIds: string[] }).audienceIds).toEqual([]);
  });
  it("never holds up drafting: Skip is offered while the read is pending", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockReturnValue(new Promise(() => {}));
    h.fromData.mockResolvedValue({ plan: serverDraft("p"), basis: { split: "", budget: "", gaps: [] } });
    await mount();
    await settle();
    expect(host!.textContent).toContain("Reading your audience");
    await act(async () => { buttonWith("Skip, no audience").click(); });
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect((h.created[0] as { audienceIds: string[] }).audienceIds).toEqual([]);
  });
  it("cuts a slow read off after a few seconds and says so", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockImplementation((_id: string, signal: AbortSignal) => new Promise((_r, rej) => signal.addEventListener("abort", () => rej(new ApiError("ABORTED", "x", 0)))));
    const cutoff = new AbortController();
    const spy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(cutoff.signal);
    await mount();
    expect(spy).toHaveBeenCalledWith(5000);
    await act(async () => { cutoff.abort(); });
    await settle();
    spy.mockRestore();
    expect(host!.textContent).toContain("could not read that audience just now");
    expect(buttonWith("Draft the plan").disabled).toBe(false);
  });
  it("ignores a link that names more than one audience, with a note", async () => {
    h.search = `audience=${AID}&audience=${"b".repeat(24)}`;
    await mount();
    await settle();
    expect(host!.textContent).toContain("did not name one audience");
    expect(gs.getSet).not.toHaveBeenCalled();
  });
  it("in the Change list, offers a set no connected channel has as disabled, and keeps the current one even when the library page does not list it", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockResolvedValue(aset());
    gs.listSets.mockResolvedValue({ sets: [{ ...aset().set, id: "c".repeat(24), name: "Unchecked", channels: [] }, { ...aset().set, id: "d".repeat(24), name: "Old", status: "discarded" }], total: 30, limit: 12, offset: 0 });
    await mount();
    await settle();
    await act(async () => { (host!.querySelector('[aria-label="Change the audience"]') as HTMLElement).click(); });
    await settle();
    const un = host!.querySelector('[aria-label="Audience: Unchecked, not checked yet"]') as HTMLButtonElement;
    expect(un.hasAttribute("disabled") || un.getAttribute("aria-disabled") === "true" || un.hasAttribute("data-disabled")).toBe(true);
    expect(host!.querySelector('[aria-label="Audience: HR managers"]')).toBeTruthy();
    expect(host!.querySelector('[aria-label^="Audience: Old"]')).toBeNull();
    expect(host!.textContent).toContain("28 more audiences");
    expect(host!.querySelector('[aria-label="No audience"]')?.getAttribute("aria-pressed")).toBe("false");
  });
  it("never asks the api for more than 50 audiences, however often Show more is pressed", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockResolvedValue(aset());
    const lib = Array.from({ length: 70 }, (_, i) => ({ ...aset().set, id: i.toString(16).padStart(24, "0"), name: `Set ${i}` }));
    gs.listSets.mockImplementation(async (q: { limit?: number }) => ({ sets: lib.slice(0, q.limit ?? 50), total: 70, limit: q.limit ?? 50, offset: 0 }));
    await mount();
    await settle();
    await act(async () => { (host!.querySelector('[aria-label="Change the audience"]') as HTMLElement).click(); });
    await settle();
    for (let i = 0; i < 4; i++) { const b = buttonWith("Show more"); if (b) await act(async () => { b.click(); }); await settle(); }
    const limits = gs.listSets.mock.calls.map((c) => (c[0] as { limit?: number }).limit ?? 0);
    expect(Math.max(...limits)).toBeLessThanOrEqual(50);
    expect(limits).toContain(50);
    expect(buttonWith("Show more")).toBeUndefined();
    expect(host!.textContent).toContain("20 more audiences");
  });
  it("does not let a retry block drafting beyond the read: Draft waits while Try again is reading, and Skip is offered", async () => {
    h.search = `audience=${AID}`;
    gs.getSet.mockRejectedValueOnce(new ApiError("INTERNAL", "boom", 500)).mockReturnValueOnce(new Promise(() => {}));
    await mount();
    await settle();
    expect(buttonWith("Draft the plan").disabled).toBe(false);
    await act(async () => { buttonWith("Try again").click(); });
    await settle();
    expect(buttonWith("Draft the plan").disabled).toBe(true);
    expect(buttonWith("Skip, no audience")).toBeTruthy();
    await act(async () => { buttonWith("Skip, no audience").click(); });
    expect(buttonWith("Draft the plan").disabled).toBe(false);
  });
  it("joins the read's cut-off to the caller's signal, and cleans up where it has no AbortSignal.any", async () => {
    const { readSignal } = await import("./new-campaign-audience");
    const outer = new AbortController();
    const a = readSignal(outer.signal);
    outer.abort();
    expect(a.signal.aborted).toBe(true);
    a.done();
    const any = AbortSignal.any;
    // @ts-expect-error simulate a runtime without AbortSignal.any
    AbortSignal.any = undefined;
    try {
      const o2 = new AbortController();
      const b = readSignal(o2.signal);
      o2.abort();
      expect(b.signal.aborted).toBe(true);
      b.done();
    } finally { AbortSignal.any = any; }
  });
  it("says nothing about audiences when the link has none", async () => {
    await mount();
    await settle();
    expect(host!.querySelector('[data-testid="audience-chosen"]')).toBeNull();
    expect(gs.getSet).not.toHaveBeenCalled();
  });
});

describe("suggestions from the store's data", () => {
  it("shows four cards, each with its fact and where it came from", async () => {
    await mount();
    for (const s of SUGGESTIONS) {
      expect(host!.textContent).toContain(s.title);
      expect(host!.textContent).toContain(s.fact);
      expect(host!.textContent).toContain(s.source.label);
    }
    expect(host!.querySelector("#starters-h")).toBeNull();
  });
  it("puts a tapped card in the box and sends its key to the free draft", async () => {
    h.fromData.mockResolvedValue({ plan: serverDraft("Christmas hampers"), basis: { split: "Split by cost per result.", budget: "Budget from 14 days of spend.", gaps: [] }, suggestion: { key: "occasion:christmas", fact: SUGGESTIONS[0]!.fact } });
    await mount();
    await act(async () => { buttonWith("Christmas is in 18 days").click(); });
    expect((host!.querySelector("textarea") as HTMLTextAreaElement).value).toBe("Christmas hampers");
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect(h.fromData).toHaveBeenCalledWith(expect.objectContaining({ goal: "orders", suggestionKey: "occasion:christmas", currency: "INR" }));
    expect(h.created).toHaveLength(1);
    expect(h.push).toHaveBeenCalledWith("/dashboard/growth/campaigns/new/plan?draft=saved-1");
    expect(readDraftBasis("saved-1")).toMatchObject({ split: "Split by cost per result.", fact: SUGGESTIONS[0]!.fact });
  });
  it("shows the labelled starter phrasings, not suggestions, when the store has no data", async () => {
    h.suggestions = { data: { suggestions: [], gaps: ["No orders in the last 90 days."] }, isError: false };
    await mount();
    expect(host!.textContent).toContain("phrasings to start from, not suggestions from your data");
    expect(host!.textContent).toContain("No orders in the last 90 days.");
  });
});

describe("Peakhour already drafted N plans", () => {
  it("lists the weekly drafts, opens each free, and keeps them apart from the person's own", async () => {
    h.drafts = [
      { id: "w1", name: "Christmas hampers", draftedBy: { week: "2026-W50", suggestion: "occasion:christmas" }, apps: { instagram: { on: true } } },
      { id: "w2", name: "Best seller push", draftedBy: { week: "2026-W50", suggestion: "best_seller:p1" }, apps: {} },
      { id: "m1", name: "My own plan", apps: {} },
    ];
    await mount();
    expect(host!.textContent).toContain("Peakhour already drafted 2 plans");
    expect(host!.textContent).toContain("free to open");
    const link = host!.querySelector('a[href="/dashboard/growth/campaigns/new/plan?draft=w1"]');
    expect(link?.textContent).toContain("Christmas hampers");
    expect(host!.textContent).not.toMatch(/Peaks/);
  });
  it("says nothing about weekly drafts when there are none", async () => {
    h.drafts = [{ id: "m1", name: "My own plan", apps: {} }];
    await mount();
    expect(host!.textContent).not.toContain("already drafted");
  });
});

describe("when the draft read fails", () => {
  it("drafts the standard plan here, saves it, and tells the plan page so", async () => {
    h.fromData.mockRejectedValue(new Error("down"));
    await mount();
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect(h.created).toHaveLength(1);
    expect(h.push).toHaveBeenCalledWith("/dashboard/growth/campaigns/new/plan?draft=saved-1");
    expect(readDraftBasis("saved-1")?.split).toBe(STANDARD_DRAFT_LINE);
    expect(STANDARD_DRAFT_LINE).toContain("Nothing was charged");
  });
});

describe("one click, one draft", () => {
  it("makes one draft when the button is pressed twice before the first finishes", async () => {
    let release!: () => void;
    h.fromData.mockImplementation(() => new Promise((res) => { release = () => res({ plan: serverDraft("Orders"), basis: { split: "s", budget: "b", gaps: [] } }); }));
    await mount();
    const btn = buttonWith("Draft the plan");
    await act(async () => { btn.click(); btn.click(); });
    await act(async () => { release(); });
    expect(h.fromData).toHaveBeenCalledTimes(1);
    expect(h.created).toHaveLength(1);
  });
});

describe("a tapped suggestion is only the draft's source while the text is still its own", () => {
  it("drops the suggestion key when the person changes the text", async () => {
    h.fromData.mockResolvedValue({ plan: serverDraft("Christmas hampers"), basis: { split: "s", budget: "b", gaps: [] } });
    await mount();
    await act(async () => { buttonWith("Christmas is in 18 days").click(); });
    const box = host!.querySelector("textarea") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "Something else entirely");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect(h.fromData.mock.calls[0]![0]).not.toHaveProperty("suggestionKey");
  });
});

describe("a split that no longer fits the plan", () => {
  it("is dropped with its sentence when the saved plan's apps no longer match it", async () => {
    // the draft says Meta 60 / LinkedIn 40, but LinkedIn is not on in the plan: the split is stale
    h.fromData.mockResolvedValue({ plan: { ...serverDraft("x"), channelShares: { meta: 60, linkedin: 40 } }, basis: { split: "Split by cost per result.", budget: "b", gaps: [] } });
    await mount();
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect(h.created[0]).not.toHaveProperty("channelShares");
    expect(readDraftBasis("saved-1")?.split).toBe("");
  });
  it("is kept, with its sentence, when it fits", async () => {
    h.fromData.mockResolvedValue({ plan: { ...serverDraft("x"), channelShares: { meta: 60, google: 40 } }, basis: { split: "Split by cost per result.", budget: "b", gaps: [] } });
    await mount();
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect(h.created[0]).toMatchObject({ channelShares: { meta: 60, google: 40 } });
    expect(readDraftBasis("saved-1")?.split).toBe("Split by cost per result.");
  });
});

describe("when the business has no time zone", () => {
  it("says so specifically, and the standard draft keeps the tapped suggestion's products and end date", async () => {
    h.suggestions = { data: { suggestions: [{ ...SUGGESTIONS[0]!, productIds: ["a".repeat(24)], endDate: "2026-12-24" }], gaps: [] }, isError: false };
    h.fromData.mockRejectedValue(new ApiError("TIME_ZONE_MISSING", "Set its time zone", 422));
    await mount();
    await act(async () => { buttonWith("Christmas is in 18 days").click(); });
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect(readDraftBasis("saved-1")?.split).toBe(TIME_ZONE_DRAFT_LINE);
    expect(TIME_ZONE_DRAFT_LINE).toContain("time zone");
    expect(h.created[0]).toMatchObject({ productIds: ["a".repeat(24)], endDate: "2026-12-24" });
  });
});

describe("Open in Growth from a Facebook or Instagram post (RV boost)", () => {
  const boostDraft = () => ({ plan: { ...serverDraft("Boost"), brief: { goal: "boost_post", text: "" } }, basis: { split: "s", budget: "b", gaps: [] } });
  const chip = () => host!.querySelector('[data-testid="boost-post-chosen"]');
  const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  it("opens on the Boost a post goal, shows the post's own words from Meta (the link's label is only a placeholder), and saves the plan with the id alone and its app on", async () => {
    h.search = "goal=boost_post&channel=meta&post=555_777&label=Forged%20label";
    h.fromData.mockResolvedValue(boostDraft());
    let release!: () => void;
    h.pages.mockImplementation(() => new Promise((res) => { release = () => res({ pages: [], savedPageId: "555", savedInstagramId: "999" }); }));
    await mount();
    expect(host!.querySelector('[aria-label="Goal: Boost a post"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(chip()?.textContent).toContain("Boosting your Facebook post");
    expect(chip()?.textContent).toContain("Forged label"); // placeholder while Meta is read
    await act(async () => { release(); });
    await tick(); await tick();
    expect(chip()?.textContent).toContain("Facebook: Spring window from Meta");
    expect(chip()?.textContent).not.toContain("Forged label");
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect(h.fromData).toHaveBeenCalledWith(expect.objectContaining({ goal: "boost_post" }));
    const saved = h.created[0] as { apps: Record<string, { on: boolean }>; channelSettings: { meta?: { boost_post?: unknown } } };
    expect(saved.channelSettings.meta?.boost_post).toEqual({ id: "555_777" });
    expect(saved.apps.facebook?.on).toBe(true);
  });
  it("an Instagram post turns Instagram on", async () => {
    h.search = "goal=boost_post&channel=meta&post=17900000000000001";
    h.fromData.mockResolvedValue(boostDraft());
    await mount();
    expect(chip()?.textContent).toContain("Boosting your Instagram post");
    await act(async () => { buttonWith("Draft the plan").click(); });
    const saved = h.created[0] as { apps: Record<string, { on: boolean }>; channelSettings: { meta?: { boost_post?: { id: string } } } };
    expect(saved.channelSettings.meta?.boost_post?.id).toBe("17900000000000001");
    expect(saved.apps.instagram?.on).toBe(true);
  });
  it("a post that is not a Facebook or Instagram post id is ignored, and the plain page is shown", async () => {
    h.search = "goal=boost_post&channel=meta&post=javascript:alert(1)";
    h.fromData.mockResolvedValue(boostDraft());
    await mount();
    expect(chip()).toBeNull();
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect((h.created[0] as { channelSettings: Record<string, unknown> }).channelSettings.meta).toBeUndefined();
  });
  it("★tapping another goal clears the post for good: going back to Boost a post does not bring it back, and nothing is saved with it", async () => {
    h.search = "goal=boost_post&channel=meta&post=555_777";
    h.fromData.mockResolvedValue(boostDraft());
    await mount();
    await act(async () => { (host!.querySelector('[aria-label="Goal: More orders"]') as HTMLElement).click(); });
    expect(chip()).toBeNull();
    await act(async () => { (host!.querySelector('[aria-label="Goal: Boost a post"]') as HTMLElement).click(); });
    expect(chip()).toBeNull();
    await act(async () => { buttonWith("Draft the plan").click(); });
    expect((h.created[0] as { channelSettings: Record<string, unknown> }).channelSettings.meta).toBeUndefined();
  });
  it("★opened again from another post's link (same page, new URL), it follows the URL: the new post and the Boost a post goal", async () => {
    h.search = "goal=boost_post&channel=meta&post=555_777";
    h.fromData.mockResolvedValue(boostDraft());
    await mount();
    await act(async () => { (host!.querySelector('[aria-label="Goal: More orders"]') as HTMLElement).click(); });
    expect(chip()).toBeNull();
    h.search = "goal=boost_post&channel=meta&post=17900000000000001";
    await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><NewCampaignScreen /></QueryClientProvider>); });
    await tick();
    expect(host!.querySelector('[aria-label="Goal: Boost a post"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(chip()?.textContent).toContain("Boosting your Instagram post");
  });
});
