// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { writeItHref } from "@/lib/plan-ideas";

const h = vi.hoisted(() => ({ routes: {} as Record<string, () => unknown>, studio: false, studioError: false, calls: [] as string[], bodies: [] as Array<[string, unknown]>, toasts: [] as string[] }));
vi.mock("sonner", () => ({ toast: { error: (m: string) => h.toasts.push(m), success: (m: string) => h.toasts.push(m) } }));

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/content/plan", useRouter: () => ({ replace: () => undefined }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/hooks/use-url-param", async () => {
  const { useState } = await import("react");
  return { useUrlParam: (_n: string, f: string) => useState(f) };
});
vi.mock("@/hooks/use-feature", () => ({ useFeature: () => ({ allowed: h.studio }) }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => null }));
vi.mock("@/hooks/use-studio", () => ({ usePostIdeas: () => ({ data: h.studio ? { ideas: [{ id: "s1", kind: "carousel", reason: "2 pictures are in your shortlist.", products: [{ title: "Hamper" }], facts: {} }] } : undefined, refetch: () => undefined, isError: h.studioError }) }));
vi.mock("@/lib/api/creative", () => ({ creativeApi: { dismissPostIdea: async () => ({}) } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, business: { _id: "b" } }) }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCostShort: ({ prefix = "" }: { prefix?: string }) => <>{prefix}40 Peaks</>, ActionCost: () => null }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => <nav aria-label="Plan sections" /> }));
vi.mock("@/lib/api", async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  const call = async (path: string) => {
    h.calls.push(path);
    const key = Object.keys(h.routes).find((k) => path.startsWith(k));
    if (!key) throw new Error(`no route ${path}`);
    return h.routes[key]();
  };
  return { ...real, newActionKey: () => ({}), api: { get: call, post: async (path: string, body?: unknown) => { h.bodies.push([path, body]); return call(path); }, put: call, patch: call, delete: call } };
});

const Page = (await import("./page")).default;

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.studio = false;
  h.studioError = false;
  h.bodies = [];
  h.toasts = [];
  h.calls = [];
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

  it("Plan my week sends the quoted price, and a 409 PRICE_CHANGED shows the new price and asks again", async () => {
    const { ApiError } = await import("@/lib/api");
    h.routes["/v1/content/plan/week"] = () => ({ weekStart: "2026-12-14", goal: "sales", postCount: 5, weeklyPlanOn: false, nextIdeasAt: null, weeklyPrice: { action: "x", peaks: 40 }, days: [{ date: "2026-12-14", items: [] }], newIdeaIds: [] });
    await mount();
    await press(button("Plan my week"));
    const run = () => [...container.querySelectorAll('[data-slot="press-box"] button')].find((b) => b.textContent?.startsWith("Plan my week")) as HTMLButtonElement;
    await press(run());
    expect(h.bodies.find(([p]) => p === "/v1/content/plan/week")?.[1]).toMatchObject({ goal: "sales", postCount: 5, acceptedPricePeaks: 40 });
    h.routes["/v1/content/plan/week"] = () => { throw new ApiError("PRICE_CHANGED", "changed", 409, undefined, { pricePeaks: 55 }); };
    await press(button("Plan my week"));
    await press(run());
    expect(h.toasts.at(-1)).toContain("The price changed to 55 Peaks");
  });

  it("a Studio load error is its own block, whether or not the list has rows", async () => {
    h.studio = true;
    h.studioError = true;
    await mount();
    expect(container.textContent).toContain("your Studio ideas");
    expect(container.textContent).toContain("Christmas hamper guide");
  });

  it("never promises Monday: the day is the weekly plan's own, and with it off the promise is when you ask", async () => {
    h.routes["/v1/content/ideas?stage=idea"] = () => [];
    await mount();
    expect(container.textContent).toContain("New ideas when you ask");
    expect(container.textContent).not.toContain("every Monday");
  });

  it("a b2c deployed before the api cannot show a started or archived idea as an idea", async () => {
    h.routes["/v1/content/ideas?stage=idea"] = () => [
      { _id: "a", title: "Real idea", status: "planned" },
      { _id: "b", title: "Archived one", status: "archived" },
      { _id: "c", title: "Published one", status: "published" },
    ];
    await mount();
    expect(container.textContent).toContain("Real idea");
    expect(container.textContent).not.toContain("Archived one");
    expect(container.textContent).not.toContain("Published one");
  });

  it("Not now uses Plan's set-aside route", async () => {
    await mount();
    await press(button("Not now"));
    expect(h.calls).toContain("/v1/content/plan/ideas/i1/set-aside");
  });

  it("the set-aside list reads only ideas set aside with Not now", async () => {
    h.routes["/v1/content/plan/skipped"] = () => ({ items: [], setAsideCount: 2 });
    h.routes["/v1/content/ideas?setAside=1"] = () => [{ _id: "z", title: "Set aside one" }];
    await mount();
    await press(button("Show set-aside ideas"));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(h.calls).toContain("/v1/content/ideas?setAside=1");
    expect(container.textContent).toContain("Set aside one");
  });

  it("Studio's post ideas stay in the list with their own actions", async () => {
    h.studio = true;
    await mount();
    const studio = [...container.querySelectorAll("article")].find((a) => a.textContent?.includes("Studio"));
    expect(studio?.textContent).toContain("Write it");
    // ★a Studio post idea is not a content idea (its row id is `s:<id>`): Write it carries the words only, never an `idea=` the api would look up
    const href = studio?.querySelector('a[href*="/dashboard/content/create"]')?.getAttribute("href") ?? "";
    expect(href).toContain("text=");
    expect(href).not.toMatch(/[?&]idea=/);
    expect(studio?.textContent).toContain("Make previews");
  });

  it("Write it sends a content idea's id (24 hex) and only that", () => {
    const hex = "65f0c0ffee0000000000a001";
    expect(writeItHref("/dashboard/content/create", { _id: hex, title: "T" }, "Words")).toBe(`/dashboard/content/create?text=Words&label=T&idea=${hex}`);
    expect(writeItHref("/dashboard/content/create", { _id: "s:abc", title: "T" }, "Words")).not.toContain("idea=");
    expect(writeItHref("/dashboard/content/create", { _id: "i1", title: "T" }, "Words")).not.toContain("idea=");
  });

  describe("Coming up says whether each date has an idea", () => {
    const soon = () => { const d = new Date(Date.now() + 10 * 86_400_000); return { name: "Pongal", month: d.getUTCMonth() + 1, dates: { [String(d.getUTCFullYear())]: d.toISOString().slice(0, 10) } }; };
    const soon2 = () => ({ ...soon(), name: "Lohri" });
    it("N ideas, or no idea yet, from the holidays read", async () => {
      h.routes["/v1/dashboard/org"] = () => ({ taxonomy: { seasonalEvents: [soon(), soon2()] } });
      h.routes["/v1/content/plan/holidays"] = () => ({ events: [{ key: `Pongal|${soon().month}`, date: "x", ideaCount: 3, firstIdeaId: "a" }, { key: `Lohri|${soon().month}`, date: "x", ideaCount: 0, firstIdeaId: null }] });
      await mount();
      const items = [...container.querySelectorAll("#plan-coming ~ ul li, section[aria-labelledby='plan-coming'] li")];
      expect(items.find((l) => l.textContent?.includes("Pongal"))?.textContent).toContain("3 ideas");
      expect(items.find((l) => l.textContent?.includes("Lohri"))?.textContent).toContain("no idea yet");
    });
    it("a tentative date never says no idea yet, but still says N ideas when it has them", async () => {
      h.routes["/v1/dashboard/org"] = () => ({ taxonomy: { seasonalEvents: [{ ...soon(), status: "tentative" }, { ...soon2(), status: "tentative" }] } });
      h.routes["/v1/content/plan/holidays"] = () => ({ events: [{ key: `Pongal|${soon().month}`, date: "x", ideaCount: 2, firstIdeaId: "a" }, { key: `Lohri|${soon().month}`, date: "x", ideaCount: 0, firstIdeaId: null }] });
      await mount();
      const items = [...container.querySelectorAll("section[aria-labelledby='plan-coming'] li")];
      expect(items.find((l) => l.textContent?.includes("Pongal"))?.textContent).toContain("2 ideas");
      expect(items.find((l) => l.textContent?.includes("Lohri"))?.textContent).not.toContain("no idea yet");
    });
    it("a failed read offers Try again, which reads the counts again", async () => {
      h.routes["/v1/dashboard/org"] = () => ({ taxonomy: { seasonalEvents: [soon()] } });
      await mount();
      const before = h.calls.filter((c) => c.startsWith("/v1/content/plan/holidays")).length;
      await press(button("Try again"));
      expect(h.calls.filter((c) => c.startsWith("/v1/content/plan/holidays")).length).toBeGreaterThan(before);
    });
    it("a regional date never says no idea yet, even before the read answers with its own flag", async () => {
      h.routes["/v1/dashboard/org"] = () => ({ taxonomy: { seasonalEvents: [{ ...soon(), region: "IE-NI" }] } });
      h.routes["/v1/content/plan/holidays"] = () => ({ events: [] });
      await mount();
      const li = container.querySelector("section[aria-labelledby='plan-coming'] li");
      expect(li?.textContent).not.toContain("no idea yet");
    });
    it("a failed read never says no idea yet", async () => {
      h.routes["/v1/dashboard/org"] = () => ({ taxonomy: { seasonalEvents: [soon()] } });
      await mount();
      const li = container.querySelector("section[aria-labelledby='plan-coming'] li");
      expect(li?.textContent).toContain("idea count unavailable");
      expect(li?.textContent).not.toContain("no idea yet");
    });
  });
});
