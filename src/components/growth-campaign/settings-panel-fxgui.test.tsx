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
    ] } },
  }),
}));

const { ChannelSettingsPanel } = await import("./channel-settings-panel");
const { draftPlan } = await import("@/lib/api/campaign-plan");
const plan = draftPlan({ goal: "orders", text: "x", budget: 100 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: {} });

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });
async function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<ChannelSettingsPanel plan={plan} money={(n) => `${n}`} onSetting={() => undefined} />); });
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
