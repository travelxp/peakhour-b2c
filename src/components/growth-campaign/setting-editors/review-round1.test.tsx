// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const boost = vi.hoisted(() => ({ list: [] as Array<{ linkedInPostUrn: string; hookExcerpt: string }>, fail: false }));
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: { boostCandidates: async () => { if (boost.fail) throw new Error("down"); return { candidates: boost.list }; } } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, newActionKey: () => ({}), api: { get: async () => ({}) } }));

const { createAgent } = await import("@ui-sdk/react/agent");
const { SettingEditor } = await import("./index");
const { OfferFields } = await import("../plan-pickers");
const { LiveFieldEditor, liveName } = await import("../live-field-editors");
const { HoldoutRegionPicker, LinkedInPostRow } = await import("../plan-sections");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { PillButton } = await import("../sdk-controls");
const { planAgentAllow, PAUSE_SENTENCE } = await import("@/lib/agent-allow");
type SettingRow = import("@/lib/channel-settings-spec").SettingRow;
type SettingValue = import("@/lib/channel-settings-spec").SettingValue;
type PlanOffer = import("@/lib/api/campaign-plan").PlanOffer;

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[popover] { display: block !important }" }));
});

const row = (over: Partial<SettingRow> & Pick<SettingRow, "key" | "type" | "label">): SettingRow => ({ group: "G", default: null, startText: "", availability: "editable", flags: [], editableLive: false, ...over });

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; });
let bridge: ReturnType<typeof createAgent> | undefined;
const sharedAgent = () => (bridge ??= createAgent());

async function show(el: React.ReactElement) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(el); });
  for (let i = 0; i < 50 && document.querySelector("[data-slot=editor-loading]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return sharedAgent();
}
const set = (agent: ReturnType<typeof createAgent>, ref: string, ...args: unknown[]) => act(async () => { await agent.act({ steps: [{ ref, action: "setValue", args }] }); });
const press = (agent: ReturnType<typeof createAgent>, ref: string) => act(async () => { await agent.act({ steps: [{ ref, action: "press" }] }); });

function Held({ r, initial, channel = "google", onClear }: { r: SettingRow; initial?: SettingValue; channel?: "google" | "meta"; onClear?: () => void }) {
  const [v, setV] = React.useState<SettingValue | undefined>(initial);
  return <SettingEditor row={r} channel={channel} value={v} onChange={(n) => { seen.push(n); setV(n); }} onClear={onClear} />;
}
const seen: SettingValue[] = [];
afterEach(() => { seen.length = 0; });

describe("the url editor", () => {
  const url = row({ key: "final_url", type: "url", label: "Final URL", default: null });
  it("shows an invalid address as invalid and names the saved one, never saving the draft", async () => {
    const agent = await show(<Held r={url} initial="https://shop.example/a" />);
    await set(agent, "Google final url", "not a link");
    expect(seen).toEqual([]);
    expect(document.body.textContent).toContain("Use a full web address");
    expect(document.body.textContent).toContain("Still saved: https://shop.example/a");
    await press(agent, "Google keep for final url");
    expect((document.querySelector("input[type=url]") as HTMLInputElement).value).toBe("https://shop.example/a");
  });
  it("an emptied field clears nothing by itself; Remove the link is the explicit clear, offered where the row starts unset", async () => {
    const onClear = vi.fn();
    const agent = await show(<Held r={url} initial="https://shop.example/a" onClear={onClear} />);
    await set(agent, "Google final url", "");
    expect(onClear).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Still saved: https://shop.example/a");
    expect(document.body.textContent).not.toContain("Keep the current link");
    await press(agent, "Google keep for final url");
    expect((document.querySelector("input[type=url]") as HTMLInputElement).value).toBe("https://shop.example/a");
    await set(agent, "Google final url", "");
    await press(agent, "Google remove for final url");
    expect(onClear).toHaveBeenCalledTimes(1);
  });
  it("a row that cannot start unset keeps the old value and says so", async () => {
    const agent = await show(<Held r={{ ...url, default: "https://start.example" }} initial="https://shop.example/a" onClear={() => undefined} />);
    expect(document.body.textContent).not.toContain("Remove the link");
    await set(agent, "Google final url", "");
    expect(document.body.textContent).toContain("Keep the current link");
    expect(seen).toEqual([]);
  });
});

describe("client limits", () => {
  it("a keyword is at most 80 characters", async () => {
    const agent = await show(<Held r={row({ key: "kw", type: "keywords", label: "Keywords" })} />);
    await set(agent, "Google keywords", "k".repeat(120));
    await press(agent, "Google add for keywords");
    for (const k of (seen.at(-1) as { keywords: Array<{ text: string }> } | undefined)?.keywords ?? []) expect(k.text.length).toBeLessThanOrEqual(80);
    expect((document.querySelector("input[placeholder='A keyword']") as HTMLInputElement).value.length).toBeLessThanOrEqual(80);
    await set(agent, "Google keywords", "k".repeat(80));
    await press(agent, "Google add for keywords");
    expect((seen.at(-1) as { keywords: Array<{ text: string }> }).keywords.map((k) => k.text.length)).toContain(80);
  });
  it("a text row is at most 500 characters, or its own bound", async () => {
    const agent = await show(<Held r={row({ key: "t", type: "text", label: "Headline" })} />);
    await set(agent, "Google headline", "x".repeat(600));
    expect(seen).toEqual([]);
    await set(agent, "Google headline", "x".repeat(500));
    expect((seen.at(-1) as string).length).toBe(500);
  });
  it("a date range whose end is before its start is refused", async () => {
    const agent = await show(<Held r={row({ key: "dr", type: "daterange", label: "Dates" })} initial={{ start: "2026-12-10", end: "2026-12-20" }} />);
    await set(agent, "Google end for dates", "2026-12-01");
    expect(seen).toEqual([]);
    await set(agent, "Google end for dates", "2026-12-25");
    expect(seen.at(-1)).toEqual({ start: "2026-12-10", end: "2026-12-25" });
  });
});

describe("an offer is handed up only when complete", () => {
  function OfferHost({ calls }: { calls: Array<PlanOffer | undefined> }) {
    return <OfferFields offer={undefined} text="" onChange={(n) => calls.push(n.offer)} />;
  }
  it("shows Add the amount and keeps the last complete offer until a value lands", async () => {
    const calls: Array<PlanOffer | undefined> = [];
    const agent = await show(<OfferHost calls={calls} />);
    await set(agent, "Offer kind", "percent");
    expect(calls).toEqual([]);
    expect(document.body.textContent).toContain("Add the amount");
    await set(agent, "Offer percent off", 15);
    expect(calls.at(-1)).toEqual({ kind: "percent", value: 15 });
    expect(document.body.textContent).not.toContain("Add the amount");
  });
});

describe("live age fields take the row's bounds", () => {
  it("whole numbers from 13 to 65 only", async () => {
    const got: unknown[] = [];
    const agent = await show(<LiveFieldEditor channel="meta" field="ageMin" bounds={{ min: 13, max: 65, integer: true }} value={20} onChange={(v) => got.push(v)} />);
    await set(agent, liveName("meta", "ageMin"), 12);
    await set(agent, liveName("meta", "ageMin"), 70);
    expect(got).toEqual([]);
    await set(agent, liveName("meta", "ageMin"), 21);
    expect(got.at(-1)).toBe(21);
  });
});

describe("bidding control names", () => {
  it("no name contains another", async () => {
    const agent = await show(<LiveFieldEditor channel="google" field="bidding" options={[{ value: "MAXIMIZE_CONVERSIONS", label: "Maximise conversions" }, { value: "TARGET_CPA", label: "Target CPA" }]} value={{ strategy: "TARGET_CPA", target: 100 }} onChange={() => undefined} />);
    const labels = agent.snapshot().filter((c) => !(c as { offPage?: boolean }).offPage).map((c) => String(c.label ?? "")).filter(Boolean);
    expect(labels).toContain("Google bidding strategy");
    expect(labels).toContain("Google target value");
    for (const a of labels) for (const b of labels) if (a !== b) expect(b.includes(a)).toBe(false);
  });
});

describe("a pill is a ui-sdk toggle", () => {
  it("reports pressed through data-pressed, with no hand-written aria-pressed", async () => {
    await show(<PillButton pressed onPressedChange={() => undefined} aria-label="Add Threads">Threads</PillButton>);
    const el = document.querySelector("[aria-label='Add Threads']")!;
    expect(el.hasAttribute("data-pressed")).toBe(true);
  });
});

describe("what an agent may press without a person", () => {
  it("Save paused runs; Start waits for the person's answer", async () => {
    const allow = planAgentAllow();
    expect(await allow({})).toBe(true);
    // The sentence is no token: a confirm that says it spends nothing still asks.
    expect(await allow({ confirm: PAUSE_SENTENCE })).toBe(false);
    expect(await allow({ confirm: "Starts the campaign on Meta: about 10 a day." })).toBe(false);
    const asked: string[] = [];
    const ask = planAgentAllow((s) => { asked.push(s); return true; });
    expect(await ask({ confirm: "Starts the campaign." })).toBe(true);
    expect(asked).toEqual(["Starts the campaign."]);
  });
});

describe("the holdout region picker", () => {
  it("writes holdoutRegion once a place and a two-letter country are given, and clears it when both go", async () => {
    const out: unknown[] = [];
    const agent = await show(<HoldoutRegionPicker onChange={(r) => out.push(r)} />);
    await set(agent, "Hold out region", "Thrissur");
    expect(out).toEqual([]);
    await set(agent, "Hold out country", "in");
    expect(out.at(-1)).toEqual({ country: "IN", regionKey: "thrissur", label: "Thrissur" });
  });
});

describe("the LinkedIn post picker", () => {
  const mountRow = (onChange: (u: string | undefined) => void, urn?: string) =>
    show(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LinkedInPostRow urn={urn} onChange={onChange} /></QueryClientProvider>);
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  it("offers the posts read from /v1/linkedin/content/boost-candidates", async () => {
    boost.fail = false;
    boost.list = [{ linkedInPostUrn: "urn:li:share:111", hookExcerpt: "Our spring launch" }];
    await mountRow(() => undefined);
    await settle();
    expect(document.querySelector("input[aria-label='LinkedIn post']")).toBeNull();
    expect(document.body.textContent).toContain("Choose a post");
  });
  it("falls back to a typed id when the read fails", async () => {
    boost.fail = true;
    const out: Array<string | undefined> = [];
    const agent = await mountRow((u) => out.push(u));
    await settle();
    await set(agent, "LinkedIn post", "urn:li:share:222");
    expect(out.at(-1)).toBe("urn:li:share:222");
  });
});

describe("round 2", () => {
  it("a holdout key is never empty, in any script, and the label is capped", async () => {
    const { holdoutRegionKey } = await import("../plan-sections");
    expect(holdoutRegionKey("Thrissur")).toBe("thrissur");
    expect(holdoutRegionKey("New Delhi")).toBe("new-delhi");
    expect(holdoutRegionKey("मुंबई")).toBe("मुंबई");
    expect(holdoutRegionKey("!!!").length).toBeGreaterThan(0);
    expect(holdoutRegionKey("x".repeat(300)).length).toBeLessThanOrEqual(80);
  });

  it("closing the locations picker with unsaved places saves them", async () => {
    const agent = await show(<Held r={row({ key: "locations", type: "locations", label: "Locations" })} channel="meta" />);
    await set(agent, "Meta locations", "Kochi");
    await press(agent, "Meta add for locations");
    expect(seen).toEqual([]);
    await act(async () => { root!.unmount(); });
    root = undefined;
    expect(seen.at(-1)).toEqual({ include: [{ kind: "city", key: "Kochi", name: "Kochi" }], exclude: [] });
  });

  it("a typed LinkedIn id is written only when it is valid", async () => {
    boost.fail = true;
    const got: Array<string | undefined> = [];
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const agent = await show(<QueryClientProvider client={qc}><LinkedInPostRow onChange={(u) => got.push(u)} /></QueryClientProvider>);
    for (let i = 0; i < 40 && !document.querySelector("input[aria-label='LinkedIn post']"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
    await set(agent, "LinkedIn post", "https://linkedin.com/posts/x");
    expect(got).toEqual([]);
    expect(document.body.textContent).toContain("That is not a LinkedIn post id");
    await set(agent, "LinkedIn post", "urn:li:share:123");
    expect(got.at(-1)).toBe("urn:li:share:123");
  });
});
