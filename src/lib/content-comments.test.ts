import { describe, expect, it } from "vitest";
import { chipCount, filterOf, fromLinkedIn, fromMeta, fromX, MODERATION_PERMISSION, addReplies, dropRow, setRowAnswered, setRowHidden, visibleComments, type CommentRow, type SourceState } from "./content-comments";

const row = (channel: CommentRow["channel"], id: string, open: boolean, at: string): CommentRow => ({ key: `${channel}:${id}`, channel, id, author: "A", text: "t", on: "p", at, open, category: null, target: {} });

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
    const m = fromMeta("facebook", "o", "p", "First line\nsecond", { id: "c", text: "x", createdTime: "2026-12-01", isHidden: false, replies: [{ id: "r", text: "y", createdTime: "2026-12-02", isHidden: false, canHide: true, canRemove: true, replies: [] }] } as never)[0]!;
    expect(m.on).toBe("First line");
    expect(m.open).toBe(false);
  });

  describe("category chips", () => {
    const cat = (channel: CommentRow["channel"], id: string, open: boolean, category: CommentRow["category"]): CommentRow => ({ ...row(channel, id, open, "2026-12-01"), category });
    const sources: SourceState[] = [
      { channel: "linkedin", status: "ok", rows: [cat("linkedin", "1", true, "buying"), cat("linkedin", "2", true, null), cat("linkedin", "3", false, "buying")] },
      { channel: "instagram", status: "ok", rows: [cat("instagram", "4", true, "complaint"), cat("instagram", "5", true, "buying")] },
    ];
    it("counts the open comments of a category across channels", () => {
      expect(chipCount(sources, "buying")).toBe("2");
      expect(chipCount(sources, "complaint")).toBe("1");
      expect(chipCount(sources, "all")).toBe("4");
    });
    it("lists only that category, from every channel, and reads it from the address", () => {
      expect(visibleComments(sources, filterOf("buying")).map((r) => r.id).sort()).toEqual(["1", "3", "5"]);
      expect(visibleComments(sources, filterOf("complaint")).map((r) => r.id)).toEqual(["4"]);
      expect(filterOf("complaint")).toBe("complaint");
    });
    it("shows ? on a category chip while any channel failed, never a count that hides its comments", () => {
      const withFailure: SourceState[] = [...sources, { channel: "x", status: "error", rows: [] }];
      expect(chipCount(withFailure, "buying")).toBe("?");
      expect(chipCount(withFailure, "complaint")).toBe("?");
    });
    it("labels each channel's rows from their words, and an X mention called negative is a complaint", () => {
      expect(fromX({ id: "m", externalId: "9", author: { name: "A", handle: "h" }, text: "lovely", sentiment: "negative", readAt: null, mentionedAt: "2026-12-01" } as never).category).toBe("complaint");
      expect(fromMeta("instagram", "o", "p", "t", { id: "c", text: "How much is the hamper?", createdTime: "2026-12-01", isHidden: false, replies: [] } as never)[0]!.category).toBe("buying");
      expect(fromLinkedIn({ id: "i", kind: "comment", interactionUrn: "u", parentPostUrn: "p", status: "new", redacted: false, text: "My jar arrived broken", receivedAt: "2026-12-01" } as never)?.category).toBe("complaint");
      expect(fromLinkedIn({ id: "i", kind: "comment", interactionUrn: "u", parentPostUrn: "p", status: "new", redacted: true, receivedAt: "2026-12-01" } as never)?.category).toBeNull();
    });
  });
});

describe("moderation helpers", () => {
  it("carries what Meta allows into the row", () => {
    const m = fromMeta("instagram", "o", "p", "x", { id: "c", text: "x", createdTime: "2026-12-01", isHidden: true, canHide: false, canRemove: true, replies: [] } as never)[0]!;
    expect(m.hidden).toBe(true);
    expect(m.canHide).toBe(true); // an already hidden comment can always be brought back
    expect(m.canRemove).toBe(true);
  });
  it("hides one row at once and takes it off the needs-a-reply list", () => {
    const rows = [row("facebook", "a", true, "2026-12-01"), row("facebook", "b", true, "2026-12-02")];
    const next = setRowHidden(rows, "a", true);
    expect(next[0]).toMatchObject({ hidden: true, open: false });
    expect(next[1]).toBe(rows[1]);
    expect(setRowHidden(next, "a", false)[0]!.hidden).toBe(false);
  });
  it("drops a deleted row", () => {
    expect(dropRow([row("facebook", "a", true, "x"), row("facebook", "b", true, "x")], "a").map((r) => r.id)).toEqual(["b"]);
  });
  it("names each app's permission", () => {
    expect(MODERATION_PERMISSION).toEqual({ facebook: "pages_manage_engagement", instagram: "instagram_manage_comments" });
  });
});

describe("replies are rows too", () => {
  const top = { id: "c", authorName: "Asha", text: "x", createdTime: "2026-12-01", isHidden: false, canHide: true, canRemove: true, replyCount: 0, repliesCursor: "next", replies: [{ id: "r", authorName: "Ben", text: "y", createdTime: "2026-12-02", isHidden: false, canHide: true, canRemove: false, replies: [], repliesCursor: null }] };
  it("gives each reply its own row, with its parent, that never needs a reply", () => {
    const rows = fromMeta("facebook", "o", "p", "Post", top as never, "My Page");
    expect(rows.map((r) => r.id)).toEqual(["c", "r"]);
    expect(rows[1]).toMatchObject({ parentId: "c", open: false, ownerLabel: "My Page", canRemove: false });
    expect(rows[0]).toMatchObject({ replyCount: 1, repliesCursor: "next", open: false });
  });
  it("un-hiding a comment gives back exactly the state it had", () => {
    const [unanswered] = fromMeta("facebook", "o", "p", "Post", { ...top, replies: [] } as never);
    const hidden = setRowHidden([unanswered!], "c", true);
    expect(hidden[0]).toMatchObject({ hidden: true, open: false });
    expect(setRowHidden(hidden, "c", false)[0]).toMatchObject({ hidden: false, open: true });
  });
  it("deleting a comment takes its replies with it", () => {
    expect(dropRow(fromMeta("facebook", "o", "p", "Post", top as never), "c")).toEqual([]);
  });
  it("adds the next replies under a comment and moves its cursor", () => {
    const rows = fromMeta("facebook", "o", "p", "Post", top as never);
    const more = fromMeta("facebook", "o", "p", "Post", { ...top, id: "r2", replies: [] } as never).slice(0, 1).map((r) => ({ ...r, parentId: "c" }));
    const next = addReplies(rows, "c", [...more, rows[1]!], null);
    expect(next.map((r) => r.id)).toEqual(["c", "r", "r2"]);
    expect(next[0]!.repliesCursor).toBeNull();
  });
});

describe("answering a comment", () => {
  it("takes it off the needs-a-reply list and counts the reply, without touching other rows", () => {
    const [c] = fromMeta("facebook", "o", "p", "Post", { id: "c", text: "x", createdTime: "2026-12-01", isHidden: false, replies: [] } as never);
    const rows = [c!, row("facebook", "z", true, "2026-12-01")];
    const next = setRowAnswered(rows, "c");
    expect(next[0]).toMatchObject({ open: false, replyCount: 1 });
    expect(next[1]).toBe(rows[1]);
  });
});

describe("an expired login", () => {
  it("is recognised by the api's NEEDS_REAUTH code only", async () => {
    const { needsReauth } = await import("./content-comments");
    const { ApiError } = await import("@/lib/api");
    expect(needsReauth(new ApiError("NEEDS_REAUTH", "x", 409))).toBe(true);
    expect(needsReauth(new ApiError("META_UNAVAILABLE", "x", 502))).toBe(false);
    expect(needsReauth(new Error("NEEDS_REAUTH"))).toBe(false);
  });
  it("names the channel and returns to the page it came from", async () => {
    const { reauthNotice } = await import("./content-comments");
    const n = reauthNotice("instagram", "Instagram", "/dashboard/content/results");
    expect(n.title).toBe("Your Instagram login has expired");
    expect(n.label).toBe("Reconnect Instagram");
    expect(decodeURIComponent(n.href)).toBe("/dashboard/integrations?returnTo=/dashboard/content/results&returnFor=instagram");
  });
});
