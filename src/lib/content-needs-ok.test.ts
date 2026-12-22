import { describe, expect, it } from "vitest";
import type { InfiniteData } from "@tanstack/react-query";
import type { NeedsOkQueue } from "@/hooks/use-needs-ok";
import { approvedMessage, calendarPostHref, approveBlock, autoWriteSummary, channelChips, dropRow, editInCreate, effectiveAt, errorWords, goesOutLine, patchChannel, patchRow, queueRows, rowsForChannel, timeProblem, undoWindowOpen, whenLabel } from "./content-needs-ok";
import { channel, queue, row } from "./content-needs-ok.fixtures";

const ZONE = "Asia/Kolkata";
const NOW = new Date("2099-12-01T06:30:00.000Z"); // 12:00 pm in Kolkata

describe("times on the business's clock", () => {
  it("says Today, Tomorrow, then the weekday and date, in the zone", () => {
    expect(whenLabel("2099-12-01T13:30:00.000Z", ZONE, NOW)).toBe("Today, 7:00 pm");
    expect(whenLabel("2099-12-02T05:30:00.000Z", ZONE, NOW)).toBe("Tomorrow, 11:00 am");
    expect(whenLabel("2099-12-04T12:30:00.000Z", ZONE, NOW)).toBe("Fri 4 Dec, 6:00 pm");
    // 22:00 UTC on the 1st is already the 2nd in Kolkata
    expect(whenLabel("2099-12-01T22:00:00.000Z", ZONE, NOW)).toMatch(/^Tomorrow/);
    expect(whenLabel(null, ZONE, NOW)).toBe("");
  });
  it("names a row whose time passed instead of showing the old time", () => {
    expect(goesOutLine(row({ id: "a", title: "A", timePassed: true }), ZONE, NOW)).toBe("Time passed, pick a new one");
    expect(goesOutLine(row({ id: "a", title: "A", goesOutAt: null }), ZONE, NOW)).toBe("No time yet");
  });
});

describe("a passed time", () => {
  const past = channel({ channel: "instagram", name: "Instagram", at: "2099-11-30T00:00:00.000Z", suggestedAt: "2099-12-02T05:30:00.000Z" });
  it("falls back to the suggested time, and to nothing when there is none", () => {
    expect(effectiveAt(past, NOW)).toBe("2099-12-02T05:30:00.000Z");
    expect(effectiveAt({ at: "2099-11-30T00:00:00.000Z", suggestedAt: null }, NOW)).toBeNull();
  });
  it("blocks Approve with words when nothing is chosen or a time has no way forward", () => {
    expect(approveBlock(row({ id: "a", title: "A" }), NOW)).toBeNull();
    expect(approveBlock(row({ id: "a", title: "A", channels: [channel({ channel: "x", name: "X", chosen: false })] }), NOW)).toMatch(/Tick Post here/);
    expect(approveBlock(row({ id: "a", title: "A", channels: [channel({ channel: "x", name: "X", at: "2099-11-30T00:00:00.000Z" })] }), NOW)).toMatch(/time has passed/);
  });
});

describe("changing a time", () => {
  it("refuses a past time and one after the useful day, before the api is asked", () => {
    expect(timeProblem("2099-11-30T10:00", ZONE, null, NOW)).toMatch(/already passed/);
    const until = "2099-12-24T18:29:59.000Z"; // end of 24 Dec in Kolkata
    expect(timeProblem("2099-12-25T10:00", ZONE, until, NOW)).toMatch(/after Thu 24 Dec/);
    expect(timeProblem("2099-12-24T23:00", ZONE, until, NOW)).toBeNull();
    expect(timeProblem("", ZONE, null, NOW)).toBe("Pick a date and time.");
  });
  it("words the api's refusals", () => {
    expect(errorWords({ code: "TIME_PASSED" }, ZONE)).toMatch(/already passed/);
    expect(errorWords({ code: "AFTER_USEFUL_UNTIL", details: { usefulUntil: "2099-12-24T18:29:59.000Z" } }, ZONE)).toMatch(/Thu 24 Dec/);
    expect(errorWords({ code: "SELF_APPROVAL" }, ZONE)).toMatch(/owner or admin/);
    expect(errorWords({ code: "ALREADY_SENT" }, ZONE)).toMatch(/Calendar/);
    expect(errorWords({ code: "X", message: "HTTP 500" }, ZONE)).toBe("That didn't work. Try again.");
  });
});

describe("the list", () => {
  const a = row({ id: "a", title: "A", channels: [channel({ channel: "instagram", name: "Instagram" }), channel({ channel: "facebook", name: "Facebook" })] });
  const b = row({ id: "b", title: "B", channels: [channel({ channel: "linkedin", name: "LinkedIn" }), channel({ channel: "x", name: "X", chosen: false })] });
  it("has All plus a chip for each channel a row will go out on, counted", () => {
    const chips = channelChips([a, b], 2, false);
    expect(chips.map((c) => [c.key, c.count])).toEqual([["all", 2], ["instagram", 1], ["facebook", 1], ["linkedin", 1]]);
    expect(channelChips([a], 5, true).find((c) => c.key === "instagram")?.count).toBe("1+");
  });
  it("filters by channel and merges pages without repeating a row", () => {
    expect(rowsForChannel([a, b], "linkedin").map((r) => r.id)).toEqual(["b"]);
    expect(rowsForChannel([a, b], "x")).toEqual([]);
    expect(queueRows([queue([a, b]), queue([b])]).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("cache edits", () => {
  const data = { pages: [queue([row({ id: "a", title: "A" }), row({ id: "b", title: "B" })])], pageParams: [null] } as InfiniteData<NeedsOkQueue, string | null>;
  it("takes a decided row off and moves the count to the tile it went to", () => {
    const next = dropRow(data, { kind: "batch", id: "a" }, "scheduled", 2)!;
    expect(next.pages[0]!.items.map((r) => r.id)).toEqual(["b"]);
    expect(next.pages[0]!.total).toBe(1);
    expect(next.pages[0]!.elsewhere.scheduled).toBe(11);
    expect(dropRow(data, { kind: "batch", id: "a" }, "removed")!.pages[0]!.removed).toBe(1);
    expect(dropRow(data, { kind: "batch", id: "zzz" })).toBe(data);
  });
  it("edits a channel in place and replaces a row", () => {
    const r = data.pages[0]!.items[0]!;
    const edited = patchChannel(r, "instagram", { at: "2099-12-05T05:00:00.000Z" });
    expect(edited.channels[0]!.at).toBe("2099-12-05T05:00:00.000Z");
    expect(edited.timePassed).toBe(false);
    expect(patchRow(data, edited)!.pages[0]!.items[0]).toBe(edited);
  });
});

describe("the Automatic writing summary", () => {
  it("names the modes per connected channel", () => {
    const s = autoWriteSummary([
      { channel: "instagram", name: "Instagram", connected: true, mode: "ask", canSelf: true },
      { channel: "facebook", name: "Facebook", connected: true, mode: "ask", canSelf: true },
      { channel: "x", name: "X", connected: true, mode: "off", canSelf: true },
      { channel: "tiktok", name: "TikTok", connected: false, mode: "ask", canSelf: true },
    ]);
    expect(s).toBe("Ask me first on Instagram and Facebook · Off on X");
  });
  it("skips a mode it does not know, and falls back to the Settings line", () => {
    expect(autoWriteSummary([{ channel: "x", name: "X", connected: true, mode: "weird" as never, canSelf: true }])).toBe("Choose in Settings › Autonomy");
  });
  it("never fails when the api has no per-channel modes yet", () => {
    expect(autoWriteSummary(undefined)).toBe("Choose in Settings › Autonomy");
    expect(autoWriteSummary([])).toBe("No channel is connected yet");
  });
});

describe("a channel with no time at all", () => {
  it("asks for a time by name, and keeps 'a time has passed' for a time that did", () => {
    const unset = row({ id: "a", title: "A", channels: [channel({ channel: "x", name: "X", at: null })] });
    expect(approveBlock(unset, NOW)).toBe("Pick a time for X.");
  });
});

describe("an approve that scheduled nothing", () => {
  it("says nothing was scheduled, then each reason", () => {
    expect(approvedMessage(0, [{ channel: "x", reason: "X is not connected." }, { channel: "tiktok", reason: "TikTok needs a video." }])).toBe("Nothing was scheduled. X is not connected. TikTok needs a video.");
    expect(approvedMessage(0, undefined)).toMatch(/^Nothing was scheduled\./);
    expect(approvedMessage(0, [])).not.toMatch(/0 post/);
  });
});

describe("the Automatic writing summary when connections could not be read", () => {
  it("says so, and never that no channel is connected", () => {
    const rows = [
      { channel: "instagram", name: "Instagram", connected: false, mode: "ask" as const, canSelf: true, connectionUnknown: true },
      { channel: "x", name: "X", connected: false, mode: "off" as const, canSelf: true, connectionUnknown: true },
    ];
    expect(autoWriteSummary(rows)).toBe("Could not check which channels are connected");
    expect(autoWriteSummary(rows)).not.toContain("No channel");
  });
});

describe("Edit in Create", () => {
  it("opens a batch's own draft, and says honestly where the other kinds are", () => {
    expect(editInCreate({ kind: "batch", id: "b1" })).toMatchObject({ href: "/dashboard/content/create?batch=b1", label: "Edit in Create", note: null });
    const news = editInCreate({ kind: "news", id: "n1" });
    expect(news.href).toBe("/dashboard/content/create");
    expect(news.label).toBe("Open Create");
    expect(news.note).toBeTruthy();
    expect(editInCreate({ kind: "draft", id: "d1" }).note).toMatch(/drafts/);
  });
});

describe("the approve's undo window", () => {
  const now = Date.parse("2026-12-03T10:00:00.000Z");
  it("is open only while undoUntil is still ahead", () => {
    expect(undoWindowOpen("2026-12-03T10:00:15.000Z", now)).toBe(true);
    expect(undoWindowOpen("2026-12-03T10:00:00.000Z", now)).toBe(false); // a newsletter batch: undoUntil = now
    expect(undoWindowOpen("2026-12-03T09:59:59.000Z", now)).toBe(false);
  });
  it("is closed when the answer has no usable time", () => {
    expect(undoWindowOpen(undefined, now)).toBe(false);
    expect(undoWindowOpen(null, now)).toBe(false);
    expect(undoWindowOpen("x", now)).toBe(false);
  });
});

describe("a restore that is too late", () => {
  it("says the api's own reason (a news story past its week), else the 30 days", () => {
    expect(errorWords({ code: "TOO_LATE", message: "This story is more than a week old, so it can't come back." }, "Asia/Kolkata")).toBe("This story is more than a week old, so it can't come back.");
    expect(errorWords({ code: "TOO_LATE", message: "HTTP 409" }, "Asia/Kolkata")).toBe("The 30 days are over, so this can't be restored any more.");
    expect(errorWords({ code: "TOO_LATE" }, "Asia/Kolkata")).toBe("The 30 days are over, so this can't be restored any more.");
  });
});

describe("what an approve says", () => {
  it("counts what went to Calendar and names each channel that did not, in the api's words", () => {
    expect(approvedMessage(1, undefined)).toBe("1 post scheduled. It is on Calendar now.");
    expect(approvedMessage(2, [])).toBe("2 posts scheduled. They are on Calendar now.");
    expect(approvedMessage(1, [{ channel: "x", reason: "X is not connected, so it will not be published." }])).toBe("1 post scheduled. It is on Calendar now. Not scheduled: X is not connected, so it will not be published.");
  });
});

describe("calendarPostHref (the approve toast's link)", () => {
  const at = "2026-12-20T20:00:00.000Z"; // the 21st in Mumbai, the 20th in New York
  it("names the post and its day in the BUSINESS's zone, never the browser's", () => {
    expect(calendarPostHref([{ itemId: "i1", at }], "Asia/Kolkata")).toBe("/dashboard/calendar?post=i1&date=2026-12-21");
    expect(calendarPostHref([{ itemId: "i1", at }], "America/New_York")).toBe("/dashboard/calendar?post=i1&date=2026-12-20");
  });
  it("skips the newsletter's LinkedIn job (not a Calendar item) and makes no link when nothing is on the Calendar", () => {
    expect(calendarPostHref([{ itemId: "batch", at, onCalendar: false }, { itemId: "i2", at }], "UTC")).toBe("/dashboard/calendar?post=i2&date=2026-12-20");
    expect(calendarPostHref([{ itemId: "batch", at, onCalendar: false }], "UTC")).toBeNull();
    expect(calendarPostHref([], "UTC")).toBeNull();
  });
});
