// @vitest-environment jsdom
/**
 * GH-E: the starting plan on the first-run screen. The kind of business and "What do you want more of?" are asked (prefilled from detection),
 * the goal, channels and budget each show their reason, and the proposed ceiling is only taken when the owner presses "Use this ceiling".
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { DraftOffer, FirstRunDraftResponse, FirstRunDraftRequest, StartingPlan } from "@/lib/api/growth-v2";

const LEADS: DraftOffer = {
  kind: "leads", source: "win_definition", optimizeFor: "count", label: "Leads", focusSuggestions: [],
  defaultTarget: { kind: "cost_per_outcome", value: 350, low: 100, high: 1500, currency: "INR" }, targetSource: "playbook",
};
const plan = (over: Partial<StartingPlan> = {}): StartingPlan => ({
  businessType: { value: "service_b2b", basis: ["The plan is measured on leads."], default: true },
  askBusinessType: true,
  businessTypes: ["store", "service_b2b", "local", "app", "other"],
  wantMore: { options: [{ key: "orders", label: "Orders" }, { key: "leads", label: "Leads" }, { key: "awareness", label: "Awareness" }, { key: "visits", label: "Visits" }], selected: "leads", default: true },
  goals: [{ kind: "leads", label: "Leads", why: "You want more leads.", target: { value: 350, unit: "cost_per_outcome", currency: "INR", low: 100, high: 1500, basis: ["Businesses like yours on Peakhour."], default: true } }],
  notOffered: [],
  channels: [
    { platform: "linkedin", role: "test", monthlyShare: 0.35, what: "A lead form on LinkedIn.", connected: false, basis: ["The usual starting split."], default: true },
    { platform: "google_ads", role: "lead", monthlyShare: 0.65, what: "Google Search on what clients ask for.", connected: true, basis: ["The usual starting split."], default: true },
  ],
  budget: { value: { amount: 45000, currency: "INR" }, basis: ["12 leads a month at INR 12500 each is worth INR 150000; 30% of that is INR 45000."], default: false, needsConfirmation: true },
  newBusiness: false, ...over,
});
const draft = (sp: StartingPlan | undefined, over: Partial<FirstRunDraftResponse> = {}): FirstRunDraftResponse => ({
  alreadyActive: false, currency: "INR", timeZone: { value: "Asia/Kolkata" }, offers: [LEADS], locked: [], askAboutStores: false,
  playbook: { id: "p", version: 1, title: "Services" }, channels: [],
  ceilingBands: { currency: "INR", bands: [{ key: "starter", amount: 30000 }, { key: "steady", amount: 60000 }, { key: "growth", amount: 120000 }] },
  excludedByGuardrails: [], ...(sp ? { startingPlan: sp } : {}), ...over,
});

const h = vi.hoisted(() => ({ asked: [] as unknown[], sp: undefined as unknown, over: {} as Record<string, unknown>, spFor: undefined as undefined | ((b: FirstRunDraftRequest) => unknown), mutate: vi.fn() }));
vi.mock("@/lib/api/growth-v2", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/growth-v2")>()),
  useFirstRunDraft: (body: FirstRunDraftRequest) => {
    h.asked.push(body);
    return { data: draft((h.spFor ? h.spFor(body) : h.sp) as StartingPlan | undefined, h.over as Partial<FirstRunDraftResponse>), isError: false, isPlaceholderData: false };
  },
  useStartPlan: () => ({ isSuccess: false, isError: false, isPending: false, reset: vi.fn(), mutate: h.mutate }),
  usePatchRules: () => ({ isPending: false, isError: false, mutate: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1" }, org: { _id: "org-1" }, orgs: [{ _id: "org-1", role: "owner" }] }) }));
vi.mock("@/lib/api/growth-v2-signal", () => ({ useSignalReadiness: () => ({ data: { complete: true, platforms: [] } }) }));
vi.mock("./signal-step", () => ({ SignalStep: () => null }));
vi.mock("./share-results-opt-in", () => ({ ShareResultsOptIn: () => null }));
vi.mock("./meta-quick-start", () => ({ MetaQuickStart: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { FirstRunScreen } = await import("./first-run-screen");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
const mount = async (sp: StartingPlan | undefined, over: Record<string, unknown> = {}) => {
  h.sp = sp;
  h.over = over;
  h.spFor = undefined;
  h.asked.length = 0;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<FirstRunScreen />));
};
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});
const button = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
const card = () => document.querySelector('[data-testid="starting-plan"]') as HTMLElement;

describe("first run: the starting plan", () => {
  it("asks the kind of business prefilled from detection, and what you want more of, each with its reason", async () => {
    await mount(plan());
    expect(card()).toBeTruthy();
    expect(button("Services for businesses")!.getAttribute("aria-pressed")).toBe("true");
    expect(button("A local business")!.getAttribute("aria-pressed")).toBe("false");
    expect(card().textContent).toContain("We think services for businesses: The plan is measured on leads.");
    expect(button("Leads")!.getAttribute("aria-pressed")).toBe("true");
    expect(button("Awareness")).toBeTruthy();
    expect(button("Visits")).toBeTruthy();
  });

  it("shows the goal with its basis, and each channel with its share, what it does and whether it is connected", async () => {
    await mount(plan());
    const t = card().textContent!;
    expect(t).toContain("You want more leads.");
    expect(t).toContain("Businesses like yours on Peakhour.");
    expect(t).toContain("A starting guess your results replace.");
    expect(t).toContain("LinkedIn");
    expect(t).toContain("35%");
    expect(t).toContain("A lead form on LinkedIn.");
    expect(t).toContain("65%");
    expect(t).toContain("Not connected yet");
  });

  it("answering the kind or the want asks the api again with it", async () => {
    await mount(plan());
    await act(async () => button("A local business")!.click());
    expect(h.asked.at(-1)).toMatchObject({ businessType: "local" });
    await act(async () => button("Visits")!.click());
    expect(h.asked.at(-1)).toMatchObject({ businessType: "local", wantMore: "visits" });
  });

  it("★the proposed ceiling is shown for confirmation and is NOT put in the ceiling box until the owner presses the button", async () => {
    await mount(plan());
    const box = () => document.getElementById("first-run-ceiling") as HTMLInputElement;
    const proposal = document.querySelector('[data-testid="ceiling-proposal"]')!.textContent!;
    expect(proposal).toContain("45,000");
    expect(proposal).toContain("12 leads a month");
    expect(proposal).toContain("Nothing is set until you confirm it");
    expect(box().value).toBe("60000");
    await act(async () => button("Use this ceiling")!.click());
    expect(box().value).toBe("45000");
    expect(button("Using this ceiling")).toBeTruthy();
  });

  it("with no history there is no proposal, only the reason, and a goal that cannot be measured is said so", async () => {
    await mount(plan({ budget: { absent: "There is no sales history or lead value to propose a ceiling from yet." }, goals: [], notOffered: [{ kind: "traffic", reason: "Not available for this business yet: what it needs is not connected." }], newBusiness: true }));
    const t = card().textContent!;
    expect(t).toContain("There is no sales history or lead value to propose a ceiling from yet.");
    expect(t).not.toContain("Use this ceiling");
    expect(t).toContain("Not available yet: Not available for this business yet");
    expect(t).toContain("You have no results here yet");
  });

  it("changing the kind drops a ceiling taken from the old proposal when the proposal changes, but keeps one the owner typed, or the same proposal", async () => {
    await mount(plan());
    // the api proposes another amount once the kind is local
    h.spFor = (b) => plan(b.businessType === "local" ? { budget: { value: { amount: 20000, currency: "INR" }, basis: ["b"], default: false, needsConfirmation: true } } : {});
    const box = () => document.getElementById("first-run-ceiling") as HTMLInputElement;
    await act(async () => button("Use this ceiling")!.click());
    expect(box().value).toBe("45000");
    await act(async () => button("A local business")!.click());
    expect(box().value).toBe("60000");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box(), "70000");
      box().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("An app")!.click());
    expect(box().value).toBe("70000");
  });

  it("with lines to tick the want-more question and goal are not asked (the api drafts lines from the catalog, not from it)", async () => {
    const line = { id: "l1", label: "Flights", matched: true, score: 3, why: "w", offers: [LEADS], locked: [] };
    await mount(plan(), { lines: [line] });
    expect(button("Awareness")).toBeUndefined();
    expect(card().textContent).not.toContain("What do you want more of?");
    expect(card().textContent).not.toContain("Your goal");
    expect(button("A local business")).toBeTruthy();
  });

  it("★a proposal equal to the default band is not shown as taken until the owner presses the button, and editing the box un-takes it", async () => {
    // the default (steady) band is 60,000: propose the same number
    await mount(plan({ budget: { value: { amount: 60000, currency: "INR" }, basis: ["b"], default: false, needsConfirmation: true } }));
    const box = () => document.getElementById("first-run-ceiling") as HTMLInputElement;
    expect(box().value).toBe("60000");
    expect(button("Using this ceiling")).toBeUndefined();
    expect(button("Use this ceiling")!.getAttribute("aria-pressed")).toBe("false");
    await act(async () => button("Use this ceiling")!.click());
    expect(button("Using this ceiling")!.getAttribute("aria-pressed")).toBe("true");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box(), "60000 ".trim() + "0");
      box().dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(button("Using this ceiling")).toBeUndefined();
  });

  it("a kind the api sends that this build has no word for is shown humanised and does not crash", async () => {
    await mount(plan({ businessType: { value: "marketplace_seller" as never, basis: ["b"], default: true }, businessTypes: ["store", "marketplace_seller" as never] }));
    expect(button("Marketplace seller")).toBeTruthy();
    expect(card().textContent).toContain("We think marketplace seller");
  });

  it("with lines to tick, changing the kind of business keeps the ticked lines", async () => {
    const lineA = { id: "a", label: "Flights", matched: true, score: 3, why: "w", offers: [LEADS], locked: [] };
    const lineB = { id: "b", label: "Hotels", matched: true, score: 3, why: "w", offers: [LEADS], locked: [] };
    await mount(plan(), { lines: [lineA, lineB] });
    const boxes = () => [...document.querySelectorAll('input[type="checkbox"]')] as HTMLInputElement[];
    await act(async () => boxes()[1]!.click());
    expect(boxes().map((b) => b.checked)).toEqual([true, false]);
    await act(async () => button("A local business")!.click());
    expect(boxes().map((b) => b.checked)).toEqual([true, false]);
  });

  it("a business that already has a plan, or a draft without a starting plan, shows no card", async () => {
    await mount(undefined);
    expect(card()).toBeNull();
  });
});
