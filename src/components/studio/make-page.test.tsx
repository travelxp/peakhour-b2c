// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { PostIdea } from "@/lib/api/creative";

/**
 * Make is four steps on one page. The network, the hooks and the two lazy children (the brief and the product picker) are stubbed: what is
 * under test is which start is picked, what step 2 shows for it, and where Running now sits.
 */
let search = "";
let jobRows: Array<{ id: string }> = [];
const ideaList: PostIdea[] = [
  { id: "i1", kind: "restock", format: "feed", reason: "Back in stock this week", products: [{ id: "p1", title: "Silk saree" }], productIds: ["p1"], facts: {} } as unknown as PostIdea,
];
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => "/dashboard/studio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>) =>
    String(loader).includes("brief-screen")
      ? function BriefStub(p: Record<string, unknown>) {
          return <div data-testid="brief" data-props={JSON.stringify(p)} />;
        }
      : function PickerStub(p: { open: boolean; onChange: (ids: string[]) => void }) {
          return p.open ? <button type="button" data-testid="picker" onClick={() => p.onChange(["p1", "p2"])}>picker</button> : null;
        },
}));
vi.mock("@/hooks/use-jobs", () => ({
  useJobs: () => ({ data: { rows: jobRows }, isPending: false, isError: false }),
  useCancelJob: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/use-studio-flow", () => ({
  useStudioAbilities: () => ({ canMake: true }),
  useShortlistCount: () => ({ data: 3 }),
}));
vi.mock("@/hooks/use-studio-library", () => ({ useLibrary: () => ({ isPending: false, isError: false, data: { items: [] } }) }));
vi.mock("@/hooks/use-idea-not-now", () => ({ useIdeaNotNow: () => ({ hidden: new Set<string>(), announcement: "", onNotNow: vi.fn() }) }));
vi.mock("@/hooks/use-studio", () => ({
  usePostIdeas: () => ({ data: { ideas: ideaList, coolingDays: 7 }, isPending: false, isError: false, isFetching: false, refetch: vi.fn() }),
  usePlanIdeas: () => ({ data: { ideas: [] }, isPending: false, isError: false, isFetching: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/studio", async (orig) => ({ ...(await orig<typeof import("@/lib/studio")>()), ideasFeedStatus: () => "ready", goodUntil: () => null }));

const { MakePage, START_KEY, initialStart } = await import("./make-page");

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
const brief = () => host.querySelector('[data-testid="brief"]');
const radio = (name: RegExp) => [...host.querySelectorAll('[role="radio"]')].find((r) => name.test(r.textContent ?? "")) as HTMLElement;
const click = (el: Element) => act(async () => void (el as HTMLElement).click());

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  search = "";
  jobRows = [];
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
    expect(JSON.parse(brief()!.getAttribute("data-props")!)).toEqual({ startBlank: true });
    expect(host.querySelector('[aria-current="step"]')?.textContent).toContain("Describe it, make previews");
    expect(window.localStorage.getItem(START_KEY)).toBe("scratch");
  });

  it("A product opens the picker, then the brief holds the chosen products", async () => {
    await mount();
    await click(radio(/A product/));
    expect(host.textContent).toContain("Choose a product above.");
    await click(host.querySelector('[data-testid="picker"]')!);
    expect(JSON.parse(brief()!.getAttribute("data-props")!)).toEqual({ startProductIds: ["p1", "p2"] });
    expect(host.textContent).toContain("2 products chosen");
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

  it("arrow keys move between the choices without picking", async () => {
    await mount();
    const first = radio(/A product/);
    first.focus();
    await act(async () => void first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    expect(document.activeElement).toBe(radio(/An idea/));
    expect(host.querySelectorAll('[role="radio"][aria-checked="true"]')).toHaveLength(0);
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
