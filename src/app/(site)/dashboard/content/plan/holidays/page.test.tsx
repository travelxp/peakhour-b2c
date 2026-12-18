// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ holidays: (() => ({ events: [] })) as () => unknown, streamBodies: [] as unknown[], toasts: [] as string[] }));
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
          return { taxonomy: { seasonalEvents: [{ name: "Christmas", month: 12, relevance: "hamper orders must ship early", dates: { [year]: `${year}-12-25` } }, { name: "New Year", month: 1, dates: { [year]: `${year}-01-01` } }] } };
        }
        throw new Error(`no route ${path}`);
      },
      put: async () => ({}),
      streamPost: async (_p: string, body: unknown) => {
        h.streamBodies.push(body);
        h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 1, firstIdeaId: "newidea" }, { key: "New Year|1", date: "x", ideaCount: 0, firstIdeaId: null }] });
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
});
