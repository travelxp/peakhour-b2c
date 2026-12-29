// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// Each agent step settles the page first, so a test of several steps takes seconds.
vi.setConfig({ testTimeout: 90_000 });

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, newActionKey: () => ({}), api: { get: async () => ({}), post: async () => ({}), put: async () => ({}), delete: async () => ({}) } }));
const reads = vi.hoisted(() => ({ audiences: { data: { sets: [] }, isError: false }, names: {} }));
vi.mock("@/hooks/use-audience-library", () => ({ useAudienceSets: () => reads.audiences }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/hooks/use-product-search", () => ({ useProductNames: () => ({ names: reads.names, loading: false, failed: false, retry: () => {} }), rememberChosen: () => {}, useProductSearch: () => ({}), useProductChoices: () => [], useProductStore: () => ({ ready: true, failed: false }) }));

const row = (over: Record<string, unknown>) => ({ group: "Ad set", default: null, startText: "From the plan", availability: "read_only", flags: [], editableLive: false, ...over });
const SPEC = {
  meta: {
    key: "meta", label: "Instagram and Facebook", logos: ["instagram"], manager: "Meta Ads Manager", available: true, groups: ["Ad set"],
    rows: [
      row({ key: "locations", label: "Locations", type: "locations", availability: "editable", default: null }),
      row({ key: "optimise_for", label: "Optimise for", type: "enum", availability: "read_only", reason: "Not sent to Meta yet." }),
    ],
  },
};
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: SPEC, isPending: false, isError: false, refetch: () => {} }) }));

const { createAgent } = await import("@ui-sdk/react/agent");
const { draftPlan, toggleApp } = await import("@/lib/api/campaign-plan");
const { withSettingValue } = await import("@/lib/channel-setting-values");
const { BudgetCard, WhereCard } = await import("./plan-sections");
const { ChannelSettingsPanel } = await import("./channel-settings-panel");
type CampaignPlan = import("@/lib/api/campaign-plan").CampaignPlan;

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[popover] { display: block !important }" }));
});

const money = (n: number) => `Rs ${n}`;
const start = draftPlan({ goal: "orders", text: "Sell hampers" }, { id: "p", now: new Date("2026-12-05T09:00:00Z"), currency: "INR", connections: { meta: "connected", google: "connected" }, endDate: "2026-12-20" });
const box: { plan: CampaignPlan } = { plan: start };

function Harness() {
  const [plan, setPlan] = React.useState(start);
  React.useEffect(() => { box.plan = plan; });
  const update = (patch: Partial<CampaignPlan>) => setPlan((p) => ({ ...p, ...patch }));
  return (
    <div>
      <BudgetCard plan={plan} update={update} money={money} />
      <WhereCard plan={plan} update={update} money={money} connections={{ meta: "connected", google: "connected" }} />
      <ChannelSettingsPanel plan={plan} money={money} onSetting={(ch, key, v) => update(withSettingValue(plan, ch, key, v))} />
    </div>
  );
}

let bridge: ReturnType<typeof createAgent> | undefined;
const sharedAgent = () => (bridge ??= createAgent());
/** The editors load per type: wait until no loading placeholder is left. */
async function lazyLoaded() {
  for (let i = 0; i < 50 && document.querySelector("[data-slot=editor-loading]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; });

async function mount() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><Harness /></QueryClientProvider>); });
  await lazyLoaded();
}

describe("an agent drives the plan page's editors", () => {
  it("sets a budget, turns an app off and adds a location, each through a named ui-sdk control", async () => {
    await mount();
    const agent = sharedAgent();
    const names = () => agent.snapshot().map((c) => String(c.label));

    // Every editor control is findable by a name that says its channel and setting.
    expect(names()).toContain("Total budget (INR)");
    expect(names()).toContain("Run on Instagram");

    await act(async () => { await agent.act({ steps: [{ ref: "Total budget (INR)", action: "setValue", args: [5000] }] }); });
    expect(box.plan.budget).toBe(5000);

    expect(box.plan.apps.instagram?.on).toBe(true);
    await act(async () => { await agent.act({ steps: [{ ref: "Run on Instagram", action: "setChecked", args: [false] }] }); });
    expect(box.plan.apps.instagram?.on).toBe(false);
    expect(toggleApp(start, "instagram", false).apps.instagram?.on).toBe(false);

    // The editable Meta locations row: press Change, name a place, add it.
    await act(async () => { await agent.act({ steps: [{ ref: "Meta change for locations", action: "press" }] }); });
    await lazyLoaded();
    await act(async () => { await agent.act({ steps: [{ ref: "Advanced: Meta advanced for locations", action: "press" }] }); });
    expect(names()).toContain("Meta locations");
    await act(async () => { await agent.act({ steps: [{ ref: "Meta locations", action: "setValue", args: ["Kochi"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta add for locations", action: "press" }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta save for locations", action: "press" }] }); });
    expect(box.plan.channelSettings.meta?.locations).toEqual({ include: [{ kind: "city", key: "Kochi", name: "Kochi" }], exclude: [] });
  });

  it("names every control uniquely, with its channel and setting", async () => {
    await mount();
    const agent = sharedAgent();
    await act(async () => { await agent.act({ steps: [{ ref: "Meta change for locations", action: "press" }] }); });
    await lazyLoaded();
    await act(async () => { await agent.act({ steps: [{ ref: "Advanced: Meta advanced for locations", action: "press" }] }); });
    const labels = agent.snapshot().map((c) => String(c.label ?? "")).filter(Boolean);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain("Meta locations");
    expect(labels).toContain("Meta add for locations");
    expect(labels).toContain("Meta leave out for locations");
  });

  it("shows the reason of a read-only row instead of a control", async () => {
    await mount();
    expect(host!.textContent).toContain("Not sent to Meta yet.");
    expect(agentNames()).not.toContain("Meta optimise for");
  });
});

function agentNames(): string[] {
  return sharedAgent().snapshot().map((c) => String(c.label));
}
