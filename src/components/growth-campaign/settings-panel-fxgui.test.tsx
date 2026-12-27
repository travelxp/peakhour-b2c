// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("") }));
vi.mock("./setting-editors", async (orig) => ({ ...(await orig<typeof import("./setting-editors")>()), SettingEditor: () => <div data-testid="editor" /> }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({
  useChannelSettingsSpec: () => ({
    isPending: false, isError: false, refetch: () => undefined,
    spec: { meta: { key: "meta", label: "Instagram and Facebook", logos: ["instagram"], manager: "m", available: true, groups: ["Ad"], rows: [
      { key: "format", group: "Ad", label: "Format", type: "enum", default: null, startText: "One image", availability: "editable", flags: ["check"], editableLive: false, link: { label: "Ads", href: "/dashboard/growth/campaigns/creatives" } },
      { key: "boost_post", group: "Ad", label: "Post to boost", type: "post", default: null, startText: "None", availability: "editable", flags: [], editableLive: false },
      { key: "cta", group: "Ad", label: "Button", type: "enum", default: null, startText: "Meta's choice", availability: "editable", flags: [], editableLive: false },
    ] } },
  }),
}));

const { ChannelSettingsPanel } = await import("./channel-settings-panel");
const { draftPlan } = await import("@/lib/api/campaign-plan");
const plan = draftPlan({ goal: "orders", text: "x", budget: 100 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: {} });

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });
async function mount(p: typeof plan = plan, onSetting: (c: string, k: string, v: unknown) => void = () => undefined) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<ChannelSettingsPanel plan={p} money={(n) => `${n}`} onSetting={onSetting as never} />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe("the plan's channel settings panel", () => {
  it("★RG-G-05 an editable row that carries a link still has its Change button, beside the link", async () => {
    await mount();
    const row = document.querySelector("[data-setting-key=format]")!;
    expect(row.querySelector("a[href='/dashboard/growth/campaigns/creatives']")).not.toBeNull();
    expect([...row.querySelectorAll("button")].some((b) => /change/i.test(b.getAttribute("aria-label") ?? ""))).toBe(true);
  });
  it("★RG-G-07 the builders' 'Check' note is never shown to a merchant: no pill, no legend", async () => {
    await mount();
    expect(document.body.textContent).not.toMatch(/\bCheck\b/);
    expect(document.body.textContent).not.toMatch(/docs before building/);
  });
});

describe("★a blocked row that still holds a value can be given back to the plan (RV boost)", () => {
  const withMeta = (goal: "orders" | "boost_post", meta: Record<string, unknown>) => ({ ...plan, brief: { ...plan.brief, goal }, channelSettings: { meta } }) as typeof plan;
  const reset = (key: string) => document.querySelector(`[data-setting-key=${key}] button[aria-label$="reset for ${key === "boost_post" ? "post to boost" : "button"}"]`) as HTMLButtonElement | null;
  it("a post chosen under another goal: the row says it needs Boost a post and offers the reset", async () => {
    const calls: unknown[][] = [];
    await mount(withMeta("orders", { boost_post: { id: "555_777" } }), (...a) => calls.push(a));
    expect(document.querySelector("[data-setting-key=boost_post]")!.textContent).toContain("goal Boost a post");
    await act(async () => { reset("boost_post")!.click(); });
    expect(calls).toEqual([["meta", "boost_post", undefined]]);
  });
  it("an ad-writing row saved before a post was chosen: blocked with the reason, and resettable", async () => {
    const calls: unknown[][] = [];
    await mount(withMeta("boost_post", { boost_post: { id: "555_777" }, cta: "SHOP_NOW" }), (...a) => calls.push(a));
    expect(document.querySelector("[data-setting-key=cta]")!.textContent).toContain("shown as it is");
    await act(async () => { reset("cta")!.click(); });
    expect(calls).toEqual([["meta", "cta", undefined]]);
  });
  it("a blocked row with no value shows no reset; an unblocked one is unchanged", async () => {
    await mount(withMeta("orders", {}));
    expect(reset("boost_post")).toBeNull();
    expect(document.querySelector("[data-setting-key=cta]")!.textContent).not.toContain("shown as it is");
  });
});

describe("★changing the goal drops a chosen post (RV boost)", () => {
  it("the goal picker clears boost_post from the plan's Instagram and Facebook settings, and keeps its other settings", async () => {
    const { GoalCard } = await import("./plan-sections");
    const p = { ...plan, brief: { ...plan.brief, goal: "boost_post" as const }, channelSettings: { meta: { boost_post: { id: "555_777" }, age_min: 25 } } } as typeof plan;
    const update = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<GoalCard plan={p} update={update} guard={{ data: undefined, isPending: true, isError: false, refetch: () => undefined }} money={(n) => `${n}`} />); });
    await act(async () => { (document.querySelector('[aria-label="Change the goal"]') as HTMLElement).click(); });
    await act(async () => { (document.querySelector('[aria-label="Goal: More orders"]') as HTMLElement).click(); });
    expect(update).toHaveBeenCalledWith({ brief: expect.objectContaining({ goal: "orders" }), channelSettings: { meta: { age_min: 25 } } });
  });
});

describe("the measured card's held-back region", () => {
  it("★RG-G-01 names the business's holdout region from the pre-flight check and offers no place to type", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { MeasuredCard } = await import("./plan-sections");
    const html = renderToStaticMarkup(<MeasuredCard plan={{ ...plan, holdout: true }} update={() => undefined} holdoutCheck={{ id: "holdout", state: "ok", text: "Kerala is held back", detail: "Ads stay out of it." }} />);
    expect(html).toContain("Kerala is held back");
    expect(html).not.toContain("Thrissur");
    expect(html).not.toContain("Hold out region");
    expect(html).not.toContain("placeholder");
  });
});
