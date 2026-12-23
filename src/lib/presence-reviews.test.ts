import { describe, expect, it } from "vitest";
import { autoReplyView, groupCounts, groupHeading, headingFor, heldWords, modeAllowed, modeSummary, similarLine, similarShowLabel, supportLine, triagePills, writtenPriceLine, type QueueReview } from "./presence-reviews";

const rv = (over: Partial<QueueReview["review"]> = {}) => ({ review: { rating: 5, ...over } }) as Pick<QueueReview, "review">;

describe("groups", () => {
  it("names each group and folds the replied count into its header", () => {
    expect(groupHeading("careful", 3)).toBe("Needs a careful reply");
    expect(groupHeading("quick", 3)).toBe("Quick thank-yous");
    expect(groupHeading("replied", 12)).toBe("Replied (12)");
  });
  it("puts a header only over the first row of a group", () => {
    const items = [{ group: "careful" }, { group: "careful" }, { group: "quick" }, { group: "replied" }] as Array<Pick<QueueReview, "group">>;
    const counts = groupCounts(items);
    expect([0, 1, 2, 3].map((i) => headingFor(items, i, counts))).toEqual(["Needs a careful reply", null, "Quick thank-yous", "Replied (1)"]);
  });
});

describe("triage pills", () => {
  it("says nothing for a plain thank-you", () => expect(triagePills(rv({ triage: { kind: "thanks", orderIssue: false, sensitive: false, topics: [] } }))).toEqual([]));
  it("names a complaint, the order and a sensitive subject", () => {
    const pills = triagePills(rv({ triage: { kind: "complaint", orderIssue: true, sensitive: true, topics: [] }, order: { orderId: "o", number: "1482" } }));
    expect(pills.map((p) => p.text)).toEqual(["Complaint", "Order #1482", "Sensitive: read it yourself"]);
  });
  it("an order issue with no matched order still says so", () => expect(triagePills(rv({ triage: { kind: "other", orderIssue: true, sensitive: false, topics: [] } }))[0]?.text).toBe("About an order"));
  it("shows likely spam", () => expect(triagePills(rv({ spam: { markedAt: "x" } }))[0]?.text).toBe("Likely spam"));
});

describe("the thank-you note", () => {
  const NOW = Date.parse("2026-12-19T10:00:00Z");
  const at = (minsAgo: number) => new Date(NOW - minsAgo * 60_000).toISOString();
  it("shows every state a person could act on, and nothing for a skipped one", () => {
    expect(autoReplyView(undefined, NOW, undefined)).toBe("none");
    expect(autoReplyView({ state: "skipped", source: "saved" }, NOW, undefined)).toBe("none");
    // a dropped thank-you that was paid for says so, even after a person replied
    expect(autoReplyView({ state: "skipped", source: "written", peaks: 5, text: "x", heldReason: "answered_elsewhere" }, NOW, "Mine")).toBe("dropped");
    expect(autoReplyView({ state: "ready", source: "written", text: "x" }, NOW, undefined)).toBe("ready");
    expect(autoReplyView({ state: "held", source: "written", heldReason: "has_link" }, NOW, undefined)).toBe("held");
    expect(autoReplyView({ state: "held", source: "written", heldReason: "unconfirmed", text: "x" }, NOW, undefined)).toBe("unconfirmed");
    expect(autoReplyView({ state: "sent", source: "written", text: "x" }, NOW, "x")).toBe("sent");
  });
  it("a claim is writing for 15 minutes and stalled after, never hidden", () => {
    expect(autoReplyView({ state: "held", source: "written", heldReason: "working", at: at(5) }, NOW, undefined)).toBe("writing");
    expect(autoReplyView({ state: "held", source: "written", heldReason: "working", at: at(20) }, NOW, undefined)).toBe("stalled");
    expect(autoReplyView({ state: "held", source: "written", heldReason: "working" }, NOW, undefined)).toBe("stalled");
  });
  it("a waiting thank-you is moot once a reply is live", () => {
    expect(autoReplyView({ state: "ready", source: "written", text: "x" }, NOW, "Thanks")).toBe("none");
    expect(autoReplyView({ state: "held", source: "written", heldReason: "working", at: at(1) }, NOW, "Thanks")).toBe("none");
  });
});

describe("lines", () => {
  it("Support link says the status is shared", () => expect(supportLine("queued")).toBe("Linked to Support · same status (waiting)"));
  it("similar line is quiet at zero", () => {
    expect(similarLine(null)).toBeNull();
    expect(similarLine({ topic: "t", count: 0, ids: [] })).toBeNull();
    expect(similarLine({ topic: "delivery", count: 1, ids: [] })).toBe("You answered a similar delivery review once this month.");
    expect(similarLine({ topic: "delivery", count: 2, ids: [] })).toBe("You answered a similar delivery review twice this month.");
    expect(similarLine({ topic: "packaging", count: 4, ids: [] })).toBe("You answered a similar packaging review 4 times this month.");
    expect(similarLine({ topic: " ", count: 2, ids: [] })).toBe("You answered a similar review twice this month.");
  });
  it("says late-delivery only for a delivery topic whose own review speaks of lateness", () => {
    const sim = { topic: "delivery", count: 2, ids: [] };
    expect(similarLine(sim, "Delivery took 9 days, so late")).toBe("You answered a similar late-delivery review twice this month.");
    expect(similarLine(sim, "The courier was lovely")).toBe("You answered a similar delivery review twice this month.");
    expect(similarLine({ ...sim, topic: "packaging" }, "so late")).toBe("You answered a similar packaging review twice this month.");
    expect(similarLine(sim)).toBe("You answered a similar delivery review twice this month.");
  });
  it("Show the N says the count it can open, and nothing when the api sent no ids", () => {
    expect(similarShowLabel({ topic: "delivery", count: 2, ids: ["a", "b"] })).toEqual({ label: "Show the 2", ids: ["a", "b"] });
    expect(similarShowLabel({ topic: "delivery", count: 9, ids: ["a", "b", "c", "d", "e"] })?.label).toBe("Show the latest 5");
    expect(similarShowLabel({ topic: "delivery", count: 2, ids: [] })).toBeNull();
    expect(similarShowLabel(null)).toBeNull();
  });
  it("every hold reason has words and an unknown one does not invent a cause", () => {
    for (const r of ["has_phone", "has_link", "has_email", "has_personal_detail", "offer", "promise", "too_long", "not_specific", "repeats_opening", "missing_detail", "reply_rejected", "send_failed"]) expect(heldWords(r)).not.toMatch(/read it first/);
    expect(heldWords("something_new")).toBe("Peakhour held it for you to read first.");
    expect(heldWords("unverified")).toMatch(/Check it where the review is before sending it again/);
  });
});

describe("autonomy", () => {
  it("offers each role only what the api allows", () => {
    const a = (over: Partial<Parameters<typeof modeAllowed>[1]> = {}) => ({ canChoose: false, canEdit: true, writtenPeaks: 5, source: "written" as const, ...over });
    expect(modeAllowed("off", a())).toBe(true);
    expect(modeAllowed("ask", a())).toBe(false);
    expect(modeAllowed("auto", a())).toBe(false);
    expect(modeAllowed("auto", a({ canChoose: true }))).toBe(true);
    // a viewer is offered nothing, not even Off
    expect(modeAllowed("off", a({ canEdit: false }))).toBe(false);
    // a written source with no price cannot be switched on, a saved one can
    expect(modeAllowed("ask", a({ canChoose: true, writtenPeaks: null }))).toBe(false);
    expect(modeAllowed("ask", a({ canChoose: true, writtenPeaks: null, source: "saved" }))).toBe(true);
    expect(modeAllowed("off", a({ writtenPeaks: null }))).toBe(true);
  });
  it("the price is the rate card's, shown to the nearest 5, and no price says so", () => {
    expect(writtenPriceLine(5)).toBe("5 Peaks for each reply it writes.");
    // Peaks are shown to the nearest 5, whatever the card holds
    expect(writtenPriceLine(12)).toBe("10 Peaks for each reply it writes.");
    expect(writtenPriceLine(7.5)).toBe("10 Peaks for each reply it writes.");
    expect(writtenPriceLine(1250)).toBe("1,250 Peaks for each reply it writes.");
    expect(writtenPriceLine(null)).toMatch(/not available/);
    expect(writtenPriceLine(0)).toBe("Free.");
    expect(modeSummary("ask", "written", 0)).toMatch(/\(free\)/);
    expect(writtenPriceLine(5)).not.toMatch(/[₹£$]/);
  });
  it("the summary says what will happen and what it costs", () => {
    expect(modeSummary("off", "written", 5)).toMatch(/^Off/);
    expect(modeSummary("ask", "saved", 5)).toMatch(/free/);
    expect(modeSummary("auto", "written", 5)).toMatch(/5 Peaks each/);
    expect(modeSummary("auto", "written", 5)).toMatch(/work log/);
  });
});
