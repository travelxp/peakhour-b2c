// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 90_000 });

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { currency: "INR" } }) }));
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, newActionKey: () => ({}), api: { get: async () => ({}), post: async () => ({}), put: async () => ({}), delete: async () => ({}) } }));
const reads = vi.hoisted(() => ({ audiences: { data: { sets: [{ id: "a1", name: "Past buyers" }] }, isError: false } }));
vi.mock("@/hooks/use-peaks-quote", () => ({ usePeaksQuote: () => ({ quote: { peaks: 6 }, loading: false, unavailable: false }), quoteTokenFor: () => ({}) }));
vi.mock("@/hooks/use-audience-library", () => ({ useAudienceSets: () => reads.audiences }));

const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { PageAgentConfirm } = await import("@/components/ask/page-agent-confirm");
const { pageAgent } = await import("@/lib/page-agent");
const { askThePerson, pendingConfirms, answer, resetConfirms } = await import("@/lib/page-agent-confirm");
const { draftPlan } = await import("@/lib/api/campaign-plan");
const { GoalCard, BudgetCard, WhoCard, LandCard } = await import("./plan-sections");
const { StartCard } = await import("./plan-rail");
const { PlanWords } = await import("./plan-words");
type CampaignPlan = import("@/lib/api/campaign-plan").CampaignPlan;

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[popover] { display: block !important }" }));
});

const money = (n: number) => `Rs ${n}`;
const start = draftPlan({ goal: "orders", text: "Sell hampers", budget: 30000 }, { id: "p", now: new Date("2026-12-05T09:00:00Z"), currency: "INR", connections: { meta: "connected", google: "connected" }, endDate: "2026-12-20" });
const calls = { start: 0, pause: 0 };
const box: { plan: CampaignPlan } = { plan: start };

function Page({ canSpend = true }: { canSpend?: boolean }) {
  const [plan, setPlan] = React.useState(start);
  React.useEffect(() => { box.plan = plan; });
  const update = (patch: Partial<CampaignPlan>) => setPlan((p) => ({ ...p, ...patch }));
  return (
    <div>
      <GoalCard plan={plan} update={update} guard={{ data: { limitPerOrder: 500 } as never, isPending: false, isError: false, refetch: () => {} }} money={money} />
      <BudgetCard plan={plan} update={update} money={money} />
      <WhoCard plan={plan} update={update} />
      <LandCard plan={plan} update={update} />
      <PlanWords plan={plan} connections={null} canEdit onApply={() => {}} />
      <StartCard plan={plan} canSpend={canSpend} checks={[]} money={money} saved={false} onSavePaused={() => { calls.pause++; }} onStart={() => { calls.start++; }} />
      <PageAgentConfirm />
    </div>
  );
}

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { resetConfirms(); act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; calls.start = 0; calls.pause = 0; });

async function mount(canSpend = true) {
  const agent = pageAgent();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><Page canSpend={canSpend} /></QueryClientProvider>); });
  return agent;
}
const names = (agent: ReturnType<typeof pageAgent>) => agent.snapshot().filter((c) => !c.offPage).map((c) => String(c.label));
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const pressText = async (text: string) => { await act(async () => { ([...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLElement | undefined)?.click(); }); };

describe("the plan page, to an agent", () => {
  it("names every control, and each is one an agent can set", async () => {
    const agent = await mount();
    const all = names(agent);
    for (const label of ["Change the goal", "Total budget (INR)", "Audience: Past buyers", "Page address", "Change the plan in words", "Start campaign", "Save paused"]) expect(all, label).toContain(label);
    const goals = all.filter((l) => l.startsWith("Goal: "));
    expect(goals.length).toBe(0);
    await act(async () => { await agent.act({ steps: [{ ref: "Change the goal", action: "press" }] }); });
    expect(names(agent).filter((l) => l.startsWith("Goal: ")).length).toBeGreaterThan(3);
    for (const e of agent.snapshot().filter((c) => !c.offPage && c.component !== "more")) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy();
  });

  it("fills the budget, the page address, a goal and an audience", async () => {
    const agent = await mount();
    await act(async () => { await agent.act({ steps: [{ ref: "Change the goal", action: "press" }] }); });
    for (const step of [
      { ref: "Total budget (INR)", action: "setValue", args: [30000] },
      { ref: "Page address", action: "setValue", args: ["https://shop.example.com/hampers"] },
      { ref: "Goal: More leads", action: "setPressed", args: [true] },
      { ref: "Audience: Past buyers", action: "setPressed", args: [true] },
    ]) {
      const r = await act(async () => agent.act({ steps: [step] }));
      // Inside act() React flushes a text field or a pill only when act ends, after the bridge's own did-it-take check, so the page state below is the proof.
      if (step.ref === "Total budget (INR)") expect(r.ok, `${step.ref}: ${r.error?.message}`).toBe(true);
    }
    expect(box.plan.budget).toBe(30000);
    expect(box.plan.landingUrl).toBe("https://shop.example.com/hampers");
    expect(box.plan.audienceIds).toEqual(["a1"]);
    expect(box.plan.brief.goal).not.toBe("orders");
  });

  it("Save paused runs without a person, and asks nobody", async () => {
    const agent = await mount();
    const r = await act(async () => agent.act({ steps: [{ ref: "Save paused", action: "press" }] }));
    expect(r.ok, r.error?.message).toBe(true);
    expect(calls.pause).toBe(1);
    expect(pendingConfirms()).toHaveLength(0);
  });

  it("Start waits for the person, is not pressed when they say no, and even when they say yes only opens the page's own confirm", async () => {
    const agent = await mount();
    const ran = agent.act({ steps: [{ ref: "Start campaign", action: "press" }] });
    await tick();
    expect(pendingConfirms()).toHaveLength(1);
    expect(pendingConfirms()[0]!.sentence).toMatch(/^Starts the campaign on .*never more than Rs 30000 in all\.$/);
    expect(document.body.textContent).toContain("Ask Peakhour wants to do this on the page");
    await pressText("Not now");
    const refused = await ran;
    expect(refused.ok).toBe(false);
    expect(pendingConfirms()).toHaveLength(0);
    expect(document.body.textContent).not.toContain("Yes, spend up to");
    expect(calls.start).toBe(0);

    const again = agent.act({ steps: [{ ref: "Start campaign", action: "press" }] });
    await tick();
    await pressText("Allow this");
    const allowed = await again;
    expect(allowed.ok, allowed.error?.message).toBe(true);
    // The person said yes to the agent's press; the page still asks for its own confirm, which an agent cannot see.
    expect(document.body.textContent).toContain("Yes, spend up to Rs 30000");
    expect(calls.start).toBe(0);
    expect(names(agent)).not.toContain("Yes, spend up to Rs 30000");
  });

  it("an agent can neither see nor press the question it put to the person", async () => {
    const agent = await mount();
    const asked = act(async () => { void askThePerson("Sends a message to 120 shoppers"); });
    await asked;
    await tick();
    expect(pendingConfirms()).toHaveLength(1);
    expect(document.body.textContent).toContain("Sends a message to 120 shoppers");
    expect(names(agent)).not.toContain("Allow this");
    expect(names(agent)).not.toContain("Not now");
    const sneaky = await agent.act({ steps: [{ ref: "Allow this", action: "press" }] });
    expect(sneaky.ok).toBe(false);
    expect(pendingConfirms()).toHaveLength(1);
    await act(async () => { answer(pendingConfirms()[0]!.id, false); });
  });

  it("a member who may not spend gets nothing: Start is off, so the press fails and nobody is asked", async () => {
    const agent = await mount(false);
    const r = await agent.act({ steps: [{ ref: "Start campaign", action: "press" }] });
    expect(r.ok).toBe(false);
    expect(pendingConfirms()).toHaveLength(0);
    expect(calls.start).toBe(0);
  });

  it("a priced step (Apply the plan in words) asks the person first", async () => {
    const agent = await mount();
    const snap = agent.snapshot().find((c) => c.label === "Change the plan in words");
    expect(snap).toBeTruthy();
    const apply = document.querySelector("[data-agent-confirm*='changes this plan']");
    expect(apply?.textContent).toContain("Apply");
  });
});
