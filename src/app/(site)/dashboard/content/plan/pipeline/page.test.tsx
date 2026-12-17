// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ board: (() => ({})) as () => unknown }));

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
  return { ...real, newActionKey: () => ({}), api: { get: async () => h.board(), post: async () => h.board(), patch: async () => ({}) } };
});

const Page = (await import("./page")).default;

let root: Root;
let container: HTMLDivElement;
const col = (stage: string, items: object[], count = items.length) => ({ stage, count, items });
const record = (o: object) => ({ key: "idea:1", kind: "idea", id: "1", title: "Plum cake spice mix", channels: ["linkedin"], stage: "being_written", approved: false, movedAt: new Date(Date.now() - 600_000).toISOString(), movedBy: "auto", href: "/dashboard/x", ...o });

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.board = () => ({ columns: [col("idea", []), col("outline_ready", []), col("being_written", [record({})]), col("waiting_ok", [record({ key: "idea:2", id: "2", title: "Cardamom story", stage: "waiting_ok" })]), col("scheduled", []), col("posted", [], 3)] });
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

  it("the ⋯ menu is closed until it is pressed and holds only the rare moves", async () => {
    await mount();
    expect(container.ownerDocument.body.textContent).not.toContain("Back to Ideas");
    const more = container.querySelector('button[aria-label="More for Plum cake spice mix"]') as HTMLButtonElement;
    await act(async () => { more.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, ctrlKey: false })); more.click(); });
    const menu = document.body.textContent ?? "";
    expect(menu).toContain("Back to Ideas");
    expect(menu).toContain("Keep");
    expect(menu).toContain("Not now");
    expect(menu).toContain("Delete…");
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
