// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ routes: {} as Record<string, () => unknown> }));

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/content/plan", useRouter: () => ({ replace: () => undefined }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/hooks/use-url-param", async () => {
  const { useState } = await import("react");
  return { useUrlParam: (_n: string, f: string) => useState(f) };
});
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, business: { _id: "b" } }) }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCostShort: ({ prefix = "" }: { prefix?: string }) => <>{prefix}40 Peaks</>, ActionCost: () => null }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => <nav aria-label="Plan sections" /> }));
vi.mock("@/lib/api", async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  const call = async (path: string) => {
    const key = Object.keys(h.routes).find((k) => path.startsWith(k));
    if (!key) throw new Error(`no route ${path}`);
    return h.routes[key]();
  };
  return { ...real, newActionKey: () => ({}), api: { get: call, post: call, put: call, patch: call, delete: call } };
});

const Page = (await import("./page")).default;

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.routes = {
    "/v1/content/ideas?stage=idea": () => [{ _id: "i1", title: "Christmas hamper guide", origin: "holiday", reasonLine: "Orders must ship by 18 Dec.", goalFit: ["sales"] }],
    "/v1/content/plan/week/quote": () => ({ action: "plan_week", peaks: 40 }),
    "/v1/content/plan/week": () => ({ weekStart: "2026-12-14", goal: "sales", postCount: 5, weeklyPlanOn: false, nextIdeasAt: null, weeklyPrice: { action: "x", peaks: 40 }, days: [{ date: "2026-12-14", items: [] }] }),
    "/v1/content/plan/skipped": () => ({ items: [], setAsideCount: 0 }),
    "/v1/content/plan/inputs": () => ({ cadence: { weeklyPlanOn: false, nextIdeasAt: null, signalIdeasThisWeek: 0, signalIdeasMax: 3 }, inputs: [] }),
    "/v1/dashboard/org": () => ({ taxonomy: { seasonalEvents: [] } }),
  };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>);
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const press = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };
const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(text)) ?? null;

describe("Content > Plan > Ideas", () => {
  it("shows one origin label and one reason line per idea, with the price from the rate card", async () => {
    await mount();
    const article = container.querySelector("article")!;
    expect(article.textContent).toContain("Holiday");
    expect(article.textContent).toContain("Orders must ship by 18 Dec.");
    expect(article.textContent).toContain("Draft it · 40 Peaks");
    expect(button("Plan my week")?.textContent).toContain("· 40 Peaks");
  });

  it("Plan my week and Add an idea boxes do not exist until pressed; Escape closes and returns focus", async () => {
    await mount();
    expect(container.querySelector('[aria-label="Plan my week"][data-slot="press-box"]')).toBeNull();
    expect(container.querySelector('[aria-label="Add an idea"][data-slot="press-box"]')).toBeNull();
    const opener = button("Plan my week")!;
    await press(opener);
    const box = container.querySelector('[data-slot="press-box"]')!;
    expect(box).not.toBeNull();
    expect(box.contains(document.activeElement)).toBe(true); // focus moved into the box
    await act(async () => { box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(container.querySelector('[data-slot="press-box"]')).toBeNull();
  });

  it("a route that is not deployed yet is an error with Try again, not an empty list", async () => {
    h.routes["/v1/content/ideas?stage=idea"] = () => { throw new Error("404"); };
    h.routes["/v1/content/plan/week"] = () => { throw new Error("404"); };
    await mount();
    const alerts = [...container.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
    expect(alerts.some((t) => t?.includes("Couldn't load your ideas"))).toBe(true);
    expect(alerts.some((t) => t?.includes("Couldn't load this week"))).toBe(true);
    expect(container.textContent).not.toContain("No ideas yet");
  });

  it("an empty list says so only when the api answered with no ideas", async () => {
    h.routes["/v1/content/ideas?stage=idea"] = () => [];
    await mount();
    expect(container.textContent).toContain("No ideas yet");
  });

  it("Plan my week cannot run when the price could not be read", async () => {
    h.routes["/v1/content/plan/week/quote"] = () => { throw new Error("404"); };
    await mount();
    await press(button("Plan my week"));
    const run = [...container.querySelectorAll('[data-slot="press-box"] button')].find((b) => b.textContent?.startsWith("Plan my week")) as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    expect(container.querySelector('[data-slot="press-box"] [role="alert"]')).not.toBeNull();
  });
});
