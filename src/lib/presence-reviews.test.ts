import { describe, expect, it } from "vitest";
import { groupCounts, groupHeading, headingFor, heldWords, modeAllowed, modeSummary, similarLine, supportLine, triagePills, writtenPriceLine, type QueueReview } from "./presence-reviews";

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

describe("lines", () => {
  it("Support link says the status is shared", () => expect(supportLine("queued")).toBe("Linked to Support · same status (waiting)"));
  it("similar line is quiet at zero", () => {
    expect(similarLine(null)).toBeNull();
    expect(similarLine({ topic: "t", count: 0, ids: [] })).toBeNull();
    expect(similarLine({ topic: "t", count: 1, ids: [] })).toBe("You answered 1 similar review this month.");
    expect(similarLine({ topic: "t", count: 4, ids: [] })).toBe("You answered 4 similar reviews this month.");
  });
  it("every hold reason has words and an unknown one does not invent a cause", () => {
    for (const r of ["has_phone", "has_link", "has_email", "has_personal_detail", "offer", "promise", "too_long", "not_specific", "repeats_opening", "missing_detail", "reply_rejected", "send_failed"]) expect(heldWords(r)).not.toMatch(/read it first/);
    expect(heldWords("something_new")).toBe("Peakhour held it for you to read first.");
  });
});

describe("autonomy", () => {
  it("only an owner or admin may pick anything but Off", () => {
    expect(modeAllowed("off", false)).toBe(true);
    expect(modeAllowed("ask", false)).toBe(false);
    expect(modeAllowed("auto", false)).toBe(false);
    expect(modeAllowed("auto", true)).toBe(true);
  });
  it("the price is the rate card's, in Peaks to the nearest 5, and no price says so", () => {
    expect(writtenPriceLine(5)).toBe("5 Peaks for each reply it writes.");
    expect(writtenPriceLine(12)).toBe("10 Peaks for each reply it writes.");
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
