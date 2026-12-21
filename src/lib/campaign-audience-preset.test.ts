import { describe, expect, it } from "vitest";
import { audienceIdFromParam, isChoosable, presetFromSet } from "./campaign-audience-preset";

const ch = (platform: string) => ({ platform, stale: false, rematerialisable: true, reachSupported: false, belowFloor: false, droppedAttributes: 0 });
const set = (over: Record<string, unknown> = {}) => ({ id: "a".repeat(24), name: "HR managers", status: "applied", channels: [ch("meta"), ch("linkedin")], ...over }) as Parameters<typeof presetFromSet>[0];

describe("the audience in a New campaign link", () => {
  it("reads only a real id", () => {
    expect(audienceIdFromParam("a".repeat(24))).toBe("a".repeat(24));
    for (const bad of [null, undefined, "", "../x", "abc", "g".repeat(24), `${"a".repeat(24)}x`]) expect(audienceIdFromParam(bad)).toBeUndefined();
  });
  it("uses a live set and names the channels that will not use it", () => {
    const p = presetFromSet(set());
    expect(p).toMatchObject({ kind: "use", name: "HR managers" });
    expect(p.kind === "use" && p.notes.join(" ")).toContain("Not checked yet on Google");
  });
  it("says X takes none only when X is connected", () => {
    expect(presetFromSet(set(), true).kind === "use" && (presetFromSet(set(), true) as { notes: string[] }).notes).toContain("X does not take saved audiences.");
    expect((presetFromSet(set(), false) as { notes: string[] }).notes.join(" ")).not.toContain("X does");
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
