// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 90_000 });

const h = vi.hoisted(() => ({
  push: vi.fn(),
  drafts: [] as unknown[],
  suggestions: { data: undefined as unknown, isError: false },
  fromData: vi.fn(),
  created: [] as unknown[],
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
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

const { NewCampaignScreen } = await import("./new-campaign-screen");
const { PageAgentConfirm } = await import("@/components/ask/page-agent-confirm");
const { pageAgent } = await import("@/lib/page-agent");
const { pendingConfirms, resetConfirms } = await import("@/lib/page-agent-confirm");

const SUGGESTIONS = [
  { key: "occasion:christmas", kind: "occasion", title: "Christmas is in 18 days", fact: "Christmas Day is 25 December, 18 days away.", source: { label: "Peakhour occasion calendar" }, goal: "orders", text: "Christmas hampers" },
  { key: "best_seller:p1", kind: "best_seller", title: "Push your best seller", fact: "Hamper sold 42 units in the last 90 days.", source: { label: "Your orders, last 90 days" }, goal: "orders", text: "Sell Hamper" },
];

let root: Root | undefined;
let host: HTMLElement | undefined;
async function mount() {
  const agent = pageAgent();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><NewCampaignScreen /><PageAgentConfirm /></QueryClientProvider>); });
  return agent;
}
const names = (agent: ReturnType<typeof pageAgent>) => agent.snapshot().filter((c) => !c.offPage).map((c) => String(c.label));
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[popover] { display: block !important }" }));
});

beforeEach(() => {
  h.push.mockReset(); h.fromData.mockReset(); h.created.length = 0;
  h.drafts = [
    { id: "w1", name: "Christmas hampers", draftedBy: { week: "2026-W50", suggestion: "occasion:christmas" }, apps: {} },
    { id: "m1", name: "My own plan", apps: {} },
  ];
  h.suggestions = { data: { suggestions: SUGGESTIONS, gaps: [] }, isError: false };
  vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
afterEach(() => { resetConfirms(); act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; vi.unstubAllGlobals(); });

describe("New campaign, to an agent", () => {
  it("names every control, including each suggestion card and each draft", async () => {
    const agent = await mount();
    const all = names(agent);
    for (const label of ["Christmas is in 18 days", "Push your best seller", "Describe the campaign"]) expect(all, label).toContain(label);
    expect(all.some((l) => l.startsWith("Draft the plan"))).toBe(true);
    const card = [...host!.querySelectorAll("button")].find((b) => b.textContent?.includes("Christmas is in 18 days"))!;
    expect(document.getElementById(card.getAttribute("aria-describedby")!)!.textContent).toContain("Peakhour occasion calendar");
    const link = host!.querySelector('a[href="/dashboard/growth/campaigns/new/plan?draft=w1"]')!;
    expect(link.getAttribute("role")).not.toBe("button");
    expect(link.hasAttribute("aria-label")).toBe(false);
    for (const e of agent.snapshot().filter((c) => !c.offPage && c.component !== "more")) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy();
  });

  it("picks a suggestion with no person asked, and the box is filled", async () => {
    const agent = await mount();
    const r = await act(async () => agent.act({ steps: [{ ref: "Christmas is in 18 days", action: "press" }] }));
    expect(r.ok, r.error?.message).toBe(true);
    expect(pendingConfirms()).toHaveLength(0);
    expect((host!.querySelector("textarea") as HTMLTextAreaElement).value).toBe("Christmas hampers");
  });

  it("opens a weekly draft with no person asked", async () => {
    const agent = await mount();
    const link = host!.querySelector('a[href="/dashboard/growth/campaigns/new/plan?draft=w1"]') as HTMLElement;
    expect(link.hasAttribute("data-agent-free")).toBe(true);
    const ref = names(agent).find((l) => l.includes("Drafted by Peakhour") && l.includes("Christmas hampers"))!;
    expect(ref).toBeTruthy();
    const r = await act(async () => agent.act({ steps: [{ ref, action: "press" }] }));
    expect(r.ok, r.error?.message).toBe(true);
    expect(pendingConfirms()).toHaveLength(0);
  });

  it("Draft the plan asks the person first, and makes no plan when they say no", async () => {
    const agent = await mount();
    const ran = agent.act({ steps: [{ ref: "Draft the plan", action: "press" }] });
    await tick();
    expect(pendingConfirms()).toHaveLength(1);
    expect(pendingConfirms()[0]!.sentence).toMatch(/saves it\. Nothing is spent until you start it\.$/);
    await act(async () => { ([...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Not now") as HTMLElement).click(); });
    expect((await ran).ok).toBe(false);
    expect(h.created).toHaveLength(0);
    expect(h.fromData).not.toHaveBeenCalled();
  });
});
