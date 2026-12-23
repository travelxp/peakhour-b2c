// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("") }));
const specs: { current: Record<string, unknown> } = { current: {} };
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ isPending: false, isError: false, refetch: () => undefined, spec: specs.current }) }));

const { ChannelSettingsPanel } = await import("./channel-settings-panel");
const { SpecChecked, checkedDay } = await import("./spec-checked");
const { draftPlan } = await import("@/lib/api/campaign-plan");
const plan = draftPlan({ goal: "orders", text: "x", budget: 100 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: {} });
const meta = (extra: Record<string, unknown>) => ({ key: "meta", label: "Instagram and Facebook", logos: ["instagram"], manager: "m", available: true, groups: ["Ad"], rows: [{ key: "cta", group: "Ad", label: "Button", type: "enum", default: null, startText: "Meta's choice", availability: "editable", flags: [], editableLive: false }], ...extra });

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });
async function render(node: React.ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(node); });
}

describe("where a channel's settings were checked", () => {
  it("names the api version and the day, and links the channel's docs", async () => {
    specs.current = { meta: meta({ apiVersion: "Marketing API v27.0", checkedAt: "2026-12-23", docsUrl: "https://developers.facebook.com/docs/marketing-api/" }) };
    await render(<ChannelSettingsPanel plan={plan} money={(n) => `${n}`} onSetting={() => undefined} />);
    const line = document.querySelector("[data-slot=spec-checked]")!;
    expect(line.textContent).toContain("Checked against Marketing API v27.0 on 23 Dec 2026");
    expect(line.querySelector("a")!.getAttribute("href")).toBe("https://developers.facebook.com/docs/marketing-api/");
  });
  it("says so when the channel was read from secondary sources", async () => {
    specs.current = { x: { ...meta({ apiVersion: "Ads API v12", checkedAt: "2026-12-04", readFrom: "secondary" }), key: "x" } };
    await render(<ChannelSettingsPanel plan={plan} money={(n) => `${n}`} onSetting={() => undefined} />);
    expect(document.querySelector("[data-slot=spec-checked]")!.textContent).toContain("read from secondary sources");
  });
  it("says nothing when the api sent no version (no invented check)", async () => {
    specs.current = { meta: meta({}) };
    await render(<ChannelSettingsPanel plan={plan} money={(n) => `${n}`} onSetting={() => undefined} />);
    expect(document.querySelector("[data-slot=spec-checked]")).toBeNull();
  });
  it("a day is a date: no time zone moves it", () => {
    expect(checkedDay("2026-12-23")).toBe("23 Dec 2026");
    expect(checkedDay("not a day")).toBe("not a day");
    void SpecChecked;
  });
});

describe("the channel tab bar is sticky (owner 2026-12-04)", () => {
  it("pins under the page header while a long channel scrolls", async () => {
    specs.current = { meta: meta({}) };
    await render(<ChannelSettingsPanel plan={plan} money={(n) => `${n}`} onSetting={() => undefined} />);
    const bar = document.querySelector("[data-sticky=channel-tabs]")!;
    expect(bar.className).toMatch(/\bsticky\b/);
    expect(bar.className).toMatch(/\btop-12\b/);
    expect(bar.className).toMatch(/\bbg-card\b/);
  });
});
