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

/** A status the channel or the api reports, in the merchant's word ("ACTIVE", "enable", "paused" ...). */
export function statusWord(raw: unknown): string | undefined {
  const k = typeof raw === "string" ? raw.toLowerCase() : "";
  // Every channel's word: Meta (PAUSED, and the effective CAMPAIGN_PAUSED / ADSET_PAUSED), Google (PAUSED), LinkedIn and X (PAUSED), TikTok (DISABLE, STATUS_DISABLE, CAMPAIGN_STATUS_DISABLE ...).
  if (["active", "enabled", "enable", "status_enable", "campaign_status_enable", "adgroup_status_enable"].includes(k)) return "Running";
  if (["paused", "pause", "disable", "disabled", "campaign_paused", "adset_paused", "ad_paused", "status_disable", "campaign_status_disable", "adgroup_status_disable"].includes(k)) return "Paused";
  if (["removed", "deleted", "archived"].includes(k)) return "Removed";
  if (["draft", "review"].includes(k)) return "Not started";
  if (k === "completed") return "Finished";
  // Meta's and LinkedIn's own words for a status that is neither running nor paused.
  const known: Record<string, string> = { in_process: "In review", pending_review: "In review", with_issues: "Has issues", disapproved: "Not approved", pending_billing_info: "Waiting for payment details", scheduled: "Scheduled", canceled: "Cancelled", cancelled: "Cancelled", ended: "Ended", draft_review: "Not started" };
  if (known[k]) return known[k];
  const plain = k.replace(/_+/g, " ").trim();
  return plain ? plain.charAt(0).toUpperCase() + plain.slice(1) : undefined;
}

/** The newest logged status change of the campaign itself (not an ad's, not an edit, not an undone one): when it happened and the status it left the campaign in. */
function newestCampaignStatusEntry(log: readonly ChangeEntry[] | undefined): { at: string; to: unknown } | undefined {
  let best: { at: string; to: unknown } | undefined;
  for (const e of log ?? []) {
    // A person's action, or an undo that put the status back (its `to` is the status it restored), is a change into that status at its own time.
    if ((e.kind !== "action" && e.kind !== "undo") || e.undone) continue;
    for (const c of e.changes) {
      // Compared as moments (Date.parse), never as text: two ISO strings of different precision or offset do not sort as the times they are.
      const t = Date.parse(e.at);
      if (c.setting === "campaignStatus" && !Number.isNaN(t) && (best === undefined || t > Date.parse(best.at))) best = { at: e.at, to: c.to };
    }
  }
  return best;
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
 * Whether a campaign can be put back to running from its page: a paused one or a not-yet-started one (a draft), and nothing else. A removed, finished, in-review or refused
 * campaign, and any word this page does not know, is not offered Resume.
 */
export function canResume(status: unknown): boolean {
  const word = statusWord(status);
  return word === "Paused" || word === "Not started";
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
 * The status line of the header: "paused 3 Dec" or "running since 20 Nov". The words come from `statusWord` of the campaign's own status, whatever the channel calls it. A day is
 * shown only when the log is COMPLETE (`more` false) and its newest status change is the one into the status the campaign has now; a log that has a pause or resume but a newer
 * unlogged change, or one cut short, gives just the word (never a guessed day, and no start date in its place). With no status change logged at all, a running campaign says
 * "running since <its start>" when the channel gave one that is not in the future.
 */
export function statusLine(args: { status: string; startDate?: string; /** A start that is a moment (X, TikTok, LinkedIn): kept whole and put on the business's day, never cut to a UTC date. */ startMoment?: string; log?: readonly ChangeEntry[]; /** The api holds older changes than it sent. */ more?: boolean; /** The log was read (not loading, not failed): a log that is not known says only the status word. */ known: boolean; zone: string; now?: Date }): string {
  const word = statusWord(args.status) ?? "";
  const text = word.toLowerCase();
  // A log that was not read (loading or failed) says nothing about the days.
  if (!args.known) return text;
  const newest = newestCampaignStatusEntry(args.log);
  const now = args.now ?? new Date();
  const logged = dayWords(lastStatusChangeAt(args.log, args.status), args.zone, now);
  if (word !== "Running") return logged ? `${text} ${logged}` : text;
  if (logged) return `running since ${logged}`;
  // The page holds only the newest changes: with older ones beyond it, "no status change here" does not mean none ever happened, so no start date is guessed.
  if (args.more) return text;
  // A pause or resume is logged but it is not the latest thing that happened: the day is unknown.
  if (newest) return text;
  if (args.startMoment) {
    const at = new Date(args.startMoment);
    const shown = !Number.isNaN(at.getTime()) && at.getTime() <= now.getTime() ? dayWords(args.startMoment, args.zone, now) : undefined;
    return shown ? `running since ${shown}` : "running";
  }
  // The channel's start date is a calendar day with no zone: it is read as that day, never shifted by one, and a day still ahead is not "since".
  const start = args.startDate?.slice(0, 10);
  const today = todayIn(args.zone, now);
  const day = start && (today === undefined || start <= today) ? dayWords(`${start}T12:00:00Z`, "UTC", now, args.zone) : undefined;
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
    if (c.subject?.kind === "keyword") {
      const name = c.subject.name?.trim();
      if (name) rows.push({ label: "Keyword", value: name });
    }
    if (c.setting === "adStatus" || c.setting === "campaignStatus" || c.setting === "keywordStatus") {
      const to = statusWord(c.to);
      const from = statusWord(c.from);
      if (to) rows.push({ label: "Status", value: from && from !== to ? `${from} to ${to}` : to });
    }
  }
  return rows;
}
