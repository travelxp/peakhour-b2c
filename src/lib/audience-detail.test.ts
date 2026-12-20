import { describe, expect, it } from "vitest";
import type { AudienceSet } from "@/lib/api/audiences";
import { changeLog, changedAttributes, doneLines, whoRows } from "@/lib/audience-detail";

const set = (over: Partial<AudienceSet> = {}) => ({ id: "s1", name: "HR", source: "generated", status: "proposed", channels: [], createdAt: "2026-11-08T09:00:00Z", hypothesis: { attributes: [{ attribute: "job_function", variant: "current", values: ["HR", "Admin"] }, { attribute: "company_size", variant: "any", values: ["50 people or more"] }, { attribute: "geo", variant: "current", values: ["Kochi", "Bengaluru"] }] }, ...over }) as AudienceSet;

describe("who they are", () => {
  it("one row per thing, with the one the person changed marked", () => {
    const s = set({ userEdits: [{ at: "2026-11-10T09:00:00Z", byUserId: "u1", attribute: "company_size", from: ["any"], to: ["50 people or more"] }] });
    expect(whoRows(s).map((r) => [r.label, r.value, r.changed])).toEqual([["Job function", "HR, Admin", false], ["Company size", "50 people or more", true], ["Location", "Kochi, Bengaluru", false]]);
    expect([...changedAttributes(s)]).toEqual(["company_size"]);
  });
  it("an audience read off a campaign has no rows, and says so by being empty", () => {
    expect(whoRows(set({ hypothesis: undefined }))).toEqual([]);
  });
});

describe("what changed, and when", () => {
  const s = set({ userEdits: [{ at: "2026-11-10T09:00:00Z", byUserId: "u1", attribute: "company_size", from: ["any"], to: ["50 people or more"] }, { at: "2026-11-12T09:00:00Z", byUserId: "u2", attribute: "geo", to: ["Kochi"] }] });
  it("newest first, then how it began; the person is You or A teammate, never a name we do not have", () => {
    const log = changeLog(s, "u1", s.createdAt);
    expect(log.map((l) => l.text)).toEqual(["A teammate added location: Kochi", "You changed company size from “any” to “50 people or more”", "Suggested by Peakhour"]);
    expect(log[0]!.when).toBe("12 Nov");
  });
  it("without a known user nobody is You", () => {
    expect(changeLog(s, undefined)[1]!.text.startsWith("A teammate")).toBe(true);
  });
  it("says where a read-off or hand-made audience came from", () => {
    expect(changeLog(set({ source: "imported" }), "u1", "2026-11-08T09:00:00Z").at(-1)!.text).toBe("Read from a campaign you ran");
    expect(changeLog(set({ source: "user_defined" }), "u1", "2026-11-08T09:00:00Z").at(-1)!.text).toBe("Made by you");
  });
});

describe("how it has done", () => {
  it("never used is said, with no figure invented", () => {
    expect(doneLines(set())).toEqual({ lines: [], neverUsed: true });
  });
  it("the campaigns' figures, labelled as copied, and the engine's objections beside them", () => {
    const d = doneLines(set({ outcome: { campaignIds: ["c1"], impressions: 1000, clicks: 20, ctr: 0.02 } as AudienceSet["outcome"], critique: [{ code: "late", severity: "warn", note: "December is late for company gifts" }, { code: "city", severity: "info", note: "One city may do most of the work" }] }));
    expect(d.neverUsed).toBe(false);
    expect(d.lines.map((l) => l.title)).toEqual([expect.stringContaining("1,000 impressions"), "Careful", "Worth knowing"]);
    expect(d.lines[1]!.detail).toBe("December is late for company gifts");
  });
});
