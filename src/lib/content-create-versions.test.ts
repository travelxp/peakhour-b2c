import { describe, expect, it } from "vitest";
import {
  defaultTime,
  hasOwnEdits,
  isLocked,
  isStale,
  originalChannel,
  originalHash,
  popFootnote,
  xPriceKnown,
  articleHtml,
  blogChannelEntry,
  blogProblems,
  popTitle,
  resultLine,
  scheduleCount,
  schedulable,
  timeProblem,
  timeToUtc,
  toLocalInput,
  toPageVersions,
  versionChannel,
  versionKeyOfChannel,
  versionProblems, mergeArticle } from "./content-create-versions";
import type { CreateVersionDto } from "@/lib/api/content-create";

const dto = (over: Partial<CreateVersionDto> = {}): CreateVersionDto => ({
  platform: "x", original: false, text: "hi", thread: null, whatChanged: null, hashtags: [], firstComment: null, mediaUrls: [], state: "draft",
  writtenFromHash: null, edited: false, scheduledItemId: null, scheduledAt: null, failReason: null, blog: null, ...over,
});

describe("which channel the original goes to", () => {
  it("is the first connected one in page order, and none when nothing is connected", () => {
    expect(originalChannel(["x", "facebook", "linkedin"])).toBe("linkedin");
    expect(originalChannel(["x", "facebook"])).toBe("facebook");
    // a link's ?channel= wins when that channel is connected and Create can send to it; otherwise the page order stands
    expect(originalChannel(["x", "facebook", "linkedin"], "x")).toBe("x");
    expect(originalChannel(["facebook", "linkedin"], "x")).toBe("linkedin");
    expect(originalChannel(["facebook", "linkedin"], "tiktok")).toBe("linkedin");
    expect(originalChannel([])).toBeNull();
  });
});

describe("a version out of date", () => {
  const h1 = originalHash("one");
  const h2 = originalHash("two");
  it("is marked when the original's words changed since it was written, and not when they are the same", () => {
    expect(isStale({ state: "draft", writtenFromHash: h1 }, h2)).toBe(true);
    expect(isStale({ state: "draft", writtenFromHash: h1 }, h1)).toBe(false);
  });
  it("ignores spaces around the original, which is the same words", () => {
    expect(originalHash("  one \n")).toBe(h1);
  });
  it("is never marked for a version with no source, or one that is scheduled or published (those never change)", () => {
    expect(isStale({ state: "draft", writtenFromHash: null }, h2)).toBe(false);
    expect(isStale({ state: "scheduled", writtenFromHash: h1 }, h2)).toBe(false);
    expect(isStale({ state: "published", writtenFromHash: h1 }, h2)).toBe(false);
    expect(isStale({ state: "failed", writtenFromHash: h1 }, h2)).toBe(true);
  });
  it("warns about own edits when the merchant typed in it, saved or not", () => {
    expect(hasOwnEdits({ edited: true, dirty: false })).toBe(true);
    expect(hasOwnEdits({ edited: false, dirty: true })).toBe(true);
    expect(hasOwnEdits({ edited: false, dirty: false })).toBe(false);
  });
});

describe("locked and schedulable", () => {
  it("scheduled and published are locked; a failed one may be sent again", () => {
    expect(isLocked("scheduled")).toBe(true);
    expect(isLocked("published")).toBe(true);
    expect(isLocked("failed")).toBe(false);
    expect(schedulable([{ state: "draft" }, { state: "scheduled" }, { state: "failed" }, { state: "published" }]).map((v) => v.state)).toEqual(["draft", "failed"]);
  });
});

describe("what goes to the scheduler", () => {
  it("sends the X thread as the post followed by its parts, in order, skipping blank lines", () => {
    const [c] = versionChannel("x", { text: " Root ", thread: ["two", "", " three "], mediaUrls: [], firstComment: null }, null);
    expect((c!.payload as { threadParts?: string[] }).threadParts).toEqual(["Root", "two", "three"]);
  });
  it("sends no thread parts for a version with none, and keeps the first comment off X", () => {
    const [x] = versionChannel("x", { text: "a", thread: null, mediaUrls: [], firstComment: "c" }, null);
    expect((x!.payload as { threadParts?: string[] }).threadParts).toBeUndefined();
    expect((x!.payload as { firstComment?: string }).firstComment).toBeUndefined();
  });
  it("names an X thread part over 280, whatever the first post says, and passes a thread whose parts fit", () => {
    const long = "y".repeat(281);
    expect(versionProblems("x", { text: "ok", mediaUrls: [], thread: ["fine", long] }, true)).toEqual(["Thread part 2 is 281 characters. X allows 280."]);
    expect(versionProblems("x", { text: "ok", mediaUrls: [], thread: ["fine", "also fine"] }, true)).toEqual([]);
    expect(versionProblems("linkedin", { text: "ok", mediaUrls: [], thread: [long] }, true)).toEqual([]);
  });
  it("maps the scheduler's LinkedIn key back to the version's channel", () => {
    expect(versionKeyOfChannel("linkedin_org")).toBe("linkedin");
    expect(versionKeyOfChannel("instagram")).toBe("instagram");
  });
  it("stops a version that is empty, too long, or LinkedIn with no author chosen", () => {
    expect(versionProblems("x", { text: "", mediaUrls: [] }, true).length).toBeGreaterThan(0);
    expect(versionProblems("x", { text: "a".repeat(281), mediaUrls: [] }, true).length).toBeGreaterThan(0);
    expect(versionProblems("linkedin", { text: "ok", mediaUrls: [] }, false)).toContain("Choose who LinkedIn posts as.");
    expect(versionProblems("linkedin", { text: "ok", mediaUrls: [] }, true)).toEqual([]);
  });
});

describe("times", () => {
  // 15:20 on 17 Dec in India = 09:50 UTC; the team clock is India time whatever zone this machine is in
  const now = new Date("2026-12-17T09:50:00Z");
  const IST = "Asia/Kolkata";
  it("offers tomorrow 9:00 on the team clock and half an hour more for each further version", () => {
    expect(defaultTime(0, now, IST)).toBe("2026-12-18T09:00");
    expect(defaultTime(2, now, IST)).toBe("2026-12-18T10:00");
  });
  it("pre-fills the channel's own best slot when it is free (TZONE)", () => {
    // Thu 15:20 in India: Thu 18:00 is the next time of the slot
    expect(defaultTime(0, now, IST, { dayOfWeek: 4, hour: 18 })).toBe("2026-12-17T18:00");
  });
  it("a slot another version already holds falls back to tomorrow 9:00, and so does a channel with no best slot", () => {
    expect(defaultTime(0, now, IST, { dayOfWeek: 4, hour: 18 }, new Set(["2026-12-17T18:00"]))).toBe("2026-12-18T09:00");
    expect(defaultTime(0, now, IST, null)).toBe("2026-12-18T09:00");
  });
  it("a slot earlier today has passed: it is next week's", () => {
    expect(defaultTime(0, now, IST, { dayOfWeek: 4, hour: 9 })).toBe("2026-12-24T09:00");
  });
  it("tomorrow is tomorrow on the TEAM's calendar, not the browser's", () => {
    // 23:30 UTC on the 17th is already 05:00 on the 18th in India: tomorrow there is the 19th
    expect(defaultTime(0, new Date("2026-12-17T23:30:00Z"), IST)).toBe("2026-12-19T09:00");
    expect(defaultTime(0, new Date("2026-12-17T23:30:00Z"), "America/Los_Angeles")).toBe("2026-12-18T09:00");
  });
  it("refuses a time that has passed or is empty", () => {
    expect(timeProblem("2026-12-17T10:00", now, IST)).toMatch(/passed/);
    expect(timeProblem("", now, IST)).toMatch(/Pick/);
    expect(timeProblem("2026-12-18T09:00", now, IST)).toBeNull();
    expect(timeToUtc("nonsense", IST)).toBeNull();
  });
  it("saves the instant the person meant on the team clock, whatever zone the browser is in", () => {
    expect(timeToUtc("2026-12-19T09:00", IST)).toBe("2026-12-19T03:30:00.000Z");
    expect(timeToUtc("2026-12-19T09:00", "America/New_York")).toBe("2026-12-19T14:00:00.000Z");
    expect(timeToUtc("2026-07-19T09:00", "America/New_York")).toBe("2026-07-19T13:00:00.000Z");
    expect(timeToUtc("2026-12-19T09:00", "UTC")).toBe("2026-12-19T09:00:00.000Z");
  });
  it("reads a saved instant back onto the team clock, and round-trips", () => {
    expect(toLocalInput(new Date("2026-12-19T03:30:00.000Z"), IST)).toBe("2026-12-19T09:00");
    expect(timeToUtc(toLocalInput(new Date("2026-12-19T03:30:00.000Z"), IST), IST)).toBe("2026-12-19T03:30:00.000Z");
  });
  it("rejects a date that does not exist", () => {
    expect(timeToUtc("2026-02-31T09:00", IST)).toBeNull();
  });
});

describe("the words on the buttons", () => {
  it("counts versions", () => {
    expect(scheduleCount(1)).toBe("Schedule");
    expect(scheduleCount(3)).toBe("Schedule 3");
    expect(popTitle("sch", 1)).toBe("Schedule 1 version?");
    expect(popTitle("pub", 2)).toBe("Publish 2 versions now?");
  });
  it("shows an X price only when there is an X version and the api gave one", () => {
    expect(popFootnote("pub", 280, true)).toContain("280");
    expect(popFootnote("pub", 0, true)).toMatch(/free/);
    // ★never "free" for an X price that is unknown
    expect(popFootnote("pub", null, true)).toMatch(/X price could not be read/);
    expect(popFootnote("pub", null, true)).not.toMatch(/free/);
    expect(popFootnote("sch", undefined, true)).not.toMatch(/free/);
    expect(xPriceKnown(null, true)).toBe(false);
    expect(xPriceKnown(undefined, true)).toBe(false);
    expect(xPriceKnown(0, true)).toBe(true);
    expect(xPriceKnown(null, false)).toBe(true);
    expect(popFootnote("sch", 280, false)).not.toContain("280");
  });
  it("says who took it and who did not, and nothing when nothing happened", () => {
    expect(resultLine([], [])).toBeNull();
    expect(resultLine(["X"], [])).toMatchObject({ tone: "good" });
    expect(resultLine(["X"], ["Instagram"])).toMatchObject({ tone: "info", rest: expect.stringContaining("Instagram did not take it") });
    expect(resultLine([], ["X"])?.bold).toBe("Nothing was published.");
  });
});

describe("reading the api's rows", () => {
  const IST = "Asia/Kolkata";
  const now = new Date(2026, 11, 17, 10, 0);
  it("keeps the time the merchant chose for a channel across a re-read", () => {
    const before = toPageVersions([dto()], now, [], IST);
    const edited = [{ ...before[0]!, time: "2026-12-30T08:00" }];
    expect(toPageVersions([dto()], now, edited, IST)[0]!.time).toBe("2026-12-30T08:00");
  });
  it("★a best time is not handed to a row when ANY row of the batch already holds it (a later row's committed time included)", () => {
    // Thursday 2026-12-17 in India; the best slot is Friday 09:00 India; the LATER row is already scheduled at exactly that instant
    const slot = { dayOfWeek: 5, hour: 9 };
    const held = new Date("2026-12-18T03:30:00Z").toISOString();
    const rows = toPageVersions([dto({ platform: "facebook" }), dto({ platform: "x", state: "scheduled", scheduledItemId: "i1", scheduledAt: held })], now, [], IST, () => slot);
    expect(rows[1]!.time).toBe("2026-12-18T09:00");
    expect(rows[0]!.time).not.toBe("2026-12-18T09:00");
    expect(rows[1]!.timeTouched).toBe(true);
  });
  it("a time kept from before stays touched", () => {
    const before = toPageVersions([dto()], now, [], IST);
    const picked = [{ ...before[0]!, time: "2026-12-30T08:00", timeTouched: true }];
    expect(toPageVersions([dto()], now, picked, IST)[0]!.timeTouched).toBe(true);
    expect(before[0]!.timeTouched).toBeUndefined();
  });
  it("shows a scheduled version at the time it was scheduled for", () => {
    const at = new Date("2026-12-25T04:00:00Z"); // 09:30 on the team clock (India time unless the business has set its own zone)
    expect(toPageVersions([dto({ state: "scheduled", scheduledAt: at.toISOString() })], now, [], IST)[0]!.time).toBe("2026-12-25T09:30");
  });
});

describe("an article is a version", () => {
  const article = { platform: "wordpress", text: "Para one.\n\nPara <two>", blog: { title: "Tea guide", html: "<h2>Steep</h2><p>writer markup</p>", htmlFor: "Para one.\n\nPara <two>" } };
  it("goes to its site's publisher with its title and body markup; the writer's markup stays until the merchant edits the words", () => {
    const [c] = blogChannelEntry(article);
    expect(c).toMatchObject({ channel: "wordpress", payload: { text: "<h2>Steep</h2><p>writer markup</p>", channelOptions: { title: "Tea guide", contentHtml: "<h2>Steep</h2><p>writer markup</p>" } } });
    const [edited] = blogChannelEntry({ ...article, text: "Para one.\n\nPara <two>!" });
    expect(edited!.payload.channelOptions).toMatchObject({ contentHtml: "<p>Para one.</p>\n<p>Para &lt;two&gt;!</p>" });
    expect(articleHtml("a\nb")).toBe("<p>a<br>b</p>");
  });
  it("needs a title and words", () => {
    expect(blogProblems(article)).toEqual([]);
    expect(blogProblems({ ...article, blog: { title: "  ", html: "" } })).toEqual(["Give the article a title."]);
    expect(blogProblems({ ...article, text: " " })).toEqual(["The article has no words."]);
  });
});

describe("an article changed here, after another window saved the draft", () => {
  const dtoOf = (blog: Record<string, unknown>, text = "Words") => dto({ platform: "wordpress", text, blog: blog as CreateVersionDto["blog"] });
  const read = (blog: Record<string, unknown>, text?: string) => toPageVersions([dtoOf(blog, text)], new Date("2026-12-26T00:00:00Z"), [], "Asia/Kolkata")[0]!;
  const start = { title: "Old title", html: "<p>Words</p>", publish: { slug: "old", seoTitle: "old", connectionId: "a", categoryId: 1, category: "One" } };
  it("keeps what was changed here and takes everything else from the newest save", () => {
    const mine = read(start);
    const typed = { ...mine, dirty: true, blog: { ...mine.blog!, title: "Typed here", publish: { ...start.publish, slug: "mine" } } };
    const theirs = read({ ...start, publish: { ...start.publish, seoTitle: "theirs", categoryId: 2, category: "Two" } }, "Their words");
    const merged = mergeArticle(typed, theirs);
    expect(merged.blog!.title).toBe("Typed here");
    expect(merged.blog!.publish).toEqual({ ...start.publish, slug: "mine", seoTitle: "theirs", categoryId: 2, category: "Two" });
    expect(merged.text).toBe("Their words");
  });
  it("a category chosen here brings its whole site choice with it", () => {
    const mine = read(start);
    const chose = { ...mine, dirty: true, blog: { ...mine.blog!, publish: { ...start.publish, categoryId: 3, category: "Three" } } };
    const theirs = read({ ...start, publish: { ...start.publish, connectionId: "b", categoryId: 9, category: "Nine" } });
    expect(mergeArticle(chose, theirs).blog!.publish).toMatchObject({ connectionId: "a", categoryId: 3, category: "Three" });
  });
});

describe("hashtags go out with the words, once", () => {
  it("adds only the tags the words do not hold, as written there, each once", async () => {
    const { withHashtags, versionChannel: vc } = await import("./content-create-versions");
    expect(withHashtags("Hampers #Gifts", ["gifts", "Christmas", "#Christmas"])).toBe("Hampers #Gifts\n\n#Christmas");
    expect(withHashtags("Hampers", [])).toBe("Hampers");
    const [c] = vc("x", { text: "Hampers", thread: null, mediaUrls: [], firstComment: null, hashtags: ["Gifts"] }, null);
    expect((c!.payload as { text: string }).text).toBe("Hampers\n\n#Gifts");
  });
});

describe("tags are judged against ALL the words, in every script", () => {
  it("an X thread: a tag any part holds is not added to the last", async () => {
    const { versionWords, versionProblems } = await import("./content-create-versions");
    const w = versionWords("x", { text: "First #Gifts", thread: ["Second.", "Third."], hashtags: ["Gifts", "Fresh"] });
    expect(w.parts).toEqual(["First #Gifts", "Second.", "Third.\n\n#Fresh"]);
    // the limit is judged on the same words: only #Fresh is counted on the last part
    const last = "y".repeat(274);
    expect(versionProblems("x", { text: "First #Gifts", thread: ["Second.", last], mediaUrls: [], hashtags: ["Gifts", "Fresh"] }, true).join(" ")).toContain("Thread part 2");
    expect(versionProblems("x", { text: "First #Gifts", thread: ["Second.", last], mediaUrls: [], hashtags: ["Gifts"] }, true)).toEqual([]);
  });
  it("a Hindi tag (letters and vowel signs) is whole, and a spaced tag is one word", async () => {
    const { withHashtags } = await import("./content-create-versions");
    expect(withHashtags("शुभ #दिवाली", ["दिवाली"])).toBe("शुभ #दिवाली");
    expect(withHashtags("शुभ", ["दिवाली"])).toBe("शुभ\n\n#दिवाली");
    expect(withHashtags("Hampers", ["Christmas Hampers"])).toBe("Hampers\n\n#ChristmasHampers");
    expect(withHashtags("Hampers #ChristmasHampers", ["Christmas Hampers"])).toBe("Hampers #ChristmasHampers");
  });
});
