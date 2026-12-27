import type { ArticleSettings } from "@/lib/api/content-create";
import { wpChannelOptions, type WpPublishOptions } from "@/lib/wp-publish";
import { buildChannels, channelProblems, type LinkedInAuthorChoice, type MediaItem } from "@/lib/content-create";
import { PLATFORM_LIMITS } from "@/components/composer/types";
import { isComposeChannel, type ComposeChannel } from "@/lib/compose-channel";
import { channelName } from "@/lib/channel-catalogue";
import { sourceTextHash } from "@/lib/scheduler/source-hash";
import type { CreateVersionDto, CreateVersionState } from "@/lib/api/content-create";
import type { CommitPlanRequest } from "@/lib/scheduler/types";
import { toWallInput, wallOf, wallToInstant } from "@/lib/zoned-time";
import { fmtNum } from "@/lib/number-format";

/**
 * The pure half of the versions on Content > Create (no React, so the rules are tested): which channel the original goes to, when a version is out of date, what
 * Schedule and Publish now would send, and the words under each button. The api owns the truth about each version's state (`CreateVersionDto`); the page only reads it.
 *
 * ★A VERSION IS ONE CHANNEL. The original is the first tab and goes to ONE channel; every other tab is a version Peakhour wrote for another channel. Nothing changes a version
 * by itself: a changed original only MARKS the versions written from the older text, and the merchant chooses Update (priced) or Keep.
 */

/** The channels Create can write and send to, in the order the page lists them. */
export const CREATE_ORDER: readonly ComposeChannel[] = ["linkedin", "instagram", "facebook", "x", "threads"];
/** Blog channels: Repurpose writes an article for them, as one more version of the draft (its own tab: title and body). It goes out through the site's own publisher, or waits in Needs your OK when no site is connected. */
export const BLOG_CHANNELS = ["wordpress", "shopify"] as const;

/** The article's body as the site will show it: the words as escaped paragraphs (the api makes the same markup, so what is sent is what was saved). */
export function articleHtml(text: string): string {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
}

/** What stops an article from going out, in plain words. Empty means it can go. */
export function blogProblems(v: Pick<PageVersion, "text" | "blog">): string[] {
  const out: string[] = [];
  if (!v.blog?.title.trim()) out.push("Give the article a title.");
  if (!v.text.trim()) out.push("The article has no words.");
  return out;
}

/** ★Publish settings, the chosen date and everything that follows from them are a WordPress article's only. Every other article behaves as it did before them. */
export const isWpArticle = (v: { platform: string; blog?: unknown }): boolean => v.platform === "wordpress" && !!v.blog;

/**
 * The scheduler entry for an article: the site's own publisher takes the title and the body markup. ★The markup is the writer's own for as long as the WORDS are the ones it was
 * rendered from: a changed setting, title or picture never flattens headings, lists and links into paragraphs, and a second press after a lost reply sends the same body.
 */
export function blogChannelEntry(v: Pick<PageVersion, "platform" | "text" | "blog"> & Partial<Pick<PageVersion, "dirty" | "edited" | "mediaUrls">>, wp?: WpPublishOptions): CommitPlanRequest["channels"] {
  if (!isWpArticle(v)) {
    const body = v.dirty || v.edited || !v.blog?.html ? articleHtml(v.text) : v.blog.html;
    return [{ channel: v.platform, payload: { text: body, channelOptions: { title: (v.blog?.title ?? "").trim(), contentHtml: body } } }];
  }
  const html = v.blog?.html && v.text === v.blog.htmlFor ? v.blog.html : articleHtml(v.text);
  // an older plugin takes the title and text alone
  const image = wp?.state !== "old_plugin" ? v.mediaUrls?.[0] : undefined;
  // ★named, so the article goes to the site whose categories and authors the screen showed
  const site = wp ? { connectionId: wp.connectionId } : {};
  return [{ channel: v.platform, ...site, payload: { text: html, ...(image ? { mediaUrls: [image] } : {}), channelOptions: { title: (v.blog?.title ?? "").trim(), contentHtml: html, ...wpChannelOptions(v, wp) } } }];
}

export const isBlogChannel = (channel: string): boolean => (BLOG_CHANNELS as readonly string[]).includes(channel);

/** A channel as the merchant says it: an app's name, or the blog site's ("WordPress", "Shopify blog"). */
export const versionName = (channel: string): string => (channel === "wordpress" ? "WordPress" : channel === "shopify" ? "Shopify blog" : channelName(channel));

/**
 * The channel the original is posted on: the one a link asked for (`?channel=`, from a channel page's New post or Reuse) when it is connected and Create can send to it,
 * else the first connected one in page order. Null when none is connected.
 */
export function originalChannel(connected: readonly ComposeChannel[], preferred?: string | null): ComposeChannel | null {
  const asked = preferred ? asComposeChannel(preferred) : null;
  if (asked && connected.includes(asked)) return asked;
  return CREATE_ORDER.find((c) => connected.includes(c)) ?? null;
}

/** The original's fingerprint: the page's own `sourceTextHash` of the trimmed text, the same on every save so "changed" means the words changed. */
export const originalHash = (text: string): string => sourceTextHash(text.trim());

/** A scheduled or published version is fixed: the page offers no edit, rewrite or removal for it. */
export const isLocked = (state: CreateVersionState): boolean => state === "scheduled" || state === "published";

/** What the page holds for one version: the api's row, the merchant's unsaved words, and the time chosen for it. */
/** An article on the page: `htmlFor` is the words `html` was rendered from, and `saved` what the draft held when last read or saved. */
export type PageBlog = NonNullable<CreateVersionDto["blog"]> & {
  htmlFor?: string;
  saved?: { text: string; title: string; publish?: ArticleSettings; mediaUrls: string[]; time: string | null };
};

export interface PageVersion extends Omit<CreateVersionDto, "thread" | "blog"> {
  blog: PageBlog | null;
  /** One part per line in the thread box; null when this version has none. */
  thread: string[] | null;
  /** The merchant typed in this version on this page, since it was last saved. */
  dirty: boolean;
  /** The words as Peakhour wrote them or as last saved: what "edited" is judged against on this page. */
  savedText: string;
  /** The time it goes out, as the datetime-local input holds it (local wall clock). */
  time: string;
  /** ★SET WHEN THE TIME IS NOT A PLAIN DEFAULT: the person picked it, or the api holds it (a scheduled time). The best times never move a touched time. */
  timeTouched?: boolean;
}

/** A version written from an older original, and not fixed yet. The dot on its tab. */
export function isStale(v: Pick<PageVersion, "state" | "writtenFromHash">, currentHash: string): boolean {
  return !isLocked(v.state) && v.writtenFromHash !== null && v.writtenFromHash !== currentHash;
}

/**
 * The merchant's own words are in this version: the warning before "Update from original" replaces them. An article is also "dirty" after a setting or a date, which are
 * not words and are kept when it is written again.
 */
export const hasOwnEdits = (v: Pick<PageVersion, "edited" | "dirty"> & Partial<Pick<PageVersion, "platform" | "text" | "savedText" | "blog">>): boolean =>
  v.edited || (v.dirty && (!isWpArticle({ platform: v.platform ?? "", blog: v.blog }) || v.text !== v.savedText || (!!v.blog!.saved && v.blog!.title !== v.blog!.saved.title)));

/** What stops this version from going out, in plain words. Empty means it can go. */
export function versionProblems(channel: ComposeChannel, v: Pick<PageVersion, "text" | "mediaUrls"> & { thread?: string[] | null; hashtags?: readonly string[] }, linkedinReady: boolean): string[] {
  const media: MediaItem[] = v.mediaUrls.map((url) => ({ url, mime: mimeOfUrl(url) }));
  // the limit is judged on the words that go out: the text and the tags that are not in it yet
  const out = channelProblems(channel, versionWords(channel, v).text, media);
  if (channel === "linkedin" && !linkedinReady) out.push("Choose who LinkedIn posts as.");
  // every part of an X thread is a post of its own: one too long is named, never hidden behind the first
  if (channel === "x" && v.thread) {
    const max = PLATFORM_LIMITS.x.maxChars;
    const last = lastFilled(v.thread);
    // the tags the WHOLE thread does not hold yet go on its last part
    const add = missingHashtags([v.text, ...v.thread].join("\n"), v.hashtags ?? []);
    v.thread.forEach((part, i) => {
      const n = (i === last ? appendTags(part.trim(), add) : part).trim().length;
      if (n > max) out.push(`Thread part ${i + 1} is ${fmtNum(n)} characters. X allows ${fmtNum(max)}.`);
    });
  }
  return out;
}

/** A tag as it is written in a post: one word with its "#", spaces taken out of it ("Christmas Hampers" is #ChristmasHampers). */
const tagOf = (h: string) => `#${h.replace(/\s+/g, "").replace(/^#+/, "")}`;
/** Letters, marks (the vowel signs of Hindi and other scripts are marks), numbers and "_". */
const TAGS = /#[\p{L}\p{M}\p{N}_]+/gu;

/** The tags of a version that are not already in its words (the same whole tag, case aside; for a thread, the words of ALL its parts), each once, as "#tag". */
export function missingHashtags(text: string, hashtags: readonly string[]): string[] {
  const have = new Set((text.match(TAGS) ?? []).map((t) => t.toLowerCase()));
  const out: string[] = [];
  for (const h of hashtags) {
    const t = tagOf(h.trim());
    if (t.length > 1 && !have.has(t.toLowerCase())) {
      have.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}

/** The words with the version's tags on the end, as the apps take them (the publishers never add a tag list themselves): nothing is added that the words already hold. */
export function withHashtags(text: string, hashtags: readonly string[]): string {
  return appendTags(text, missingHashtags(text, hashtags));
}
const appendTags = (text: string, add: readonly string[]): string => (add.length === 0 ? text : `${text.trimEnd()}\n\n${add.join(" ")}`);

const lastFilled = (parts: readonly string[]): number => parts.reduce((at, p, i) => (p.trim() ? i : at), -1);

/**
 * What a version says when it goes out, ONE function for the preview and the commit: `text` is the post (the first post of a thread), `parts` the whole X thread
 * (null when there is none). The tags are added once, on the last post the reader sees.
 */
export function versionWords(channel: string, v: { text: string; thread?: readonly string[] | null; hashtags?: readonly string[] }): { text: string; parts: string[] | null } {
  const tags = v.hashtags ?? [];
  const rest = channel === "x" && v.thread ? v.thread.map((t) => t.trim()).filter(Boolean) : [];
  if (rest.length === 0) return { text: withHashtags(v.text, tags), parts: null };
  const parts = [v.text.trim(), ...rest];
  // the tags a part already holds are not added again: they are looked for in ALL the parts, and added once, on the last
  parts[parts.length - 1] = appendTags(parts[parts.length - 1]!, missingHashtags(parts.join("\n"), tags));
  return { text: parts[0]!, parts };
}

/** A Drive address says its type by its ending; the publisher does the same. Used only to tell a picture from a video for the channel's own rules. */
export function mimeOfUrl(url: string): string {
  const path = url.split("?")[0]!.toLowerCase();
  if (/\.(mp4|mov|m4v|webm)$/.test(path)) return "video/mp4";
  if (/\.png$/.test(path)) return "image/png";
  return "image/jpeg";
}

/**
 * The scheduler channel entry for one version. X's version with a thread goes out as the post followed by the thread parts (the publisher posts `threadParts` in order,
 * the first as the root). The suggested first comment travels when the writer made one. The words go out as written plus the version's tags that they do not hold yet (`versionWords`).
 */
export function versionChannel(channel: ComposeChannel, v: Pick<PageVersion, "text" | "thread" | "mediaUrls" | "firstComment"> & { hashtags?: readonly string[] }, linkedin: LinkedInAuthorChoice | null): CommitPlanRequest["channels"] {
  const media: MediaItem[] = v.mediaUrls.map((url) => ({ url, mime: mimeOfUrl(url) }));
  const words = versionWords(channel, v);
  const built = buildChannels([channel], words.text, media, linkedin);
  const comment = v.firstComment?.trim() ?? "";
  return built.map((c) => ({
    ...c,
    payload: {
      ...c.payload,
      ...(words.parts ? { threadParts: words.parts } : {}),
      ...(comment !== "" && channel !== "x" && channel !== "threads" && c.payload.firstComment === undefined ? { firstComment: comment } : {}),
    },
  }));
}

/** Versions the page offers to schedule: not scheduled or published yet. A failed one may be sent again. */
export const schedulable = <T extends { state: CreateVersionState }>(versions: readonly T[]): T[] => versions.filter((v) => !isLocked(v.state));

/** `YYYY-MM-DDTHH:mm` on the team's clock (the zone passed in: the caller's own `useTeamClock()` zone, never a global), as the datetime-local input holds it. */
export function toLocalInput(d: Date, zone: string): string {
  return toWallInput(d, zone);
}

/** A channel's own best slot on the business's clock (0 = Sunday), as `GET /v1/content/best-times` sends it. */
export interface BestSlotRef {
  dayOfWeek: number;
  hour: number;
  /** Set when the slot was moved onto a zone with a part-hour offset (India on a New York clock): 0 when absent. */
  minute?: number;
}

const wallString = (d: Date): string => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}T${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;

/** The next time that is `slot` on the zone's own calendar, at least half an hour from `now` (a slot minutes away is not a time to plan for), as the input's wall string. PURE. */
export function nextSlotTime(slot: BestSlotRef, now: Date, zone: string): string | null {
  const w = wallOf(now.getTime(), zone);
  for (let i = 0; i <= 8; i++) {
    const day = new Date(Date.UTC(w.y, w.mo - 1, w.d + i, slot.hour, slot.minute ?? 0));
    if (day.getUTCDay() !== slot.dayOfWeek) continue;
    const wall = wallString(day);
    const at = wallToInstant(wall, zone);
    if (at && new Date(at).getTime() >= now.getTime() + 30 * 60_000) return wall;
  }
  return null;
}

/**
 * The first time offered. With the channel's OWN best time (the business's own posts name a weekday and an hour) and that slot still free (no other version here already holds it), the next such slot
 * (TZONE, A2-20: Create used to put its best time only in a grey line under the field). Otherwise tomorrow at 9:00 on the team's clock, then half an hour later for each further version, so versions
 * do not all go out in the same minute.
 */
export function defaultTime(position: number, now: Date, zone: string, own?: BestSlotRef | null, taken?: ReadonlySet<string>): string {
  if (own) {
    const slot = nextSlotTime(own, now, zone);
    if (slot && !taken?.has(slot)) return slot;
  }
  const w = wallOf(now.getTime(), zone);
  return wallString(new Date(Date.UTC(w.y, w.mo - 1, w.d + 1, 9, 30 * position)));
}

/** The instant the input names (its wall clock in the TEAM zone, whatever zone this browser is in), or null when it is empty or not a date. */
export function timeToUtc(local: string, zone: string): string | null {
  return wallToInstant(local, zone);
}

/** A time that has already passed cannot be scheduled. */
export const timeProblem = (local: string, now: Date, zone: string): string | null => {
  const utc = timeToUtc(local, zone);
  if (!utc) return "Pick a date and time.";
  return new Date(utc).getTime() <= now.getTime() ? "That time has passed. Pick a later one." : null;
};

const list = (names: readonly string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** "Schedule 3 versions" / "Schedule" for one. The header button and the box's own button say the same. */
export const scheduleCount = (n: number): string => (n > 1 ? `Schedule ${n}` : "Schedule");

/** The box's title: "Schedule 2 versions?" / "Publish 1 version now?" */
export const popTitle = (kind: "sch" | "pub", n: number): string => (kind === "sch" ? `Schedule ${n} version${n === 1 ? "" : "s"}?` : `Publish ${n} version${n === 1 ? "" : "s"} now?`);

/** The line under the list: it is public, as written, and what it costs. Scheduling and publishing use the text as written and are free, X aside only when the api prices it. */
export function popFootnote(kind: "sch" | "pub", xPeaks: number | null | undefined, hasX: boolean): string {
  const when = kind === "sch" ? "at those times" : "at once";
  // ★NEVER "free" for an X post whose price is not known: unreadable and still-loading are said, and the box keeps its button off (`xPriceKnown`)
  if (hasX && xPeaks === null) return `Public ${when}, as written · the X price could not be read`;
  if (hasX && xPeaks === undefined) return `Public ${when}, as written · reading the X price`;
  const cost = hasX && xPeaks ? `the X post uses ${fmtNum(xPeaks)} Peaks, the rest are free` : "free";
  return `Public ${when}, as written · ${cost}`;
}

/** The X price is known (a number, zero included) or there is no X post in the press: only then may the box send. */
export const xPriceKnown = (xPeaks: number | null | undefined, hasX: boolean): boolean => !hasX || typeof xPeaks === "number";

/** The one line above the tabs after Publish now. `failed` are the channel names that did not take it. */
export function resultLine(published: readonly string[], failed: readonly string[]): { tone: "good" | "info"; bold: string; rest: string } | null {
  if (published.length === 0 && failed.length === 0) return null;
  if (failed.length === 0) return { tone: "good", bold: `Published to ${published.length === 1 ? published[0] : `${published.length} channels`}.`, rest: "They are live and on your calendar." };
  const bold = published.length > 0 ? `Published to ${list(published)}.` : "Nothing was published.";
  return { tone: "info", bold, rest: `${list(failed)} did not take it. Nothing was posted there.` };
}

/** The scheduler's channel key (`linkedin_org`) as the version's channel (`linkedin`). */
export const versionKeyOfChannel = (channel: string): string => (channel.startsWith("linkedin") ? "linkedin" : channel);

/** Narrow an api channel key to one Create can send to. */
export const asComposeChannel = (k: string): ComposeChannel | null => (isComposeChannel(k) && (CREATE_ORDER as readonly string[]).includes(k) ? (k as ComposeChannel) : null);

/**
 * An article this page changed, after the draft was read again because another window saved it: what was changed HERE stays, and everything else is the newest saved one.
 * A category or author changed here brings the whole site choice with it, so two sites' ids are never mixed.
 */
export function mergeArticle(mine: PageVersion, theirs: PageVersion): PageVersion {
  const base = mine.blog!.saved;
  const changed = <T,>(a: T, b: T) => JSON.stringify(a) !== JSON.stringify(b);
  const own = mine.blog!.publish ?? {};
  const was = base?.publish ?? {};
  const keys = [...new Set([...Object.keys(own), ...Object.keys(was)])] as Array<keyof ArticleSettings>;
  const touched = new Set(keys.filter((k) => own[k] !== was[k]));
  if (["category", "categoryId", "authorId", "authorName"].some((k) => touched.has(k as keyof ArticleSettings))) {
    for (const k of ["connectionId", "category", "categoryId", "authorId", "authorName"] as const) touched.add(k);
  }
  const publish: Record<string, unknown> = { ...theirs.blog!.publish };
  for (const k of touched) publish[k] = own[k];
  const text = !base || mine.text !== base.text ? mine.text : theirs.text;
  const title = !base || mine.blog!.title !== base.title ? mine.blog!.title : theirs.blog!.title;
  const timeMine = changed(mine.timeTouched ? mine.time : null, base?.time ?? null);
  return {
    ...theirs,
    text,
    thread: mine.thread,
    mediaUrls: !base || changed(mine.mediaUrls, base.mediaUrls) ? mine.mediaUrls : theirs.mediaUrls,
    blog: { ...theirs.blog!, title, ...(Object.keys(publish).length > 0 ? { publish: publish as ArticleSettings } : {}) },
    ...(timeMine ? { time: mine.time, timeTouched: mine.timeTouched } : {}),
    dirty: true,
  };
}

/** The api's rows as the page holds them, in the order the api gives them (the original first). */
export function toPageVersions(dtos: readonly CreateVersionDto[], now: Date, previous: readonly PageVersion[], zone: string, bestFor?: (platform: string) => BestSlotRef | null | undefined): PageVersion[] {
  // a time already held by an earlier version (committed, kept or just chosen) is not offered again as a best time
  // ★SEEDED WITH EVERY TIME ALREADY SPOKEN FOR: the versions kept from before AND every time the api holds for ANY of these rows (a later row's committed time must not be handed to an earlier row as a best time)
  const taken = new Set<string>(previous.map((p) => p.time));
  const held = (d: CreateVersionDto) => d.scheduledAt ?? (isWpArticle(d) ? d.blog!.plannedAt : undefined);
  for (const d of dtos) if (held(d)) taken.add(toLocalInput(new Date(held(d)!), zone));
  return dtos.map((d, i) => {
    const before = previous.find((p) => p.platform === d.platform);
    const when = held(d) ? toLocalInput(new Date(held(d)!), zone) : null;
    const time = when ?? before?.time ?? defaultTime(i + 1, now, zone, bestFor?.(d.platform), taken);
    taken.add(time);
    // an article's chosen time is stored with the draft, so an earlier "chosen" counts only while it is not saved yet
    const touched = when !== null || (!!before?.timeTouched && (!isWpArticle(d) || before.dirty));
    const blog: PageBlog | null = isWpArticle(d)
      ? { ...d.blog!, htmlFor: d.text, saved: { text: d.text, title: d.blog!.title, publish: d.blog!.publish, mediaUrls: d.mediaUrls, time: when } }
      : d.blog;
    return { ...d, blog, dirty: false, savedText: d.text, time, ...(touched ? { timeTouched: true } : {}) };
  });
}
