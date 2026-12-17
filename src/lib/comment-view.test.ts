import { describe, expect, it } from "vitest";
import { ageOf, settledKeys, fillSaved, firstNameOf, pickWording, rankOf, refKey, refOf, sortComments, splitFold, splitSaved, tabOf, wordingsOf } from "./comment-view";
import type { CommentRow } from "./content-comments";

const row = (id: string, over: Partial<CommentRow> = {}): CommentRow => ({ key: `facebook:${id}`, channel: "facebook", id, author: "Asha Rao", text: "ok", on: "Post", at: "2026-12-01T10:00:00Z", open: true, category: null, target: {}, ...over });

describe("which tab a comment is in", () => {
  it("hidden wins, then answered by the api or this screen, then needs a reply", () => {
    expect(tabOf(row("a", { hidden: true }), undefined, undefined)).toBe("hid");
    expect(tabOf(row("a"), undefined, undefined)).toBe("need");
    expect(tabOf(row("a"), { channel: "facebook", commentKey: "a", state: "done" }, undefined)).toBe("ans");
    expect(tabOf(row("a"), undefined, { answered: true })).toBe("ans");
    expect(tabOf(row("a", { open: false }), undefined, undefined)).toBe("ans");
  });
});

describe("most urgent first", () => {
  const rows = [row("thanks", { text: "Thanks!", at: "2026-12-01T09:00:00Z" }), row("q", { text: "Do you ship?", at: "2026-12-02T09:00:00Z" }), row("bad", { category: "complaint", text: "Late order", at: "2026-12-03T09:00:00Z" }), row("old", { text: "When open?", at: "2026-12-01T08:00:00Z" })];
  it("puts complaints and buying first, then questions, oldest first inside each", () => {
    expect(sortComments(rows, "urgent").map((r) => r.id)).toEqual(["bad", "old", "q", "thanks"]);
    expect(rankOf(rows[0]!)).toBe(2);
  });
  it("oldest first is by age alone", () => {
    expect(sortComments(rows, "oldest").map((r) => r.id)).toEqual(["old", "thanks", "q", "bad"]);
  });
  it("folds only the thank-yous", () => {
    const { main, fold } = splitFold(sortComments(rows, "urgent"));
    expect(main.map((r) => r.id)).toEqual(["bad", "old", "q"]);
    expect(fold.map((r) => r.id)).toEqual(["thanks"]);
  });
});

describe("the id a comment's status is kept under", () => {
  it("is the URN on LinkedIn and the comment id elsewhere", () => {
    expect(refOf(row("c1"))).toEqual({ channel: "facebook", commentKey: "c1" });
    expect(refOf(row("c1", { channel: "linkedin", target: { commentUrn: "urn:li:comment:9" } }))).toEqual({ channel: "linkedin", commentKey: "urn:li:comment:9" });
    expect(refKey({ channel: "x", commentKey: "5" })).toBe("x:5");
  });
});

describe("saved replies filled in for one person", () => {
  it("fills the first name, and says what the comment could not fill", () => {
    expect(fillSaved("Hi {first name}, we deliver to {city}.", { author: "asha rao" })).toEqual({ text: "Hi Asha, we deliver to your city.", missing: ["city"] });
    expect(fillSaved("Hi {first name}", { author: "@asha_r" })).toEqual({ text: "Hi there", missing: ["first name"] });
    expect(firstNameOf("Someone")).toBe("");
  });
  it("rotates several wordings", () => {
    const s = { body: "A", bodies: ["B", "C"] };
    expect(wordingsOf(s)).toEqual(["A", "B", "C"]);
    expect([0, 1, 2, 3].map((n) => pickWording(s, n))).toEqual(["A", "B", "C", "A"]);
  });
  it("lists the ones that fit the comment first", () => {
    const a = { title: "Delivery", body: "We deliver across the city", usageCount: 1 };
    const b = { title: "Hours", body: "Open 9 to 5", usageCount: 9 };
    expect(splitSaved([b, a], "Do you deliver across the city?").fit.map((s) => s.title)).toEqual(["Delivery"]);
  });
});

describe("age", () => {
  it("is short words", () => {
    expect(ageOf("2026-12-01T10:00:00Z", Date.parse("2026-12-01T10:30:00Z"))).toMatch(/30/);
  });
});

describe("which comments need no second check call", () => {
  const sent = ["facebook:a", "facebook:b", "facebook:c"];
  it("settles all of them when the run finished, except one turned away because another check was running", () => {
    const run = { outcomes: [{ channel: "facebook" as const, commentKey: "a", result: "ready" as const }, { channel: "facebook" as const, commentKey: "b", result: "skipped" as const, skipped: "not_checked" }] };
    expect(settledKeys(run, sent)).toEqual(["facebook:a", "facebook:c"]);
  });
  it("settles only what a stopped run got to", () => {
    const run = { stopped: "no_peaks" as const, outcomes: [{ channel: "facebook" as const, commentKey: "a", result: "none" as const }] };
    expect(settledKeys(run, sent)).toEqual(["facebook:a"]);
  });
});
