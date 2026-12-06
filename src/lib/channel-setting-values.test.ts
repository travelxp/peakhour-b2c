import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, newActionKey: () => ({}), api: {} }));

const { draftPlan } = await import("@/lib/api/campaign-plan");
const { ownValue, settingValue, valueText, withSettingValue } = await import("./channel-setting-values");
type SettingRow = import("./channel-settings-spec").SettingRow;

const row = (over: Partial<SettingRow> & Pick<SettingRow, "key" | "type">): SettingRow => ({ group: "G", label: over.key, default: null, startText: "Starts here", availability: "editable", flags: [], editableLive: false, ...over });
const plan = () => draftPlan({ goal: "orders", text: "Sell hampers in Kochi", budget: 3000 }, { id: "p", now: new Date("2026-12-05T09:00:00Z"), currency: "INR", connections: { meta: "connected", google: "connected" }, endDate: "2026-12-20", landingUrl: "https://shop.example/hampers" });
const money = (n: number) => `Rs ${n}`;

describe("a setting's value", () => {
  it("reads the plan's own typed value first", () => {
    const p = { ...plan(), channelSettings: { meta: { age_min: 25 } } };
    const r = row({ key: "age_min", type: "number", binds: "ageRange" });
    expect(ownValue(p, "meta", r)).toBe(25);
    expect(settingValue(p, "meta", r, money)).toBe("25");
  });
  it("then what the plan decides, then the row's startText", () => {
    const p = plan();
    expect(settingValue(p, "meta", row({ key: "u", type: "text", binds: "landingUrl" }), money)).toBe("https://shop.example/hampers");
    expect(settingValue(p, "meta", row({ key: "d", type: "daterange", binds: "dates" }), money)).toMatch(/ to 2026-12-20$/);
    expect(settingValue(p, "meta", row({ key: "w", type: "locations", binds: "locations" }), money)).toBe("Kochi");
    expect(settingValue(p, "meta", row({ key: "x", type: "text" }), money)).toBe("Starts here");
    expect(settingValue({ ...p, landingUrl: " " }, "meta", row({ key: "u", type: "text", binds: "landingUrl" }), money)).toBe("Starts here");
  });
  it("keeps a falsy own value (off, zero) instead of falling through", () => {
    const p = { ...plan(), channelSettings: { google: { experiments: false } } };
    expect(settingValue(p, "google", row({ key: "experiments", type: "toggle" }), money)).toBe("Off");
  });
  it("says a typed value in words", () => {
    expect(valueText(row({ key: "b", type: "money" }), 500, money)).toBe("Rs 500");
    expect(valueText(row({ key: "e", type: "enum", options: [{ value: "a", label: "Apple" }] }), "a", money)).toBe("Apple");
    expect(valueText(row({ key: "l", type: "locations" }), { include: [{ kind: "city", key: "k", name: "Kochi", radiusKm: 10 }], exclude: [{ kind: "city", key: "t", name: "Thrissur" }] }, money)).toBe("Kochi (10 km), not Thrissur");
    expect(valueText(row({ key: "k", type: "keywords" }), { keywords: [{ text: "a", match: "exact" }], negatives: [] }, money)).toBe("1 keywords, 0 negatives");
  });
  it("sets and clears one value without touching the rest", () => {
    const p = { ...plan(), channelSettings: { meta: { age_min: 25 }, google: { final_url: "https://x.example" } } };
    const set = withSettingValue(p, "meta", "age_max", 40).channelSettings;
    expect(set).toEqual({ meta: { age_min: 25, age_max: 40 }, google: { final_url: "https://x.example" } });
    const cleared = withSettingValue({ ...p, channelSettings: set }, "meta", "age_min", undefined).channelSettings;
    expect(cleared.meta).toEqual({ age_max: 40 });
    expect(withSettingValue({ ...p, channelSettings: { google: { final_url: "u" } } }, "google", "final_url", undefined).channelSettings).toEqual({});
  });
});
