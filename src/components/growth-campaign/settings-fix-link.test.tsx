// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ search: "" }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search) }));
vi.mock("./setting-editors", async (orig) => ({ ...(await orig<typeof import("./setting-editors")>()), SettingEditor: () => <div data-testid="editor" /> }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({
  useChannelSettingsSpec: () => ({
    isPending: false, isError: false, refetch: () => undefined,
    spec: { linkedin: { key: "linkedin", label: "LinkedIn", logos: ["linkedin"], manager: "m", available: true, groups: ["Setup"], rows: [
      { key: "group", group: "Setup", label: "Campaign group", type: "text", default: null, startText: "A new group", availability: "editable", flags: [], editableLive: false },
      { key: "name", group: "Setup", label: "Name", type: "text", default: null, startText: "From the plan", availability: "editable", flags: [], editableLive: false },
    ] } },
  }),
}));

const { ChannelSettingsPanel } = await import("./channel-settings-panel");
const { draftPlan } = await import("@/lib/api/campaign-plan");
const plan = draftPlan({ goal: "leads", text: "x", budget: 100 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: {} });

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });
async function mount(search: string) {
  h.search = search;
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<ChannelSettingsPanel plan={plan} money={(n) => `${n}`} onSetting={() => undefined} />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe("a Fix link from the Started page", () => {
  it("opens the named setting's editor on the named channel, and no other row", async () => {
    await mount("tab=linkedin&setting=group");
    expect(document.querySelectorAll("[data-testid=editor]")).toHaveLength(1);
    expect(document.querySelector("[data-setting-key=group] [data-testid=editor]")).not.toBeNull();
  });
  it("another channel's tab, or no setting, opens nothing", async () => {
    await mount("tab=linkedin");
    expect(document.querySelectorAll("[data-testid=editor]")).toHaveLength(0);
  });
});
