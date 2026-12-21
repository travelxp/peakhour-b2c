import { describe, expect, it } from "vitest";
import { cameFrom, canSetAside, factOf, factsOf, stepIndex, stepOf, strengthWord, unsourced } from "./idea-view";
import type { IdeaDetail } from "../_components/shared";

const idea = (extra: Partial<IdeaDetail>): IdeaDetail => ({ _id: "i", title: "T", status: "writing", ...extra });

describe("steps", () => {
  it("each status is on one of the five steps", () => {
    expect(stepOf("planned")).toBe("overview");
    expect(stepOf("brief_ready")).toBe("brief");
    expect(stepOf("in_progress")).toBe("write");
    expect(stepOf("approved")).toBe("review");
    expect(stepOf("published")).toBe("publish");
    expect(stepIndex("review")).toBe(3);
    expect(stepOf("something-new")).toBe("overview");
  });
  it("only an idea not started can be set aside", () => {
    expect(canSetAside("planned")).toBe(true);
    expect(canSetAside("brainstorm")).toBe(true);
    expect(canSetAside("writing")).toBe(false);
    expect(canSetAside("published")).toBe(false);
  });
});

describe("facts in plain words", () => {
  it("checked, worked out, and no source found; never the old verified / inferred words", () => {
    expect(factOf({ claim: "A", confidence: "verified", source: "your store" })).toMatchObject({ mark: "✓", note: "Checked: your store" });
    expect(factOf({ claim: "B", confidence: "inferred", source: "your delivery times" })).toMatchObject({ mark: "≈", note: "Worked out from your delivery times" });
    expect(factOf({ claim: "C", confidence: "ai_estimated" })).toMatchObject({ mark: "?", tone: "warn", note: "No source found" });
    expect(factOf({ claim: "C", confidence: "ai_estimated", source: "a blog" }).note).toBe("Not checked: a blog");
  });
  it("uses the draft's list; before a draft, the outline's claims (a bare string is no claim)", () => {
    const withDraft = idea({ content: { html: "x", subject: "s", wordCount: 1, version: 1, dataCitations: [{ claim: "D", confidence: "verified" }] }, brief: { keyDataPoints: [{ claim: "O", confidence: "inferred" }] } as never });
    expect(factsOf(withDraft).map((f) => f.claim)).toEqual(["D"]);
    const outlineOnly = idea({ brief: { keyDataPoints: ["a plain string", { claim: "O", confidence: "ai_estimated" }] } as never });
    expect(factsOf(outlineOnly).map((f) => f.claim)).toEqual(["O"]);
  });
  it("lines with no source are the ones that need the owner", () => {
    expect(unsourced([factOf({ claim: "A", confidence: "verified" }), factOf({ claim: "B", confidence: "ai_estimated" })]).map((f) => f.claim)).toEqual(["B"]);
  });
});

describe("words", () => {
  it("strength", () => {
    expect([9, 8, 6, 5, 4].map(strengthWord)).toEqual(["Strong", "Strong", "Good", "Good", "Weak"]);
  });
  it("names the holiday and its day", () => {
    expect(cameFrom({ origin: "holiday", forEvent: { key: "Christmas|12", date: "2026-12-25" } })).toBe("Holiday: Christmas, 25 Dec");
    expect(cameFrom({ origin: "news" })).toBe("News");
    expect(cameFrom({ origin: "holiday", forEvent: { key: "Christmas|12" } })).toBe("Holiday: Christmas");
    // a name with a bar in it keeps it: the month is after the last bar
    expect(cameFrom({ origin: "holiday", forEvent: { key: "Eid | Id|3", date: "2027-03-21" } })).toBe("Holiday: Eid | Id, 21 Mar");
    // an origin the page does not know reads as Plan, never "undefined"
    expect(cameFrom({ origin: "something_new" })).toBe("Plan");
  });
});
