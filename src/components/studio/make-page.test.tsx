// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useState } from "react";
import type { PlanIdea, PostIdea } from "@/lib/api/creative";

/**
 * Make is four steps on one page. The network, the hooks and the two lazy children (the brief and the product picker) are stubbed: what is
 * under test is which start is picked, what step 2 shows for it, and where Running now sits.
 */
let search = "";
const replaceMock = vi.fn();
let jobRows: Array<{ id: string }> = [];
let planList: PlanIdea[] = [];
/** The store's product count: a number once read, null while it is not (or the read failed). */
let storeCount: number | null = null;
const ideaList: PostIdea[] = [
  { id: "i1", kind: "restock", format: "feed", reason: "Back in stock this week", products: [{ id: "p1", title: "Silk saree" }], productIds: ["p1"], facts: {} } as unknown as PostIdea,
];
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => "/dashboard/studio",
  useRouter: () => ({ push: vi.fn(), replace: replaceMock }),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
// The brief is one stub that keeps its own typed text and a mount number, and hands its props to `last`, so a remount or a wrong prop shows.
let mounts = 0;
let last: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
vi.mock("next/dynamic", () => ({
  default: () =>
    function BriefStub(p: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
      const [id] = useState(() => ++mounts);
      const [typed, setTyped] = useState("");
      last = p;
      return <input data-testid="brief" data-instance={id} data-props={JSON.stringify(p)} value={typed} onChange={(e) => setTyped(e.target.value)} />;
    },
}));
vi.mock("@/hooks/use-jobs", () => ({
  useJobs: () => ({ data: { rows: jobRows }, isPending: false, isError: false }),
  useCancelJob: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/use-studio-flow", () => ({
  useStudioAbilities: () => ({ canMake: true }),
  useShortlistCount: () => ({ data: 3 }),
  useStoreProductCount: () => ({ data: storeCount === null ? undefined : { count: storeCount } }),
}));
vi.mock("@/hooks/use-studio-library", () => ({ useLibrary: () => ({ isPending: false, isError: false, data: { items: [] } }) }));
vi.mock("@/hooks/use-idea-not-now", () => ({ useIdeaNotNow: () => ({ hidden: new Set<string>(), announcement: "", onNotNow: vi.fn() }) }));
vi.mock("@/hooks/use-studio", () => ({
  useStudioPrefs: () => ({ proTools: false, loading: false }),
  usePostIdeas: () => ({ data: { ideas: ideaList, coolingDays: 7 }, isPending: false, isError: false, isFetching: false, refetch: vi.fn() }),
  usePlanIdeas: () => ({ data: { ideas: planList }, isPending: false, isError: false, isFetching: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/studio", async (orig) => ({ ...(await orig<typeof import("@/lib/studio")>()), ideasFeedStatus: () => "ready", goodUntil: () => null }));

const { MakePage, START_KEY, initialStart, pickedLine } = await import("./make-page");

// A plain in-memory storage: the same on every runner.
const store = new Map<string, string>();
Object.defineProperty(window, "localStorage", {
  configurable: true,
  value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() },
});

let root: Root;
let host: HTMLDivElement;
const mount = async () => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MakePage />));
};
const typeInto = (input: HTMLInputElement, v: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, v);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const brief = () => host.querySelector('[data-testid="brief"]');
const radio = (name: RegExp) => [...host.querySelectorAll('[role="radio"]')].find((r) => name.test(r.textContent ?? "")) as HTMLElement;
const click = (el: Element) => act(async () => void (el as HTMLElement).click());

beforeEach(() => {
  mounts = 0;
  replaceMock.mockClear();
  last = {};
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  search = "";
  jobRows = [];
  planList = [];
  storeCount = null;
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  host?.remove();
  root = undefined as never;
});

describe("initialStart", () => {
  it("the address wins, then the last pick, then nothing", () => {
    expect(initialStart("scratch", "product")).toBe("scratch");
    expect(initialStart(null, "idea")).toBe("idea");
    expect(initialStart("nonsense", "nonsense")).toBeNull();
    expect(initialStart(null, null)).toBeNull();
  });
});

describe("Make page", () => {
  it("a first visit picks nothing: step 1 current and a placeholder in step 2", async () => {
    await mount();
    expect(host.textContent).toContain("Choose a way to start above.");
    expect(brief()).toBeNull();
    expect(host.querySelectorAll('[role="radio"][aria-checked="true"]')).toHaveLength(0);
    expect(host.querySelector('[aria-current="step"]')?.textContent).toContain("Choose what to make");
  });

  it("Start from scratch opens a blank brief and moves the strip to step 2", async () => {
    await mount();
    await click(radio(/Start from scratch/));
    expect(JSON.parse(brief()!.getAttribute("data-props")!)).toMatchObject({ free: true, pendingAction: "focusScene" });
    expect(host.querySelector('[aria-current="step"]')?.textContent).toContain("Describe it, make previews");
    expect(window.localStorage.getItem(START_KEY)).toBe("scratch");
  });

  it("A product press sets a one-shot ask for the brief, already there when the brief first mounts", async () => {
    await mount();
    await click(radio(/A product/));
    expect(last.pendingAction).toBe("openPicker");
    expect(host.textContent).toContain("0 products chosen");
    await act(async () => last.onActionDone());
    expect(last.pendingAction).toBeNull();
    await act(async () => last.onProductsChange(["p1", "p2"]));
    expect(host.textContent).toContain("2 products chosen");
    await act(async () => last.onProductsChange(["p2"])); // removed inside the brief
    expect(host.textContent).toContain("1 product chosen");
    await click([...host.querySelectorAll("button")].find((b) => b.textContent === "Change products")!);
    expect(last.pendingAction).toBe("changeProducts");
  });

  it("product and scratch share one brief: switching keeps the instance and what was typed", async () => {
    await mount();
    await click(radio(/Start from scratch/));
    const input = brief() as HTMLInputElement;
    await typeInto(input, "a wooden table");
    const id = input.getAttribute("data-instance");
    await click(radio(/A product/));
    await act(async () => last.onProductsChange(["p1"]));
    await act(async () => last.onProductsChange(["p1", "p2"])); // a toggle
    expect((brief() as HTMLInputElement).value).toBe("a wooden table");
    expect(brief()!.getAttribute("data-instance")).toBe(id);
    await click(radio(/Start from scratch/));
    expect(brief()!.getAttribute("data-instance")).toBe(id);
    expect(mounts).toBe(1);
  });

  it("an idea in between keeps the free brief mounted (hidden): back again, the same plan and the same text", async () => {
    await mount();
    await click(radio(/Start from scratch/));
    const input = brief() as HTMLInputElement;
    await typeInto(input, "a wooden table");
    const id = input.getAttribute("data-instance");
    await click(radio(/An idea/));
    expect(host.querySelector('[data-slot="studio-free-brief"]')!.hasAttribute("hidden")).toBe(true);
    await click(radio(/A product/));
    expect(host.querySelector('[data-slot="studio-free-brief"]')!.hasAttribute("hidden")).toBe(false);
    const again = host.querySelector('[data-slot="studio-free-brief"] [data-testid="brief"]') as HTMLInputElement;
    expect(again.getAttribute("data-instance")).toBe(id);
    expect(again.value).toBe("a wooden table");
    expect(mounts).toBe(1);
  });

  it("a press drops start from the address and keeps the other params; no start, no replace", async () => {
    search = "start=scratch&x=1";
    await mount();
    await click(radio(/An idea/));
    expect(replaceMock).toHaveBeenCalledWith("/dashboard/studio?x=1");
    await act(async () => root.unmount());
    host.remove();
    replaceMock.mockClear();
    search = "start=idea";
    await mount();
    await click(radio(/A product/));
    expect(replaceMock).toHaveBeenCalledWith("/dashboard/studio");
    await act(async () => root.unmount());
    host.remove();
    replaceMock.mockClear();
    search = "";
    await mount();
    await click(radio(/A product/));
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("the ask is made only by a press: a restored pick or ?start= asks nothing", async () => {
    window.localStorage.setItem(START_KEY, "scratch");
    await mount();
    expect(last.pendingAction).toBeNull();
    await act(async () => root.unmount());
    host.remove();
    window.localStorage.clear();
    search = "start=scratch";
    await mount();
    expect(last.pendingAction).toBeNull();
    await click(radio(/Start from scratch/));
    expect(last.pendingAction).toBe("focusScene");
  });

  it("an idea is picked only while An idea is the start (a stale pick never shows an Already made)", async () => {
    await mount();
    await click(radio(/An idea/));
    await click(host.querySelector('ul[aria-label="Ideas from your products"] button[aria-pressed]')!);
    expect(host.textContent).toContain("Already made for this idea");
    await click(radio(/Start from scratch/));
    expect(host.textContent).not.toContain("Already made for this idea");
  });

  it("the strip stays on step 1 until something is chosen", async () => {
    const cur = () => host.querySelector('[aria-current="step"]')?.textContent ?? "";
    await mount();
    await click(radio(/A product/));
    expect(cur()).toContain("Choose what to make");
    await act(async () => last.onProductsChange(["p1"]));
    expect(cur()).toContain("Describe it");
    await click(radio(/An idea/));
    expect(cur()).toContain("Choose what to make");
    await click(host.querySelector('ul[aria-label="Ideas from your products"] button[aria-pressed]')!);
    expect(cur()).toContain("Describe it");
    await click(radio(/Start from scratch/));
    expect(cur()).toContain("Describe it");
  });

  it("An idea lists the ideas in step 1 and the brief for the one picked fills step 2", async () => {
    await mount();
    await click(radio(/An idea/));
    expect(host.textContent).toContain("Pick an idea above.");
    expect(host.textContent).toContain("Back in stock this week");
    await click(host.querySelector('ul[aria-label="Ideas from your products"] button[aria-pressed]')!);
    expect(JSON.parse(brief()!.getAttribute("data-props")!)).toEqual({ embeddedIdeaId: "i1" });
  });

  it("?start=scratch opens the blank brief without a click", async () => {
    search = "start=scratch";
    await mount();
    expect(brief()).not.toBeNull();
    expect(radio(/Start from scratch/).getAttribute("aria-checked")).toBe("true");
  });

  it("the last pick in this browser is restored", async () => {
    window.localStorage.setItem(START_KEY, "idea");
    await mount();
    expect(radio(/An idea/).getAttribute("aria-checked")).toBe("true");
    expect(host.textContent).toContain("Pick an idea above.");
  });

  it("arrow keys move the focus and pick, without opening the picker or the focus ask", async () => {
    await mount();
    const first = radio(/A product/);
    expect(first.tabIndex).toBe(0);
    expect(radio(/An idea/).tabIndex).toBe(-1);
    first.focus();
    await act(async () => void first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    expect(document.activeElement).toBe(radio(/An idea/));
    expect(radio(/An idea/).getAttribute("aria-checked")).toBe("true");
    expect(radio(/An idea/).tabIndex).toBe(0);
    expect(radio(/A product/).tabIndex).toBe(-1);
    await act(async () => void radio(/An idea/).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    expect(radio(/Start from scratch/).getAttribute("aria-checked")).toBe("true");
    expect(last.pendingAction).toBeNull();
    await act(async () => void radio(/Start from scratch/).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
    await act(async () => void radio(/An idea/).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
    expect(radio(/A product/).getAttribute("aria-checked")).toBe("true");
  });

  it("Running now comes after every step card, and the running link shows only with Studio jobs", async () => {
    await mount();
    expect(host.querySelector('a[href="#studio-running-now"]')).toBeNull();
    expect(host.querySelector("#studio-running-now")).toBeNull();
    await act(async () => root.unmount());
    host.remove();
    jobRows = [
      { _id: "j1", kind: "creative_previews", creativeId: "c1" },
      { _id: "j2", kind: "some_other_job" },
    ] as never;
    await mount();
    expect(host.querySelector('a[href="#studio-running-now"]')?.textContent).toBe("1 running");
    const running = host.querySelector("#studio-running-now")!;
    for (const n of [1, 2, 3, 4]) {
      const card = host.querySelector(`[data-slot="studio-step-${n}"]`)!;
      expect(card.compareDocumentPosition(running) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("step 4 links to the Shortlist with the count waiting", async () => {
    await mount();
    expect(host.querySelector('[data-slot="studio-step-4"] a')?.textContent).toBe("Go to Shortlist · 3 waiting");
  });
});

const DAY = new Date("2026-12-12T00:00:00.000Z").toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const planIdea = (over: Partial<PlanIdea> = {}): PlanIdea => ({ id: "x1", title: "Christmas hamper teaser", summary: "", channels: ["instagram"], targetDate: "2026-12-12T00:00:00.000Z", made: { plans: 1, keptPreviews: 3, hasFinal: false, latestCreativeId: null }, ...over });

describe("MAKE3: scratch fields and the picked line", () => {
  it("only Start from scratch asks the brief for 'Where will you use it?' and a reference; a product start does not", async () => {
    await mount();
    await click(radio(/A product/));
    expect(last.scratchFields).toBe(false);
    await click(radio(/Start from scratch/));
    expect(last.scratchFields).toBe(true);
  });

  it("pickedLine: the idea, its channels, its day and the previews already kept; parts it lacks are left out", () => {
    expect(pickedLine(planIdea())).toEqual({ text: `Christmas hamper teaser · Instagram · post on ${DAY}`, kept: "3 previews already kept" });
    expect(pickedLine(planIdea({ channels: [], targetDate: null, made: { plans: 0, keptPreviews: 1, hasFinal: false } }))).toEqual({ text: "Christmas hamper teaser", kept: "1 preview already kept" });
    expect(pickedLine(planIdea({ made: { plans: 0, keptPreviews: 0, hasFinal: false } })).kept).toBeNull();
  });

  it("picking a Content Plan idea writes the Picked line with a link to Content Plan", async () => {
    planList = [planIdea()];
    await mount();
    await click(radio(/An idea/));
    await click([...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Ideas from Content Plan"))!);
    const pick = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Christmas hamper teaser"));
    await click(pick!);
    const line = host.querySelector('[data-slot="studio-picked"]');
    expect(line?.textContent).toContain(`Picked: Christmas hamper teaser · Instagram · post on ${DAY} · 3 previews already kept`);
    expect(line?.querySelector("a")?.getAttribute("href")).toBe("/dashboard/content/plan");
  });
});

describe("the start cards say what the store holds", () => {
  const facts = () => [...host.querySelectorAll('[role="radio"]')].map((r) => r.textContent ?? "");
  it("a product count and the planned posts read on their cards", async () => {
    storeCount = 142;
    planList = [planIdea(), planIdea({ id: "x2", title: "Second" })];
    await mount();
    const [product, idea, scratch] = facts();
    expect(product).toContain("142 in your store. Uses the real pack, never a made-up label.");
    expect(idea).toContain("2 posts planned in Content Plan, each with its date and channel.");
    expect(scratch).toContain("Describe any picture. No product or idea needed.");
  });
  it("one post reads in the singular", async () => {
    planList = [planIdea()];
    await mount();
    expect(facts()[1]).toContain("1 post planned in Content Plan, with its date and channel.");
  });
  it("a count that is not known or is none keeps the plain line (never '0 in your store')", async () => {
    storeCount = null;
    planList = [];
    await mount();
    const [product, idea] = facts();
    expect(product).toContain("Uses your real product photo.");
    expect(idea).toContain("Ideas from your products and your Content Plan.");
    expect(product).not.toMatch(/\b0\b/);
    expect(idea).not.toMatch(/\b0\b/);
  });
});
