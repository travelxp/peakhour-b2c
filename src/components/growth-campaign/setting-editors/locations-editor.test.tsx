// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// Each agent step settles the page first, so a test of several steps takes seconds.
vi.setConfig({ testTimeout: 30_000 });

vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, newActionKey: () => ({}), api: { get: async () => ({}) } }));
vi.mock("@/hooks/use-audience-library", () => ({ useAudienceSets: () => ({ data: { sets: [{ id: "s1", name: "Past buyers" }] }, isError: false }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/hooks/use-product-search", () => ({ useProductNames: () => ({ names: { p1: "Hamper" }, loading: false, failed: false, retry: () => {} }), rememberChosen: () => {}, useProductSearch: () => ({}), useProductChoices: () => [], useProductStore: () => ({ ready: true, failed: false }) }));

const { createAgent } = await import("@ui-sdk/react/agent");
const { SettingEditor } = await import("./index");
type SettingRow = import("@/lib/channel-settings-spec").SettingRow;
type SettingValue = import("@/lib/channel-settings-spec").SettingValue;

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[popover] { display: block !important }" }));
});

const row = (over: Partial<SettingRow> & Pick<SettingRow, "key" | "type" | "label">): SettingRow => ({ group: "G", default: null, startText: "", availability: "editable", flags: [], editableLive: false, ...over });

/** The editors load per type: wait until no loading placeholder is left. */
async function lazyLoaded() {
  for (let i = 0; i < 50 && document.querySelector("[data-slot=editor-loading]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; });

/** Mounts one editor with a value it keeps, so a second change builds on the first the way the plan does. */
async function mount(r: SettingRow, initial?: SettingValue, channel: "meta" | "google" | "linkedin" = "meta") {
  const seen: SettingValue[] = [];
  const qc = new QueryClient();
  function Host() {
    const [v, setV] = React.useState<SettingValue | undefined>(initial);
    return <QueryClientProvider client={qc}><SettingEditor row={r} channel={channel} value={v} currency="INR" onChange={(n) => { seen.push(n); setV(n); }} /></QueryClientProvider>;
  }
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<Host />); });
  await lazyLoaded();
  return { seen, agent: sharedAgent() };
}
/** One bridge for the whole file: each createAgent() watches the page, and a new one per test makes later tests slower. */
let bridge: ReturnType<typeof createAgent> | undefined;
const sharedAgent = () => (bridge ??= createAgent());
// The locations editor is tested in its own file: run after the other editors in one jsdom, its agent steps slow to a crawl.
describe("the locations editor", () => {
  it("a typed place can be reached or left out, a city takes a preset radius, and nothing is saved until Save", async () => {
    const { seen, agent } = await mount(row({ key: "locations", type: "locations", label: "Locations" }));
    await act(async () => { await agent.act({ steps: [{ ref: "Advanced: Meta advanced for locations", action: "press" }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta locations", action: "setValue", args: ["Kochi"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta add for locations", action: "press" }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta radius Kochi for locations", action: "setValue", args: ["25"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta locations", action: "setValue", args: ["Thrissur"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta leave out for locations", action: "press" }] }); });
    expect(seen).toEqual([]);
    await act(async () => { await agent.act({ steps: [{ ref: "Meta save for locations", action: "press" }] }); });
    expect(seen.at(-1)).toEqual({ include: [{ kind: "city", key: "Kochi", name: "Kochi", radiusKm: 25 }], exclude: [{ kind: "city", key: "Thrissur", name: "Thrissur" }] });
  });

  it("Cancel drops the unsaved places", async () => {
    const { seen, agent } = await mount(row({ key: "locations", type: "locations", label: "Locations" }));
    await act(async () => { await agent.act({ steps: [{ ref: "Advanced: Meta advanced for locations", action: "press" }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta locations", action: "setValue", args: ["Kochi"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta add for locations", action: "press" }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta cancel for locations", action: "press" }] }); });
    expect(document.body.textContent).not.toContain("Kochi");
    expect(seen).toEqual([]);
  });
});
