// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ board: (() => ({})) as () => unknown, calls: [] as string[], noEcho: false }));

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/content/plan/pipeline", useRouter: () => ({ replace: () => undefined }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/hooks/use-url-param", async () => {
  const { useState } = await import("react");
  return { useUrlParam: (_n: string, f: string) => useState(f) };
});
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => null }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCostShort: ({ prefix = "" }: { prefix?: string }) => <>{prefix}40 Peaks</>, ActionCost: () => null }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => <nav aria-label="Plan sections" /> }));
vi.mock("@/lib/api/content", () => ({ deleteIdea: async () => ({}), setIdeaStarred: async () => ({}) }));
vi.mock("@/lib/api", async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, newActionKey: () => ({}), api: { get: async (p: string) => { h.calls.push(`GET ${p}`); const r = await h.board(); return p.includes("mine=1") && !h.noEcho ? { ...(r as object), mine: true } : r; }, post: async (p: string) => { h.calls.push(`POST ${p}`); return {}; }, patch: async (p: string) => { h.calls.push(`PATCH ${p}`); return {}; } } };
});

const Page = (await import("./page")).default;

let root: Root;
let container: HTMLDivElement;
const col = (stage: string, items: object[], count = items.length) => ({ stage, count, items });
const record = (o: object) => ({ key: "idea:1", kind: "idea", id: "1", title: "Plum cake spice mix", channels: ["linkedin"], stage: "being_written", approved: false, movedAt: new Date(Date.now() - 600_000).toISOString(), movedBy: "auto", href: "/dashboard/x", ...o });

beforeEach(() => {
  h.noEcho = false;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.board = () => ({ columns: [col("idea", [record({ key: "idea:9", id: "9", title: "Founder story", stage: "idea" })]), col("outline_ready", []), col("being_written", [record({})]), col("waiting_ok", [record({ key: "idea:2", id: "2", title: "Cardamom story", stage: "waiting_ok" })]), col("scheduled", []), col("posted", [], 3)] });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe("Content > Plan > By stage", () => {
  it("shows the columns, the promise that cards move by themselves, and the moved-by-itself line", async () => {
    await mount();
    expect(container.textContent).toContain("Cards move by themselves as the work moves.");
    expect(container.textContent).toContain("Being written");
    expect(container.textContent).toContain("Moved here by itself · ");
    expect(container.textContent).toContain("3 went out");
    expect(container.textContent).not.toMatch(/posts? wait/i); // the old banner is gone
  });

  it("has no drag handles: nothing on a card can be dragged", async () => {
    await mount();
    expect(container.querySelector("[draggable='true'], [aria-roledescription='sortable']")).toBeNull();
  });

  async function openMenu(title: string) {
    const more = container.querySelector(`button[aria-label="More for ${title}"]`) as HTMLButtonElement;
    await act(async () => { more.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 })); more.click(); });
    return document.body.textContent ?? "";
  }

  it("the ⋯ menu is closed until pressed; an idea not started has all four, and Not now goes through Plan's own route", async () => {
    await mount();
    expect(document.body.textContent).not.toContain("Back to Ideas");
    const menu = await openMenu("Founder story");
    expect(menu).toContain("Keep");
    expect(menu).toContain("Not now");
    expect(menu).toContain("Delete…");
    await act(async () => { ([...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent?.startsWith("Not now")) as HTMLElement).click(); });
    expect(h.calls).toContain("POST /v1/content/plan/ideas/9/set-aside");
    expect(h.calls.some((c) => c.startsWith("PATCH"))).toBe(false);
  });

  it("a card being written or waiting has Back to Ideas and Keep, never Not now or Delete", async () => {
    await mount();
    const menu = await openMenu("Plum cake spice mix");
    expect(menu).toContain("Back to Ideas");
    expect(menu).toContain("Keep");
    expect(menu).not.toContain("Not now");
    expect(menu).not.toContain("Delete…");
  });

  it("Kept, Stuck and the search are asked of the api, not cut from the 20 cards", async () => {
    await mount();
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Kept")) as HTMLElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(h.calls).toContain("GET /v1/content/plan/board?kept=1");
  });

  it("Mine is a chip beside Everyone's and asks the api for the signed-in person's cards", async () => {
    await mount();
    const chips = [...container.querySelectorAll("button")].map((b) => b.textContent ?? "");
    expect(chips.findIndex((t) => t.includes("Mine"))).toBeGreaterThan(chips.findIndex((t) => t.includes("Everyone")));
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Mine")) as HTMLElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(h.calls).toContain("GET /v1/content/plan/board?mine=1");
  });

  it("Mine with nothing says so in plain words", async () => {
    h.board = () => ({ columns: [col("idea", []), col("outline_ready", []), col("being_written", []), col("waiting_ok", []), col("scheduled", []), col("posted", [])] });
    await mount();
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Mine")) as HTMLElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(container.textContent).toContain("Nothing of yours here yet.");
    expect(container.textContent).not.toContain("No ideas yet");
  });

  it("under Mine there are no See all links to everyone's lists, and the went-out line carries no count", async () => {
    h.board = () => ({ columns: [col("idea", [record({ key: "idea:9", id: "9", title: "Mine idea", stage: "idea" })], 7), col("outline_ready", []), col("being_written", []), col("waiting_ok", []), col("scheduled", []), col("posted", [], 3)] });
    await mount();
    expect(container.textContent).toContain("See all 7");
    expect(container.textContent).toContain("3 went out");
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Mine")) as HTMLElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(container.textContent).not.toContain("See all");
    expect(container.textContent).toContain("Showing 1 of 7");
    expect(container.textContent).toContain("3 of yours went out");
    expect(container.textContent).toContain("See how they did");
  });

  it("switching to Mine never shows the previous list's cards under the Mine chip while it loads", async () => {
    await mount();
    expect(container.textContent).toContain("Founder story");
    let release: (v: unknown) => void = () => undefined;
    h.board = () => new Promise((r) => { release = r; }) as unknown as object;
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Mine")) as HTMLElement).click(); });
    expect(container.textContent).not.toContain("Founder story");
    expect(container.textContent).toContain("Loading your ideas");
    await act(async () => { release({ columns: [col("idea", [record({ key: "idea:5", id: "5", title: "Only mine", stage: "idea" })]), col("posted", [])] }); await new Promise((r) => setTimeout(r, 0)); });
    // One timer tick was not always enough on a loaded CI runner (b2c#1098, 2026-12-23): wait, bounded, for react-query to paint the answer
    for (let i = 0; i < 50 && !container.textContent?.includes("Only mine"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(container.textContent).toContain("Only mine");
  });

  it("a very large Posted count is shown as N+", async () => {
    h.board = () => ({ columns: [col("idea", [record({ stage: "idea" })]), col("posted", [], 8000)].map((c) => (c.stage === "posted" ? { ...c, countIsFloor: true } : c)) });
    await mount();
    expect(container.textContent).toContain("8000+ went out");
  });

  it("a Mine answer without the api's mine echo is an error, never the team's cards under Mine", async () => {
    h.noEcho = true;
    await mount();
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Mine")) as HTMLElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load your cards");
    expect(container.textContent).not.toContain("Founder story");
  });

  it("a Mine board that fails to load is an error, not 'Nothing of yours'", async () => {
    h.board = () => { throw new Error("500"); };
    await mount();
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Mine")) as HTMLElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load your cards");
    expect(container.textContent).not.toContain("Nothing of yours here yet.");
  });

  it("a board that fails to load is an error with Try again, never 'No ideas yet'", async () => {
    h.board = () => { throw new Error("404"); };
    await mount();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load your ideas");
    expect(container.textContent).not.toContain("No ideas yet");
  });

  it("Get ideas is a box that exists only after its button is pressed", async () => {
    await mount();
    expect(container.querySelector('[data-slot="press-box"]')).toBeNull();
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent === "Get ideas") as HTMLElement).click(); });
    expect(container.querySelector('[data-slot="press-box"]')).not.toBeNull();
  });
});
