// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// Each agent step settles the page first, so a test of several steps takes seconds.
vi.setConfig({ testTimeout: 30_000 });

vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, newActionKey: () => ({}), api: { get: async () => ({}) } }));
// Stable results, like a query cache: a mock that returns a new array on every render would loop the products picker.
const reads = vi.hoisted(() => ({ audiences: { data: { sets: [{ id: "s1", name: "Past buyers" }] }, isError: false }, names: { p1: "Hamper" } }));
vi.mock("@/hooks/use-audience-library", () => ({ useAudienceSets: () => reads.audiences }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/hooks/use-product-search", () => ({ useProductNames: () => ({ names: reads.names, loading: false, failed: false, retry: () => {} }), rememberChosen: () => {}, useProductSearch: () => ({}), useProductChoices: () => [], useProductStore: () => ({ ready: true, failed: false }) }));

const { createAgent } = await import("@ui-sdk/react/agent");
const { SettingEditor, EDITOR_FOR_TYPE } = await import("./index");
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
  function Host() {
    const [v, setV] = React.useState<SettingValue | undefined>(initial);
    return <SettingEditor row={r} channel={channel} value={v} currency="INR" onChange={(n) => { seen.push(n); setV(n); }} />;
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
const names = (agent: ReturnType<typeof createAgent>) => agent.snapshot().filter((c) => !(c as { offPage?: boolean }).offPage).map((c) => String(c.label ?? ""));

describe("the editor map", () => {
  it("has an editor for every setting type the api defines", () => {
    const types = ["url", "enum", "multi_enum", "money", "number", "date", "daterange", "text", "text_list", "locations", "audiences", "keywords", "products", "post", "form", "schedule", "toggle"];
    expect(Object.keys(EDITOR_FOR_TYPE).sort()).toEqual([...types].sort());
  });
});

describe("a row that cannot be changed", () => {
  it("shows its reason and offers no control, for read-only and not-offered alike", async () => {
    for (const [availability, reason] of [["read_only", "Not sent to Meta yet."], ["not_offered", "Google retired this."]] as const) {
      const { agent } = await mount(row({ key: "k", type: "enum", label: "Placements", availability, reason, options: [{ value: "a", label: "A" }] }));
      expect(host!.textContent).toContain(reason);
      expect(names(agent).filter((n) => n.startsWith("Meta"))).toEqual([]);
      act(() => root?.unmount()); host?.remove();
    }
  });
});

describe("the editors an agent can drive", () => {
  it("enum: chooses an option", async () => {
    const { seen, agent } = await mount(row({ key: "bid", type: "enum", label: "Bidding", options: [{ value: "AUTO", label: "Automatic" }, { value: "MAX", label: "Maximum bid" }], default: "AUTO" }));
    expect(names(agent)).toContain("Meta bidding");
    await act(async () => { await agent.act({ steps: [{ ref: "Meta bidding", action: "setValue", args: ["MAX"] }] }); });
    expect(seen.at(-1)).toBe("MAX");
  });
  it("toggle: turns it on", async () => {
    const { seen, agent } = await mount(row({ key: "political", type: "toggle", label: "Political ad", default: false }), undefined, "linkedin");
    await act(async () => { await agent.act({ steps: [{ ref: "LinkedIn political ad", action: "setChecked", args: [true] }] }); });
    expect(seen.at(-1)).toBe(true);
  });
  it("money: sets an amount inside the row's bounds", async () => {
    const { seen, agent } = await mount(row({ key: "budget", type: "money", label: "Budget", bounds: { min: 0, max: 100000 } }), undefined, "google");
    await act(async () => { await agent.act({ steps: [{ ref: "Google budget", action: "setValue", args: [1500] }] }); });
    expect(seen.at(-1)).toBe(1500);
  });
  it("url: accepts http and https, refuses anything else and says why", async () => {
    const { seen, agent } = await mount(row({ key: "final_url", type: "url", label: "Final URL", bounds: { maxLength: 2048 } }), undefined, "google");
    await act(async () => { await agent.act({ steps: [{ ref: "Google final url", action: "setValue", args: ["javascript:alert(1)"] }] }); });
    expect(seen).toEqual([]);
    expect(host!.textContent).toMatch(/http/i);
    await act(async () => { await agent.act({ steps: [{ ref: "Google final url", action: "setValue", args: ["https://shop.example/a"] }] }); });
    expect(seen.at(-1)).toBe("https://shop.example/a");
  });
  it("number: takes whole numbers only when the row says so", async () => {
    const { seen, agent } = await mount(row({ key: "age_min", type: "number", label: "Youngest age", bounds: { min: 13, max: 65, integer: true } }));
    await act(async () => { await agent.act({ steps: [{ ref: "Meta youngest age", action: "setValue", args: [25.5] }] }); });
    expect(seen.every((n) => Number.isInteger(n))).toBe(true);
    expect(host!.textContent).toContain("A whole number");
    await act(async () => { await agent.act({ steps: [{ ref: "Meta youngest age", action: "setValue", args: [25] }] }); });
    expect(seen.at(-1)).toBe(25);
  });
  it("text: sets the text", async () => {
    const { seen, agent } = await mount(row({ key: "final_url", type: "text", label: "Final URL", bounds: { maxLength: 2048 } }), undefined, "google");
    await act(async () => { await agent.act({ steps: [{ ref: "Google final url", action: "setValue", args: ["https://shop.example/a"] }] }); });
    expect(seen.at(-1)).toBe("https://shop.example/a");
  });
  it("text list: adds typed entries one by one and does not add one twice", async () => {
    const { seen, agent } = await mount(row({ key: "callouts", type: "text_list", label: "Callouts", bounds: { maxItems: 20, maxLength: 25 } }), undefined, "google");
    await act(async () => { await agent.act({ steps: [{ ref: "Google callouts", action: "setValue", args: ["Free delivery"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Google add for callouts", action: "press" }] }); });
    expect(seen.at(-1)).toEqual(["Free delivery"]);
    await act(async () => { await agent.act({ steps: [{ ref: "Google callouts", action: "setValue", args: ["Free delivery"] }] }); });
    expect(agent.snapshot().find((c) => c.label === "Google add for callouts")?.actions ?? []).not.toContain("press");
  });
  it("keywords: adds a keyword with its match type and a negative", async () => {
    const { seen, agent } = await mount(row({ key: "keywords", type: "keywords", label: "Keywords" }), undefined, "google");
    await act(async () => { await agent.act({ steps: [{ ref: "Google keywords", action: "setValue", args: ["gift hampers"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Google match type for keywords", action: "setValue", args: ["exact"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Google add for keywords", action: "press" }] }); });
    expect(seen.at(-1)).toEqual({ keywords: [{ text: "gift hampers", match: "exact" }], negatives: [] });
    await act(async () => { await agent.act({ steps: [{ ref: "Google keywords", action: "setValue", args: ["free"] }] }); });
    await act(async () => { await agent.act({ steps: [{ ref: "Google add negative for keywords", action: "press" }] }); });
    expect((seen.at(-1) as { negatives: unknown[] }).negatives).toEqual([{ text: "free", match: "exact" }]);
  });
  it("date range: sets the start and the end", async () => {
    const { seen, agent } = await mount(row({ key: "dates", type: "daterange", label: "Start and end" }), { start: "2026-12-10", end: "2026-12-20" }, "google");
    expect(names(agent)).toEqual(expect.arrayContaining(["Google start for start and end", "Google end for start and end"]));
    expect(seen).toEqual([]);
  });
  it("audiences: lists the library's audiences by name", async () => {
    const { agent } = await mount(row({ key: "custom_audiences", type: "audiences", label: "Custom audiences" }));
    expect(names(agent)).toEqual(expect.arrayContaining(["Meta custom audiences", "Meta audiences to leave out for custom audiences"]));
  });
  it("products: offers the catalogue's products", async () => {
    const { agent } = await mount(row({ key: "products", type: "products", label: "Products" }), ["p1"], "google");
    expect(names(agent)).toContain("Google products");
  });
});
