import type { ChangeEntry } from "@/lib/api/campaign-edit";

/**
 * Words of a campaign's own page (the header line, the tab strip, the Changes rows). Pure, so each rule has a test. Days are the BUSINESS's own days (its time zone),
 * never the browser's.
 */

/**
 * "3 Dec": a day in the business's time zone, and "3 Dec 2025" when that day is not in the current year of the business's zone (a "paused 3 Dec" read a year later would be
 * a year out). `zone` is the zone the day is read in; `nowZone` (default the same) is the zone whose current year decides whether the year is shown.
 */
export function dayWords(iso: string | undefined, zone: string, now: Date = new Date(), nowZone: string = zone): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  try {
    const year = (x: Date, z: string) => new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: z }).format(x);
    const base = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: zone }).format(d);
    return year(d, zone) === year(now, nowZone) ? base : `${base} ${year(d, zone)}`;
  } catch {
    return undefined;
  }
}

/** The settings whose values are a channel's own status word (ENABLED, DISABLE, PAUSED ...): shown in the merchant's word on every row, edit, undo or action alike. */
export const STATUS_SETTINGS = new Set(["campaignStatus", "adStatus", "adSetStatus", "lineItemStatus", "keywordStatus"]);

/** A status the channel or the api reports, in the merchant's word ("ACTIVE", "enable", "paused" ...). */
export function statusWord(raw: unknown): string | undefined {
  const k = typeof raw === "string" ? raw.toLowerCase() : "";
  // Every channel's word: Meta (PAUSED, and the effective CAMPAIGN_PAUSED / ADSET_PAUSED), Google (PAUSED), LinkedIn and X (PAUSED), TikTok (DISABLE, STATUS_DISABLE, CAMPAIGN_STATUS_DISABLE ...).
  if (["active", "enabled", "enable", "status_enable", "campaign_status_enable", "adgroup_status_enable"].includes(k)) return "Running";
  if (["paused", "pause", "disable", "disabled", "campaign_paused", "adset_paused", "ad_paused", "status_disable", "campaign_status_disable", "adgroup_status_disable"].includes(k)) return "Paused";
  if (["removed", "deleted", "archived"].includes(k)) return "Removed";
  if (k === "draft") return "Not started";
  // A campaign Peakhour sent for review (our own `review` status) is waiting on the channel, like Meta's in_process. It reads "In review"; Resume is still offered (canResume: every status that is not running, ended or deleted), and the channel refuses what it cannot do.
  if (k === "review") return "In review";
  if (k === "completed") return "Finished";
  // Meta's and LinkedIn's own words for a status that is neither running nor paused.
  const known: Record<string, string> = { in_process: "In review", pending_review: "In review", with_issues: "Has issues", disapproved: "Not approved", pending_billing_info: "Waiting for payment details", scheduled: "Scheduled", canceled: "Cancelled", cancelled: "Cancelled", ended: "Ended", draft_review: "Not started" };
  if (known[k]) return known[k];
  const plain = k.replace(/_+/g, " ").trim();
  return plain ? plain.charAt(0).toUpperCase() + plain.slice(1) : undefined;
}

/** The newest logged status change of the campaign itself (not an ad's, not an edit, not an undone one): when it happened and the status it left the campaign in. */
function newestCampaignStatusEntry(log: readonly ChangeEntry[] | undefined): { at: string; to: unknown } | undefined {
  let best: { at: string; to: unknown; unconfirmed: boolean } | undefined;
  for (const e of log ?? []) {
    // A person's action, or an undo that put the status back (its `to` is the status it restored), is a change into that status at its own time.
    if ((e.kind !== "action" && e.kind !== "undo") || e.undone) continue;
    for (const c of e.changes) {
      // Compared as moments (Date.parse), never as text: two ISO strings of different precision or offset do not sort as the times they are.
      const t = Date.parse(e.at);
      // ★The NEWEST status entry decides, confirmed or not (2026-12-23 review round 16): a change whose answer never came leaves the status unknown, so the header names NO day, and an OLDER confirmed entry never stands in for it ("paused 1 Dec" when the real pause was 10 Dec).
      if (c.setting === "campaignStatus" && !Number.isNaN(t) && (best === undefined || t > Date.parse(best.at))) best = { at: e.at, to: c.to, unconfirmed: c.unconfirmed === true };
    }
  }
  return best && !best.unconfirmed ? { at: best.at, to: best.to } : undefined;
}

/**
 * The day of the newest logged status change into the status the campaign has NOW, in the merchant's words (so "enable", "ENABLED" and "active" are one). Only when the NEWEST
 * logged change of the campaign's status is that one: a later change nobody logged (the manager's own pause or resume, an archive) makes any older entry the wrong day.
 */
export function lastStatusChangeAt(log: readonly ChangeEntry[] | undefined, status: unknown): string | undefined {
  const want = statusWord(status);
  const newest = newestCampaignStatusEntry(log);
  return want && newest && statusWord(newest.to) === want ? newest.at : undefined;
}

/**
 * Whether a campaign can be put back to running from its page: every status that is not running, ended or deleted (owner decision, 2026-12-22 round 13: the old behaviour; a channel's own
 * word this page does not know, in review or a paused-type word of a channel, still offers Resume, and the channel refuses what it cannot do). No status at all offers nothing.
 */
export function canResume(status: unknown): boolean {
  const word = statusWord(status);
  return word !== undefined && !["Running", "Ended", "Finished", "Removed"].includes(word);
}

/** How far a logged entry may sit before the channel's own last-change time and still count as at least as new: our clock and the channel's are two clocks. */
const CLOCK_ALLOWANCE_MS = 2 * 60_000;

/**
 * Whether the day of the newest logged change into the current status can be trusted: ONLY when the channel itself says when the campaign last changed (`modifiedAt`) and this entry is at
 * least that new. The log holds what people did through Peakhour; a change made in the channel's own manager is never in it, however few entries the log has, so a count of entries proves nothing.
 */
function confirmed(loggedAt: string, args: { modifiedAt?: string }): boolean {
  const at = Date.parse(loggedAt);
  const modified = args.modifiedAt ? Date.parse(args.modifiedAt) : Number.NaN;
  return !Number.isNaN(modified) && !Number.isNaN(at) && at >= modified - CLOCK_ALLOWANCE_MS;
}

/** Today as a calendar day in the business's zone ("2026-12-22"), to tell a start date still ahead from one already passed. */
function todayIn(zone: string, now: Date): string | undefined {
  try {
    return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone }).format(now);
  } catch {
    return undefined;
  }
}

/**
 * The status line of the header: "paused 3 Dec" or "running since 20 Nov". The words come from `statusWord` of the campaign's own status, whatever the channel calls it.
 *
 * ★A DAY IS SHOWN ONLY WHEN THE CHANNEL ITSELF CONFIRMS IT. The log holds what people did through Peakhour; a pause or resume made in the channel's own manager is never in it, so a logged day
 * (and a count of logged changes) can be the wrong one. The channel's own last-change time (`modifiedAt`; today only Meta reports one) is the only proof:
 *   - the newest logged change into the status the campaign has now gives its day only when that entry is at least as new as `modifiedAt` (a small allowance for the two clocks);
 *   - with no such change logged, a running campaign says "running since <its start day>" only when the start has passed and `modifiedAt` is not after that day.
 * Without `modifiedAt` (Google, TikTok, X, LinkedIn), or when it does not confirm, the header says just the word: never a guessed day. `more` (the api holds older changes than it sent) also
 * stops the start-day fallback.
 */
export function statusLine(args: { status: string; /** The channel's start day (a calendar day, no zone). */ startDate?: string; log?: readonly ChangeEntry[]; /** The api holds older changes than it sent. */ more?: boolean; /** When the channel says the campaign last changed (any change), as a moment: the only thing that confirms a day. */ modifiedAt?: string; /** The log was read (not loading, not failed): a log that is not known says only the status word. */ known: boolean; zone: string; now?: Date }): string {
  const word = statusWord(args.status) ?? "";
  const text = word.toLowerCase();
  // A log that was not read (loading or failed) says nothing about the days.
  if (!args.known) return text;
  const newest = newestCampaignStatusEntry(args.log);
  const now = args.now ?? new Date();
  const loggedAt = lastStatusChangeAt(args.log, args.status);
  const logged = loggedAt !== undefined && confirmed(loggedAt, args) ? dayWords(loggedAt, args.zone, now) : undefined;
  if (word !== "Running") return logged ? `${text} ${logged}` : text;
  if (logged) return `running since ${logged}`;
  // The page holds only the newest changes: with older ones beyond it, "no status change here" does not mean none ever happened, so no start date is guessed.
  if (args.more) return text;
  // A pause or resume is logged but it is not the latest thing that happened: the day is unknown.
  if (newest) return text;
  // ★A START DATE IS NOT WHEN IT LAST CHANGED. With no logged status change, "since <start>" is said only when the channel reports its own last-change time and that is not after the start:
  // then nothing has changed the campaign since it began. Without that (no `modifiedAt`, or one later than the start) the header says just "running", never a day.
  const modified = args.modifiedAt ? Date.parse(args.modifiedAt) : Number.NaN;
  if (Number.isNaN(modified)) return text;
  // The channel's start date is a calendar day with no zone: it is read as that day, never shifted by one, and a day still ahead is not "since".
  const start = args.startDate?.slice(0, 10);
  const today = todayIn(args.zone, now);
  // A day-only start covers the whole of that day in the business's zone: the last change must fall on that day or before it.
  const modifiedDay = todayIn(args.zone, new Date(modified));
  const day = start && (today === undefined || start <= today) && modifiedDay !== undefined && modifiedDay <= start ? dayWords(`${start}T12:00:00Z`, "UTC", now, args.zone) : undefined;
  return day ? `running since ${day}` : "running";
}

/**
 * "₹18,500 spent of ₹25,000": what the campaign spent against the budget it has in all (a lifetime budget). A campaign with only a daily budget has no "of": a day's
 * amount is not a limit on what it spends in all.
 */
export function spentLine(spent: number | undefined, total: number | undefined, money: (n: number) => string): string | undefined {
  if (spent === undefined) return undefined;
  return total !== undefined && total > 0 ? `${money(spent)} spent of ${money(total)}` : `${money(spent)} spent`;
}

/** The count a tab shows: nothing for zero or unknown, so a tab never says "Changes 0" or a guess. */
export function tabCount(n: number | undefined): number | undefined {
  return n !== undefined && n > 0 ? n : undefined;
}

/** A tab count with a "+" when the list holds more than it shows; never "0+" (a count of nothing is no count). */
export function plusIf(n: number | undefined, more: boolean | undefined): number | string | undefined {
  return n !== undefined && more ? `${n}+` : n;
}

export interface ActionRow {
  label: string;
  value: string;
}

/**
 * The detail rows of an action entry: "Ad: Hamper on white" and "Status: Running to Paused" (or "Status: Paused" when what it was is not known). `nameOf` names an ad the api
 * only knew by id, from what the page has loaded; an ad it cannot name gets no "Ad" row, never a made-up name.
 */
export function actionRows(entry: Pick<ChangeEntry, "changes">, nameOf: (id: string) => string | undefined): ActionRow[] {
  const rows: ActionRow[] = [];
  for (const c of entry.changes) {
    if (c.subject?.kind === "ad") {
      const name = c.subject.name?.trim() || nameOf(c.subject.id);
      if (name) rows.push({ label: "Ad", value: name });
    }
    // Meta's ad set is an "Ad set"; X's line item is its "Ad group" (each channel's own word).
    if (c.subject?.kind === "ad_set" || c.subject?.kind === "line_item") {
      const name = c.subject.name?.trim();
      if (name) rows.push({ label: c.subject.kind === "ad_set" ? "Ad set" : "Ad group", value: name });
    }
    if (c.subject?.kind === "keyword") {
      const name = c.subject.name?.trim();
      if (name) rows.push({ label: "Keyword", value: name });
    }
    if (STATUS_SETTINGS.has(c.setting)) {
      const to = statusWord(c.to);
      const from = statusWord(c.from);
      if (to) rows.push({ label: "Status", value: from && from !== to ? `${from} to ${to}` : to });
    }
  }
  return rows;
}
