import { describe, expect, it } from "vitest";
import { audienceIdFromParams, isChoosable, presetFromSet } from "./campaign-audience-preset";

const ch = (platform: string) => ({ platform, stale: false, rematerialisable: true, reachSupported: false, belowFloor: false, droppedAttributes: 0 });
const set = (over: Record<string, unknown> = {}) => ({ id: "a".repeat(24), name: "HR managers", status: "applied", channels: [ch("meta"), ch("linkedin")], ...over }) as Parameters<typeof presetFromSet>[0];

describe("the audience in a New campaign link", () => {
  it("reads only one real id", () => {
    expect(audienceIdFromParams(["a".repeat(24)])).toBe("a".repeat(24));
    for (const bad of [null, undefined, [], [""], ["../x"], ["abc"], ["g".repeat(24)], [`${"a".repeat(24)}x`], ["a".repeat(24), "b".repeat(24)], ["a".repeat(24), "a".repeat(24)]]) expect(audienceIdFromParams(bad)).toBeUndefined();
  });
  it("uses a live set and names the channels that will not use it", () => {
    const p = presetFromSet(set());
    expect(p).toMatchObject({ kind: "use", name: "HR managers" });
    expect(p.kind === "use" && p.notes.join(" ")).toContain("Not checked yet on Google");
  });
  it("notes only the connected channels, and says X and TikTok take none when connected", () => {
    const p = presetFromSet(set(), ["meta", "x", "tiktok"]) as { notes: string[] };
    expect(p.notes.join(" ")).not.toContain("Google");
    expect(p.notes).toContain("X does not take saved audiences.");
    expect(p.notes).toContain("TikTok does not take saved audiences.");
    const q = presetFromSet(set(), ["meta"]) as { notes: string[] };
    expect(q.notes.join(" ")).not.toContain("X does");
    expect(q.notes.join(" ")).not.toContain("TikTok");
  });
  it("is unusable when no connected channel takes saved audiences at all (X only, or none connected)", () => {
    for (const c of [["x"], [], ["x", "tiktok"]]) expect(presetFromSet(set(), c)).toMatchObject({ kind: "ignore", note: expect.stringContaining("None of your connected channels takes saved audiences") });
    expect(presetFromSet(set()).kind).toBe("use");
  });
  it("is unusable when none of the connected channels has it", () => {
    expect(presetFromSet(set({ channels: [ch("linkedin")] }), ["meta"])).toMatchObject({ kind: "ignore", note: expect.stringContaining("channel you have connected") });
  });
  it("ignores a discarded or replaced set, with a plain note", () => {
    expect(presetFromSet(set({ status: "discarded" }))).toMatchObject({ kind: "ignore", note: expect.stringContaining("discarded") });
    expect(presetFromSet(set({ status: "superseded" }))).toMatchObject({ kind: "ignore", note: expect.stringContaining("replaced") });
    expect(isChoosable({ status: "discarded" })).toBe(false);
    expect(isChoosable({ status: "proposed" })).toBe(true);
  });
  it("ignores a set no channel has a resolution for", () => {
    expect(presetFromSet(set({ channels: [] }))).toMatchObject({ kind: "ignore", note: expect.stringContaining("not been checked on any channel") });
    expect(presetFromSet(set({ channels: [ch("x")] })).kind).toBe("ignore");
  });
  it("has no note when every channel that takes it has it", () => {
    expect(presetFromSet(set({ channels: [ch("meta"), ch("google_ads"), ch("linkedin")] }))).toMatchObject({ kind: "use", notes: [] });
  });
});
