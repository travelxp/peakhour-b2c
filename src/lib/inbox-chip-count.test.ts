import { describe, expect, it } from "vitest";
import { needsYouChipCount, needsYouTabCount } from "@/lib/inbox-chip-count";

describe("the Inbox's Needs you count", () => {
  const base = { chipKey: "needs_you", hidden: false, alsoInbox: 4, complete: true, rowCount: 7 };
  it("is the answer's count when it has one, else the rows once every page is in, else nothing", () => {
    expect(needsYouChipCount(base)).toBe(4);
    expect(needsYouChipCount({ ...base, alsoInbox: null })).toBe(7);
    expect(needsYouChipCount({ ...base, alsoInbox: null, complete: false })).toBeNull();
    expect(needsYouChipCount({ ...base, chipKey: "all" })).toBe(7);
  });
  it("★A HIDDEN INBOX QUEUE HAS NO COUNT, whatever number the answer still carries (a person who does not look after Support)", () => {
    expect(needsYouChipCount({ ...base, hidden: true })).toBeNull();
    expect(needsYouTabCount({ chipKey: "needs_you", chipCount: null, hidden: true, alsoInbox: 4 })).toBeNull();
    expect(needsYouTabCount({ chipKey: "all", chipCount: 7, hidden: true, alsoInbox: 4 })).toBeNull();
    expect(needsYouTabCount({ chipKey: "all", chipCount: 7, hidden: false, alsoInbox: 4 })).toBe(4);
  });
});
