import { describe, expect, it } from "vitest";
import { chipCount, filterOf, fromLinkedIn, fromMeta, fromX, visibleComments, type CommentRow, type SourceState } from "./content-comments";

const row = (channel: CommentRow["channel"], id: string, open: boolean, at: string): CommentRow => ({ key: `${channel}:${id}`, channel, id, author: "A", text: "t", on: "p", at, open, target: {} });

describe("content comments queue", () => {
  it("shows ? for a channel that failed, never 0", () => {
    const sources: SourceState[] = [
      { channel: "linkedin", status: "ok", rows: [row("linkedin", "1", true, "2026-12-01")] },
      { channel: "x", status: "error", rows: [] },
    ];
    expect(chipCount(sources, "linkedin")).toBe("1");
    expect(chipCount(sources, "x")).toBe("?");
    expect(chipCount(sources, "all")).toBe("?");
  });
  it("shows a pause while a source loads", () => {
    expect(chipCount([{ channel: "x", status: "loading", rows: [] }], "all")).toBe("…");
  });
  it("lists open comments first, newest first", () => {
    const sources: SourceState[] = [{ channel: "facebook", status: "ok", rows: [row("facebook", "a", false, "2026-12-04"), row("facebook", "b", true, "2026-12-01"), row("facebook", "c", true, "2026-12-03")] }];
    expect(visibleComments(sources, "all").map((r) => r.id)).toEqual(["c", "b", "a"]);
  });
  it("filters by channel and ignores an unknown filter", () => {
    const sources: SourceState[] = [
      { channel: "linkedin", status: "ok", rows: [row("linkedin", "1", true, "2026-12-01")] },
      { channel: "x", status: "ok", rows: [row("x", "2", true, "2026-12-02")] },
    ];
    expect(visibleComments(sources, filterOf("x")).map((r) => r.id)).toEqual(["2"]);
    expect(filterOf("nonsense")).toBe("all");
  });
  it("normalises each channel's rows", () => {
    const li = fromLinkedIn({ id: "i", kind: "comment", interactionUrn: "u", parentPostUrn: "p", status: "needs_reply", redacted: true, receivedAt: "2026-12-01" } as never);
    expect(li?.open).toBe(true);
    expect(li?.text).toContain("no longer kept");
    expect(fromLinkedIn({ kind: "reaction" } as never)).toBeNull();
    expect(fromX({ id: "m", externalId: "9", author: { name: null, handle: "h" }, text: "hi", readAt: null, mentionedAt: "2026-12-01" } as never).author).toBe("@h");
    const m = fromMeta("facebook", "o", "p", "First line\nsecond", { id: "c", text: "x", createdTime: "2026-12-01", isHidden: false, replies: [{} as never] } as never);
    expect(m.on).toBe("First line");
    expect(m.open).toBe(false);
  });
});
