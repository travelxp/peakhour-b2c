// @vitest-environment jsdom
/**
 * GR: Get started with ads. The two ways in sit at the top; the plan sits beside the answers and changes with them; "Start plan…" opens a confirm box
 * (what it may spend, where, where to stop it) and only that box's "Start plan" sends. Nothing is sent by the first press.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { DraftOffer, FirstRunDraftResponse } from "@/lib/api/growth-v2";

const SALES: DraftOffer = { kind: "sales", source: "orders", optimizeFor: "count", label: "Orders", focusSuggestions: [], defaultTarget: { kind: "cost_per_outcome", value: 550, low: 100, high: 2000, currency: "INR" }, targetSource: "playbook" } as DraftOffer;
const DRAFT = {
  alreadyActive: false, currency: "INR", timeZone: { value: "Asia/Kolkata" }, offers: [SALES], locked: [], askAboutStores: false,
  playbook: { id: "p", version: 1, title: "D2C" },
  channels: [
    { platform: "meta", role: "lead", monthlyShare: 0.55, reason: "People who like food gifts", connected: true, startingFrom: { layer: "playbook", label: "D2C" } },
    { platform: "google_ads", role: "test", monthlyShare: 0.25, reason: "People already searching", connected: true, startingFrom: { layer: "playbook", label: "D2C" } },
    { platform: "linkedin", role: "test", monthlyShare: 0.2, reason: "HR and admin managers", connected: false, startingFrom: { layer: "playbook", label: "D2C" } },
  ],
  ceilingBands: { currency: "INR", bands: [{ key: "starter", amount: 30000 }, { key: "steady", amount: 70000 }, { key: "growth", amount: 120000 }] },
  excludedByGuardrails: [],
} as unknown as FirstRunDraftResponse;

const h = vi.hoisted(() => ({ mutate: vi.fn(), canSpend: { value: true as boolean | undefined }, refetch: vi.fn(), error: { value: false }, draft: { value: undefined as unknown } }));
vi.mock("@/lib/api/growth-v2", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/growth-v2")>()),
  useFirstRunDraft: () => ({ data: h.error.value ? undefined : h.draft.value, isError: h.error.value, isPlaceholderData: false, refetch: h.refetch }),
  useStartPlan: () => ({ isSuccess: false, isError: false, isPending: false, reset: vi.fn(), mutate: h.mutate }),
  usePatchRules: () => ({ isPending: false, isError: false, mutate: vi.fn() }),
}));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => h.canSpend.value }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1" }, org: { _id: "org-1" }, orgs: [{ _id: "org-1", role: "owner" }] }) }));
vi.mock("@/lib/api/growth-v2-signal", () => ({ useSignalReadiness: () => ({ data: { complete: true, platforms: [] } }) }));
vi.mock("./signal-step", () => ({ SignalStep: () => <p>SIGNAL</p> }));
vi.mock("./share-results-opt-in", () => ({ ShareResultsOptIn: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const { FirstRunScreen } = await import("./first-run-screen");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  h.mutate.mockReset();
  h.refetch.mockReset();
  h.canSpend.value = true;
  h.error.value = false;
  h.draft.value = DRAFT;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const mount = () => act(async () => root.render(<FirstRunScreen />));
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;

describe("Get started with ads", () => {
  it("offers both ways in: this plan, and one campaign yourself, which needs no plan", async () => {
    await mount();
    expect(host.textContent).toContain("Let Peakhour run your ads");
    const other = host.querySelector('[data-testid="two-ways"] a[href="/dashboard/growth/campaigns/new"]');
    expect(other?.textContent).toContain("Create one campaign yourself");
    expect(other?.textContent).toContain("only a connected ad account");
  });

  it("the plan beside the answers names each channel with its money, the most it can spend, and what that buys at the target", async () => {
    await mount();
    const plan = host.querySelector("#first-run-plan")!.textContent!;
    expect(plan).toContain("Instagram and Facebook · ₹38,500");
    expect(plan).toContain("Google · ₹17,500");
    expect(plan).toContain("LinkedIn · ₹14,000");
    expect(plan).toContain("Most it can spend in a month₹70,000");
    expect(plan).toContain("If every result costs your mostabout 127 orders");
    expect(plan).toContain("Not connected yet");
  });

  it("Start plan… sends nothing: it opens the confirm box, and only that box's Start plan sends", async () => {
    await mount();
    expect(host.textContent).not.toContain("Start this plan?");
    await act(async () => button("Start plan…")!.click());
    expect(h.mutate).not.toHaveBeenCalled();
    const box = host.querySelector('[role="group"]')!.textContent!;
    expect(box).toContain("Start this plan?");
    expect(box).toContain("Peakhour may spend up to ₹70,000 a month across Instagram, Facebook and Google");
    expect(box).toContain("Each of them bills you directly");
    expect(host.querySelector('[role="group"] a[href="/dashboard/growth/decisions"]')).toBeTruthy();
    expect(host.querySelector('[role="group"] a[href="/dashboard/settings/autonomy"]')).toBeTruthy();
    await act(async () => [...host.querySelectorAll('[role="group"] button')].find((b) => b.textContent === "Start plan")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(h.mutate).toHaveBeenCalledTimes(1);
  });

  it("Not yet closes the box and sends nothing", async () => {
    await mount();
    await act(async () => button("Start plan…")!.click());
    await act(async () => button("Not yet")!.click());
    expect(host.textContent).not.toContain("Start this plan?");
    expect(h.mutate).not.toHaveBeenCalled();
  });

  it("someone who may not spend cannot open it, and is told who can", async () => {
    h.canSpend.value = false;
    await mount();
    expect(button("Start plan…")!.disabled).toBe(true);
    expect(host.textContent).toContain("Only an owner or admin can start the plan.");
  });

  it("a ceiling under the usual says so, and the plan can still start", async () => {
    await mount();
    const input = host.querySelector("#first-run-ceiling") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "8000");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.textContent).toContain("₹8,000 is under the usual ₹30,000.");
    expect(host.textContent).toContain("It can still run, on fewer channels, and learns more slowly.");
    expect(button("Start plan…")!.disabled).toBe(false);
  });

  it("a plan that could not be drafted says so, keeps the answers and offers Try again", async () => {
    h.error.value = true;
    await mount();
    expect(host.textContent).toContain("We couldn't draft your plan.");
    expect(host.textContent).toContain("Your answers are kept.");
    await act(async () => button("Try again")!.click());
    expect(h.refetch).toHaveBeenCalledTimes(1);
  });

  it("the settle-first list holds the tracking step, and the time zone when it is missing", async () => {
    h.draft.value = { ...DRAFT, timeZone: { absent: "No time zone is set.", suggested: "Asia/Kolkata" } };
    await mount();
    const settle = host.querySelector("#first-run-settle-h")!.parentElement!.textContent!;
    expect(settle).toContain("Worth settling first");
    expect(settle).toContain("SIGNAL");
    expect(settle).toContain("Your time zone");
    expect(button("Save time zone")).toBeTruthy();
  });
});
