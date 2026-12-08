// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const search = vi.fn();
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, newActionKey: () => ({}), api: { get: async () => ({}) } }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { searchTargeting: (...a: unknown[]) => search(...a) } }));

const { createAgent } = await import("@ui-sdk/react/agent");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { SettingEditor } = await import("./index");
const { searchFailure } = await import("./meta-targeting-search");
const { detailedString, parseDetailed, locationEntry } = await import("@/lib/meta-targeting-values");
type SettingRow = import("@/lib/channel-settings-spec").SettingRow;
type SettingValue = import("@/lib/channel-settings-spec").SettingValue;

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[popover] { display: block !important }" }));
});

const detailedRow: SettingRow = { key: "detailed_targeting", group: "Ad set", label: "Detailed targeting", type: "text_list", default: null, startText: "", availability: "editable", flags: [], editableLive: false, bounds: { maxItems: 100, maxLength: 140 } };

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; search.mockReset(); });

let bridge: ReturnType<typeof createAgent> | undefined;
async function mount(initial?: string[]) {
  const seen: SettingValue[] = [];
  const qc = new QueryClient();
  function Host() {
    const [v, setV] = React.useState<SettingValue | undefined>(initial);
    return <QueryClientProvider client={qc}><SettingEditor row={detailedRow} channel="meta" value={v} onChange={(n) => { seen.push(n); setV(n); }} /></QueryClientProvider>;
  }
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<Host />); });
  for (let i = 0; i < 50 && document.querySelector("[data-slot=editor-loading]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return { seen, agent: (bridge ??= createAgent()) };
}
/** Waits (in act) until the page shows `text`. */
async function until(text: string) {
  for (let i = 0; i < 60 && !document.body.textContent?.includes(text); i++) await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const type = (_agent: unknown, v: string) => act(async () => {
  const input = document.querySelector("input[role=combobox]") as HTMLInputElement;
  input.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, v);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("RG-M-08 detailed targeting picker", () => {
  it("searches after the debounce, keyed by kind and words; nothing is asked for under two characters", async () => {
    search.mockResolvedValue({ items: [], truncated: false });
    const { agent } = await mount();
    await type(agent, "y");
    await wait(450);
    expect(search).not.toHaveBeenCalled();
    await type(agent, "yoga");
    await wait(100);
    expect(search).not.toHaveBeenCalled();
    await wait(450);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("interest", "yoga");
    await until("No matches");
    expect(document.body.textContent).toContain("No matches");
  });

  it("picking a result adds a chip in the saved kind:id:name shape; the chip can be removed; a duplicate is not added", async () => {
    search.mockResolvedValue({ items: [{ kind: "interest", id: "6003107902433", name: "Yoga", path: ["Interests", "Fitness"], audienceSize: { lower: 1_000_000, upper: 2_000_000 } }], truncated: true });
    const { seen, agent } = await mount();
    await type(agent, "yoga");
    await until("Interests > Fitness");
    expect(document.body.textContent).toContain("Interests > Fitness");
    expect(document.body.textContent).toContain("1M to 2M people");
    expect(document.body.textContent).toContain("Showing the first results; type more to narrow");
    const pick = () => act(async () => { (document.querySelector("[role=option]") as HTMLElement).click(); });
    await pick();
    expect(seen.at(-1)).toEqual(["interests:6003107902433:Yoga"]);
    expect(document.body.textContent).toContain("Yoga");
    await type(agent, "yoga!");
    await until("Interests > Fitness");
    await pick();
    expect(seen).toHaveLength(1);
    await act(async () => { await agent.act({ steps: [{ ref: "Meta remove Yoga for detailed targeting", action: "press" }] }); });
    expect(seen.at(-1)).toEqual([]);
  });

  it("existing kind:id:name values show as chips by name; unparseable text shows as it is", async () => {
    const { agent } = await mount(["behaviors:6002714895372:Frequent travellers", "free text"]);
    expect(document.body.textContent).toContain("Frequent travellers");
    expect(document.body.textContent).not.toContain("6002714895372");
    expect(document.body.textContent).toContain("free text");
    await act(async () => { await agent.act({ steps: [{ ref: "Advanced: Meta advanced for detailed targeting", action: "press" }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta kind:id:name for detailed targeting", action: "setValue", args: ["interests:1:Tea"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta add for detailed targeting", action: "press" }] }); });
    expect(document.body.textContent).toContain("Tea");
  });

  it("shows an error with Retry, and 'not connected' without one", async () => {
    search.mockRejectedValue(Object.assign(new Error("x"), { code: "INTERNAL" }));
    const { agent } = await mount();
    await type(agent, "yoga");
    await until("could not search");
    expect(document.querySelector("[data-slot=targeting-error]")?.textContent ?? "").toContain("Meta could not search just now.");
    search.mockResolvedValue({ items: [], truncated: false });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta retry search for detailed targeting", action: "press" }] }); });
    await wait(50);
    expect(search).toHaveBeenCalledTimes(2);
    expect(searchFailure({ code: "META_NOT_CONNECTED" })).toMatchObject({ text: expect.stringContaining("not connected"), retry: false });
    expect(searchFailure({ code: "RATE_LIMITED" }).retry).toBe(true);
  });
});

describe("RG-M-08 review round 2", () => {
  it("a paste of more than 100 characters searches the first 100 and never sticks on Searching", async () => {
    search.mockResolvedValue({ items: [], truncated: false });
    const { agent } = await mount();
    expect((document.querySelector("input[role=combobox]") as HTMLInputElement).maxLength).toBe(100);
    await type(agent, "a".repeat(130));
    await until("No matches");
    expect(search).toHaveBeenCalledWith("interest", "a".repeat(100));
    expect(document.querySelector("[data-slot=targeting-loading]")).toBeNull();
  });

  it("no Searching under two letters, and No matches only after a real empty answer", async () => {
    let release: (v: unknown) => void = () => {};
    search.mockReturnValue(new Promise((r) => { release = r; }));
    const { agent } = await mount();
    await type(agent, "y");
    await wait(450);
    expect(document.querySelector("[data-slot=targeting-loading]")).toBeNull();
    await type(agent, "yoga");
    await wait(450);
    expect(document.body.textContent).toContain("Searching");
    expect(document.body.textContent).not.toContain("No matches");
    await act(async () => { release({ items: [], truncated: false }); });
    await until("No matches");
    await type(agent, "y");
    await wait(450);
    expect(document.body.textContent).not.toContain("No matches");
  });

  it("each failure code gets its own copy; reconnect only for a missing scope; a throttled Retry waits for Retry-After", async () => {
    expect(searchFailure({ code: "CAPABILITY_DISABLED" }).text).toContain("switched off");
    expect(searchFailure({ code: "CAPABILITY_DISABLED" }).text).not.toContain("Reconnect");
    expect(searchFailure({ code: "CAPABILITY_DISABLED" }).link?.href).toBe("/dashboard/integrations");
    expect(searchFailure({ code: "CAPABILITY_SCOPE_MISSING" }).text).toContain("Reconnect");
    expect(searchFailure({ code: "NEEDS_REAUTH" }).text).toContain("reconnected");
    expect(searchFailure({ code: "SEARCH_FAILED" })).toMatchObject({ text: "Meta couldn't search for that. Try different words.", retry: false });
    search.mockRejectedValue(Object.assign(new Error("x"), { code: "RATE_LIMITED", retryAfterSec: 1 }));
    const { agent } = await mount();
    await type(agent, "yoga");
    await until("a few seconds");
    const retry = () => document.querySelector("button[aria-label='Meta retry search for detailed targeting']") as HTMLButtonElement;
    expect(retry().hasAttribute("disabled") || retry().getAttribute("data-disabled") !== null).toBe(true);
    await wait(1300);
    expect(retry().hasAttribute("disabled") || retry().getAttribute("data-disabled") !== null).toBe(false);
  });

  it("an offline (paused) search says so and never says No matches", async () => {
    const { onlineManager } = await import("@tanstack/react-query");
    onlineManager.setOnline(false);
    try {
      search.mockResolvedValue({ items: [], truncated: false });
      const { agent } = await mount();
      await type(agent, "yoga");
      await until("offline");
      expect(document.body.textContent).toContain("offline");
      expect(document.body.textContent).not.toContain("No matches");
      expect(search).not.toHaveBeenCalled();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("two entries of one name get distinct chips and remove buttons; Add is off for a duplicate, and the draft stays", async () => {
    const { seen, agent } = await mount(["interests:1:Yoga", "interests:2:Yoga"]);
    const labels = [...document.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
    expect(labels).toContain("Meta remove Yoga (1) for detailed targeting");
    expect(labels).toContain("Meta remove Yoga (2) for detailed targeting");
    await act(async () => { await agent.act({ steps: [{ ref: "Advanced: Meta advanced for detailed targeting", action: "press" }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Meta kind:id:name for detailed targeting", action: "setValue", args: ["interests:1:Yoga again"] }] }); });
    const add = document.querySelector("button[aria-label='Meta add for detailed targeting']") as HTMLButtonElement;
    expect(add.hasAttribute("disabled") || add.getAttribute("data-disabled") !== null).toBe(true);
    expect(seen).toEqual([]);
  });
});

describe("RG-M-08 saved shape", () => {
  it("builds exactly the strings and entries the save routes take", () => {
    expect(detailedString("behavior", { id: "6002714895372", name: "Frequent  travellers" })).toBe("behaviors:6002714895372:Frequent travellers");
    expect(parseDetailed("interests:6003107902433:Yoga: hot")).toEqual({ word: "interests", id: "6003107902433", name: "Yoga: hot" });
    expect(detailedString("interest", { id: "1", name: "x".repeat(300) }, 140).length).toBeLessThanOrEqual(140);
    expect(locationEntry({ kind: "location", id: "2418779", name: "Pune", type: "city", countryCode: "IN" })).toEqual({ kind: "city", key: "2418779", name: "Pune" });
    expect(locationEntry({ kind: "location", id: "US:94025", name: "94025", type: "postcode", countryCode: "US" })).toEqual({ kind: "postcode", key: "US:94025", name: "94025", country: "US" });
    expect(locationEntry({ kind: "location", id: "IN", name: "India", type: "country", countryCode: "IN" })).toEqual({ kind: "country", key: "IN", name: "India" });
    expect(locationEntry({ kind: "location", id: "2418", name: "Kerala", type: "region" })).toEqual({ kind: "region", key: "2418", name: "Kerala" });
    expect(locationEntry({ kind: "location", id: "x", name: "x", type: "geo_market" })).toBeNull();
    expect(locationEntry({ kind: "location", id: "9", name: "Springfield", type: "city", path: ["United States", "Illinois"] })?.name).toBe("Springfield, Illinois, United States");
    expect(detailedString("interest", { id: "5", name: "   " })).toBe("interests:5");
    expect(parseDetailed("interests:5")).toEqual({ word: "interests", id: "5", name: "" });
  });
});
