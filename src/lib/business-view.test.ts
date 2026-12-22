import { describe, expect, it } from "vitest";
import type { AudienceProfile, Positioning } from "@/lib/api/audiences";
import { businessRows, groupRows, needsCount, needsYou, clashKey } from "@/lib/business-view";
import { readKept, writeKept } from "@/lib/business-kept";

const src = (tier: "stated" | "observed" | "inferred") => [{ tier, kind: "k" }];
const profile = (over: Partial<AudienceProfile> = {}): AudienceProfile =>
  ({
    classification: { subIndustry: { value: "spices", confidence: 1, sources: src("observed") }, industry: { value: "Food and drink", confidence: 1, sources: src("inferred") }, marketType: { value: "b2c", confidence: 1, sources: src("stated") }, regionalPresence: [{ value: "IN", confidence: 1, sources: src("stated") }] },
    icp: [{ label: "Hotels and IT firms in Kochi", confidence: 1, sources: src("stated") }],
    personas: [{ label: "HR managers", confidence: 1, sources: src("stated") }],
    decisionMakers: [],
    painPoints: [{ statement: "Fresh spices they can trust", confidence: 1, sources: src("inferred") }],
    intentSignals: [],
    conflicts: [],
    corrections: [],
    profileVersion: 1,
    status: "active",
    ...over,
  }) as AudienceProfile;
const positioning = (over: Partial<Positioning> = {}): Positioning => ({ category: "food", subCategory: { slug: "spices", label: "Kerala spices", tier: "observed" }, styles: [{ slug: null, label: "Warm", tier: "inferred" }], priceTier: null, buyingPattern: { value: "repeat", tier: "observed" }, salesChannels: [{ value: "own_site", tier: "stated" }], shopper: { ageBands: [], genderLean: null, spendingPower: { value: "mid", tier: "observed" } }, ...over });
const all = new Set(["classification.industry", "classification.priceTier", "classification.shopper.ageBands", "decisionMakers", "personas"]);

describe("every fact says how we know it", () => {
  const rows = businessRows(profile(), positioning());
  const row = (f: string) => rows.find((r) => r.field === f)!;
  it("a stated one is You told us, a counted one Measured with where, a guess A guess", () => {
    expect(row("classification.salesChannels")).toMatchObject({ text: "Your own website", source: "You told us" });
    expect(row("classification.buyingPattern")).toMatchObject({ text: "Customers come back", source: "Measured · your orders" });
    expect(row("classification.styles")).toMatchObject({ text: "Warm", source: "A guess" });
    expect(row("classification.industry")).toMatchObject({ text: "Food and drink", source: "A guess" });
  });
  it("nothing says 'We inferred'", () => {
    expect(JSON.stringify(rows)).not.toMatch(/We inferred/);
  });
  it("two groups, every field in one of them", () => {
    expect(groupRows(rows, "sell").map((r) => r.label)).toEqual(["What you sell", "Trade", "Your style", "How people buy", "Where you sell", "Where you work", "Stage"]);
    expect(groupRows(rows, "buys").map((r) => r.label)).toEqual(["Who pays", "Who shops", "What they spend", "Companies", "People inside them", "What you solve"]);
  });
  it("price level, who signs and shopper age join their group once known", () => {
    const known = businessRows(profile({ decisionMakers: [{ titleFamily: "HR", confidence: 1, sources: src("stated") }] }), positioning({ priceTier: { value: "premium", tier: "stated" }, shopper: { ageBands: [{ value: "25_34", tier: "observed" }], genderLean: null, spendingPower: null } }));
    expect(groupRows(known, "sell").map((r) => r.label)).toContain("Price level");
    expect(groupRows(known, "buys").map((r) => r.label)).toEqual(expect.arrayContaining(["Shopper age", "Who signs off"]));
  });
  it("an empty fact is stated as not known, never hidden, except the three asked in Needs you", () => {
    const g = groupRows(rows, "buys");
    expect(g.find((r) => r.field === "classification.shopper.genderLean")).toMatchObject({ text: "" });
    expect(g.some((r) => r.field === "decisionMakers")).toBe(false);
  });
  it("the editor opens on the stored value (a slug for a listed one)", () => {
    expect(row("classification.subIndustry").current).toBe("spices");
    expect(row("classification.styles").current).toEqual([]);
  });
});

describe("Needs you", () => {
  const rows = businessRows(profile(), positioning());
  it("a clash comes first with one press each way, then each unknown fact", () => {
    const p = profile({ conflicts: [{ field: "classification.industry", statedValue: "Food", observedValue: "Gifting" }] });
    const items = needsYou(p, rows, all, new Set());
    expect(items.map((i) => [i.kind, i.question])).toEqual([["clash", "Which trade are you?"], ["gap", "Which price level are you?"], ["gap", "Who signs off a company order?"], ["gap", "How old are most of your shoppers?"]]);
    expect(items[0]).toMatchObject({ observed: "Gifting", stated: "Food", detail: "You told us Food. Your content says Gifting." });
    expect(needsCount(items)).toBe("1 to settle · 3 not known");
  });
  it("a people clash offers to add the ones the content speaks to, keeping those already listed", () => {
    const p = profile({ conflicts: [{ field: "personas", statedValue: "HR managers", observedValue: "Admin managers, Finance" }] });
    const [item] = needsYou(p, rows, all, new Set());
    expect(item).toMatchObject({ kind: "clash", addList: ["HR managers", "Admin managers", "Finance"] });
  });
  it("a fact the server does not accept a correction for is not asked: no dead button", () => {
    const items = needsYou(profile(), rows, new Set(["decisionMakers"]), new Set());
    expect(items.map((i) => i.field)).toEqual(["decisionMakers"]);
  });
  it("a clash answered Keep stays away until either value changes", () => {
    const c = { field: "classification.industry", statedValue: "Food", observedValue: "Gifting" };
    expect(needsYou(profile({ conflicts: [c] }), rows, all, new Set([clashKey(c)])).some((i) => i.kind === "clash")).toBe(false);
    const moved = { ...c, observedValue: "Travel" };
    expect(needsYou(profile({ conflicts: [moved] }), rows, all, new Set([clashKey(c)])).some((i) => i.kind === "clash")).toBe(true);
  });
  it("review: each clash asks in its own words and shows values the way the merchant says them", () => {
    const p = profile({ conflicts: [{ field: "classification.marketType", statedValue: "b2c", observedValue: "b2b" }] });
    const [item] = needsYou(p, rows, new Set(["classification.marketType"]), new Set());
    expect(item!.question).toBe("Who pays you?");
    expect(item!.detail).not.toMatch(/\bb2[bc]\b/);
    expect(item).toMatchObject({ observed: "b2b" });
  });
  it("review: a clash one press cannot settle is kept, read-only with its note (a list field, a field the server will not correct, a people clash with nothing to add)", () => {
    const styles = { field: "classification.styles", statedValue: "Classic", observedValue: "Modern", note: "Five posts say modern." };
    const [a] = needsYou(profile({ conflicts: [styles] }), rows, all, new Set());
    expect(a).toMatchObject({ kind: "clash", readOnly: true });
    expect(a!.detail).toContain("Five posts say modern.");
    const [b] = needsYou(profile({ conflicts: [{ field: "classification.industry", statedValue: "Food", observedValue: "Gifting" }] }), rows, new Set(), new Set());
    expect(b).toMatchObject({ kind: "clash", readOnly: true });
    const same = profile({ personas: [{ label: "HR managers", sources: src("stated") } as never], conflicts: [{ field: "personas", statedValue: "HR managers", observedValue: "hr managers", note: "n" }] });
    expect(needsYou(same, rows, all, new Set())[0]).toMatchObject({ kind: "clash", readOnly: true });
  });
  it("nothing to settle is no list", () => {
    const full = businessRows(profile({ decisionMakers: [{ titleFamily: "HR", confidence: 1, sources: src("stated") }] }), positioning({ priceTier: { value: "mid", tier: "stated" }, shopper: { ageBands: [{ value: "25_34", tier: "stated" }], genderLean: null, spendingPower: null } }));
    expect(needsYou(profile(), full, all, new Set())).toEqual([]);
  });
});

describe("Keep is remembered per business", () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("round-trips for one business and never leaks to another", () => {
    const s = store();
    writeKept("b1", new Set(["a", "b"]), s);
    expect([...readKept("b1", s)]).toEqual(["a", "b"]);
    expect(readKept("b2", s).size).toBe(0);
  });
  it("a broken store is an empty answer, not a crash", () => {
    expect(readKept("b1", { getItem: () => "{not json" }).size).toBe(0);
    expect(readKept(undefined, store()).size).toBe(0);
    expect(() => writeKept("b1", new Set(["a"]), { setItem: () => { throw new Error("full"); } })).not.toThrow();
  });
});
