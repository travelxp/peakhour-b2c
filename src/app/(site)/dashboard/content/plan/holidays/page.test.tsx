// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ after: null as null | (() => unknown), holidays: (() => ({ events: [] })) as () => unknown, streamBodies: [] as unknown[], toasts: [] as string[] }));
vi.mock("sonner", () => ({ toast: { error: (m: string) => h.toasts.push(m), success: (m: string) => h.toasts.push(m) } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/content/plan/holidays", useRouter: () => ({ replace: () => undefined }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => null }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, business: { _id: "b" } }) }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCostShort: ({ prefix = "" }: { prefix?: string }) => <>{prefix}40 Peaks</>, ActionCost: () => null }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => <nav aria-label="Plan sections" /> }));
vi.mock("@/lib/api", async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  const year = new Date().getUTCFullYear() + 1;
  return {
    ...real,
    newActionKey: () => ({}),
    api: {
      get: async (path: string) => {
        if (path.startsWith("/v1/content/plan/holidays")) return h.holidays();
        if (path.startsWith("/v1/dashboard/org")) {
          return { taxonomy: { seasonalEvents: [{ name: "Christmas", month: 12, relevance: "hamper orders must ship early", dates: { [year]: `${year}-12-25` } }, { name: "New Year", month: 1, dates: { [year]: `${year}-01-01` } }, { name: "Eid", month: 4, status: "tentative", dates: { [year]: `${year}-04-10` } }, { name: "Onam", month: 8, dates: { [year]: `${year}-08-26` } }, { name: "Boyne", month: 7, region: "IE-NI", dates: { [year]: `${year}-07-12` } }] } };
        }
        throw new Error(`no route ${path}`);
      },
      put: async () => ({}),
      streamPost: async (_p: string, body: unknown) => {
        h.streamBodies.push(body);
        h.holidays = h.after ?? (() => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 1, firstIdeaId: "newidea" }, { key: "New Year|1", date: "x", ideaCount: 0, firstIdeaId: null }] }));
        return new Response(JSON.stringify({ data: { suggestions: [{ topic: "Hampers" }] } }), { headers: { "content-type": "application/json" } });
      },
    },
  };
});

const Page = (await import("./page")).default;

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.streamBodies = [];
  h.after = null;
  h.toasts = [];
  h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 2, firstIdeaId: "abc123" }, { key: "New Year|1", date: "x", ideaCount: 0, firstIdeaId: null }] });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}
const press = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(text)) ?? null;
const rowOf = (name: string) => [...container.querySelectorAll("h3")].find((e) => e.textContent === name)?.closest("div.rounded-lg") as HTMLElement;

describe("Content > Plan > Holidays: ideas per date", () => {
  it("a date with ideas says how many and opens the best one; a date without says No idea yet and offers Get ideas", async () => {
    await mount();
    const xmas = rowOf("Christmas");
    expect(xmas.textContent).toContain("2 ideas");
    expect(xmas.textContent).toContain("hamper orders must ship early");
    expect(xmas.querySelector("a")?.getAttribute("href")).toBe("/dashboard/strategist/abc123");
    expect(xmas.textContent).not.toContain("Get ideas");
    const ny = rowOf("New Year");
    expect(ny.textContent).toContain("No idea yet");
    expect(ny.textContent).toContain("Get ideas · 40 Peaks");
    expect(ny.querySelector("a")).toBeNull();
  });

  it("says 1 idea, not 1 ideas", async () => {
    h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 1, firstIdeaId: "a" }] });
    await mount();
    expect(rowOf("Christmas").textContent).toContain("1 idea");
    expect(rowOf("Christmas").textContent).not.toContain("1 ideas");
  });

  it("a failed read is an error with Try again, never 'No idea yet'", async () => {
    h.holidays = () => { throw new Error("down"); };
    await mount();
    expect(container.textContent).toContain("Couldn't load how many ideas each date has");
    expect(container.textContent).not.toContain("No idea yet");
    expect(button("Try again")).not.toBeNull();
    expect(button("Get ideas")).not.toBeNull();
  });

  it("Get ideas on a date names it to the api, and the row updates without a reload", async () => {
    await mount();
    await press(rowOf("New Year").querySelector("button[aria-label='Get ideas for New Year']"));
    // the box's own button (the row's button carries an aria-label)
    await press([...container.querySelectorAll("button:not([aria-label])")].find((b) => b.textContent?.startsWith("Get ideas")) ?? null);
    expect(h.streamBodies[0]).toMatchObject({ forEvent: { key: "New Year|1" } });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(rowOf("Christmas").textContent).toContain("1 idea");
    expect(rowOf("Christmas").querySelector("a")?.getAttribute("href")).toBe("/dashboard/strategist/newidea");
  });

  it("closing the box after the first idea arrives puts focus on the new Open idea link, not on the removed button", async () => {
    h.after = () => ({ events: [{ key: "New Year|1", date: "x", ideaCount: 1, firstIdeaId: "ny1" }] });
    await mount();
    await press(rowOf("New Year").querySelector("button[aria-label='Get ideas for New Year']"));
    await press([...container.querySelectorAll("button:not([aria-label])")].find((b) => b.textContent?.startsWith("Get ideas")) ?? null);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await press(button("Done"));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const link = rowOf("New Year").querySelector("a");
    expect(link?.getAttribute("href")).toBe("/dashboard/strategist/ny1");
    expect(document.activeElement).toBe(link);
  });

  it("Get ideas is hidden exactly where the api says the date makes no ideas (its flag wins), shown where it says it does", async () => {
    h.holidays = () => ({ events: [{ key: "Boyne|7", date: "x", ideaCount: 0, firstIdeaId: null, canGetIdeas: false }, { key: "Onam|8", date: "x", ideaCount: 0, firstIdeaId: null, canGetIdeas: true }, { key: "Christmas|12", date: "x", ideaCount: 0, firstIdeaId: null, canGetIdeas: false }] });
    await mount();
    expect(rowOf("Boyne").textContent).not.toContain("Get ideas");
    expect(rowOf("Boyne").textContent).not.toContain("No idea yet");
    expect(rowOf("Onam").textContent).toContain("Get ideas");
    // the api's flag beats the page's own status rule, so the button and the api's refusal can never disagree
    expect(rowOf("Christmas").textContent).not.toContain("Get ideas");
  });

  it("with the read down, a regional or tentative date still hides Get ideas by the page's own rule", async () => {
    h.holidays = () => { throw new Error("down"); };
    await mount();
    expect(rowOf("Boyne").textContent).not.toContain("Get ideas");
    expect(rowOf("Eid").textContent).not.toContain("Get ideas");
    expect(rowOf("Onam").textContent).toContain("Get ideas");
  });

  it("a count with no idea to open still says the count, without a link, never No idea yet", async () => {
    h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 3, firstIdeaId: null }] });
    await mount();
    expect(rowOf("Christmas").textContent).toContain("3 ideas");
    expect(rowOf("Christmas").textContent).not.toContain("No idea yet");
    expect(rowOf("Christmas").querySelector("a")).toBeNull();
  });

  it("a date that makes no ideas yet (tentative) says N ideas when it has them and nothing when it has none", async () => {
    h.holidays = () => ({ events: [{ key: "Eid|4", date: "x", ideaCount: 2, firstIdeaId: "e1" }] });
    await mount();
    expect(rowOf("Eid").textContent).toContain("2 ideas");
    h.holidays = () => ({ events: [] });
    act(() => root.unmount());
    root = createRoot(container);
    await mount();
    expect(rowOf("Eid").textContent).not.toContain("No idea yet");
  });

  it("the idea counts are read again after the list is saved (the same query key the Ideas page uses)", async () => {
    const { planKeys } = await import("../_lib/plan-api");
    expect(planKeys.holidays).toEqual(["pipeline-ideas", "plan", "holidays"]);
  });
});
