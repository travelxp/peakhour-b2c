import { describe, expect, it } from "vitest";
import { FLAG_WORDS, SETTINGS_CHANNEL_ORDER, groupedRows, lockedWayOut, retiredOptionsOffered, settingsChannelForApp, specByChannel, specRows, type ChannelSpec, type SettingRow, type SettingsSpecAnswer } from "./channel-settings-spec";

const row = (over: Partial<SettingRow> & Pick<SettingRow, "key" | "group" | "label">): SettingRow => ({
  type: "text", default: null, startText: "", availability: "read_only", flags: [], editableLive: false, ...over,
});
const meta: ChannelSpec = {
  key: "meta", label: "Instagram and Facebook", logos: ["instagram", "facebook"], manager: "Meta Ads Manager", available: true, groups: ["Campaign", "Ad set"],
  rows: [
    row({ key: "objective", group: "Campaign", label: "Objective", type: "enum", flags: ["locked"] }),
    row({ key: "age_min", group: "Ad set", label: "Youngest age", type: "number", availability: "editable" }),
    row({ key: "empty", group: "Never listed", label: "Nothing" }),
  ],
};
const tiktok: ChannelSpec = { key: "tiktok", label: "TikTok", logos: ["tiktok"], manager: "TikTok Ads Manager", available: false, unavailableReason: "Not yet", groups: ["Campaign"], rows: [] };
const answer: SettingsSpecAnswer = { channels: [tiktok, meta, { ...meta, key: "bing" as never }] };

describe("the settings spec adapter", () => {
  it("keys the api's channels by channel and drops one the page does not know", () => {
    const map = specByChannel(answer);
    expect(Object.keys(map).sort()).toEqual(["meta", "tiktok"]);
    expect(specByChannel(undefined)).toEqual({});
    expect([...SETTINGS_CHANNEL_ORDER]).toEqual(["meta", "google", "linkedin", "x", "tiktok"]);
  });
  it("lists a channel's rows, and none for a channel the api did not send", () => {
    const map = specByChannel(answer);
    expect(specRows(map, "meta").map((r) => r.key)).toEqual(["objective", "age_min", "empty"]);
    expect(specRows(map, "google")).toEqual([]);
  });
  it("groups rows in the api's group order, adds a group the list forgot, and drops an empty one", () => {
    const g = groupedRows({ ...meta, groups: ["Ad set", "Campaign", "Empty group"] });
    expect(g.map((x) => x.title)).toEqual(["Ad set", "Campaign", "Never listed"]);
    expect(g[1]!.rows.map((r) => r.key)).toEqual(["objective"]);
  });
  it("finds a row that offers a retired option (rule E14) and ignores a not-offered one that says why", () => {
    const bad = specByChannel({ channels: [{ ...meta, rows: [row({ key: "p", group: "Campaign", label: "Placements", also: "Instagram Explore" })] }] });
    expect(retiredOptionsOffered(bad)).toEqual([{ channel: "meta", row: "p" }]);
    const ok = specByChannel({ channels: [{ ...meta, rows: [row({ key: "p", group: "Campaign", label: "Explore", availability: "not_offered", reason: "Retired." })] }] });
    expect(retiredOptionsOffered(ok)).toEqual([]);
  });
  it("words the flags by their api names: locked, learn, check", () => {
    expect(Object.keys(FLAG_WORDS).sort()).toEqual(["check", "learn", "locked"]);
    expect(FLAG_WORDS.learn.text).toMatch(/restarts learning/i);
  });
  it("maps apps to the channel they are created on", () => {
    expect(settingsChannelForApp("instagram")).toBe("meta");
    expect(settingsChannelForApp("google_shopping")).toBe("google");
    expect(settingsChannelForApp("linkedin")).toBe("linkedin");
    expect(settingsChannelForApp("nope")).toBeNull();
  });
  it("tells the merchant the way out of a locked setting", () => {
    expect(lockedWayOut()).toMatch(/new campaign/i);
  });
});
