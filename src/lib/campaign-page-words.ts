import type { ChangeEntry } from "@/lib/api/campaign-edit";

/**
 * Words of a campaign's own page (the header line, the tab strip, the Changes rows). Pure, so each rule has a test. Days are the BUSINESS's own days (its time zone),
 * never the browser's.
 */

/** "3 Dec": a day in the business's time zone. */
export function dayWords(iso: string | undefined, zone: string): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  try {
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: zone }).format(d);
  } catch {
    return undefined;
  }
}

/** A status the channel or the api reports, in the merchant's word ("ACTIVE", "enable", "paused" ...). */
export function statusWord(raw: unknown): string | undefined {
  const k = typeof raw === "string" ? raw.toLowerCase() : "";
  if (["active", "enabled", "enable"].includes(k)) return "Running";
  if (["paused", "pause", "disable", "disabled"].includes(k)) return "Paused";
  if (["removed", "deleted", "archived"].includes(k)) return "Removed";
  if (["draft", "review"].includes(k)) return "Not started";
  if (k === "completed") return "Finished";
  return k ? k.charAt(0).toUpperCase() + k.slice(1) : undefined;
}

/** The newest logged status change of the campaign itself that left it in `status` (not an ad's, not an edit): the day it was paused or started. */
export function lastStatusChangeAt(log: readonly ChangeEntry[] | undefined, status: "paused" | "active"): string | undefined {
  const hit = (log ?? []).filter((e) => e.kind === "action" && !e.undone).find((e) => e.changes.some((c) => c.setting === "campaignStatus" && String(c.to).toLowerCase() === status));
  return hit?.at;
}

/**
 * The status line of the header: "paused 3 Dec" or "running since 20 Nov". The day comes from the log of who paused or started it; with none logged, a running campaign says
 * "running since <its start date>" when the channel gave one, and a paused one just says "paused" (never a guessed day).
 */
export function statusLine(args: { running: boolean; statusWord: string; startDate?: string; log?: readonly ChangeEntry[]; zone: string }): string {
  if (!args.running) {
    const day = dayWords(lastStatusChangeAt(args.log, "paused"), args.zone);
    return day ? `${args.statusWord.toLowerCase()} ${day}` : args.statusWord.toLowerCase();
  }
  // The channel's start date is a calendar day with no zone: it is read as that day, never shifted by one.
  const day = args.startDate ? dayWords(`${args.startDate.slice(0, 10)}T12:00:00Z`, "UTC") : dayWords(lastStatusChangeAt(args.log, "active"), args.zone);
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
      const name = c.subject.name ?? nameOf(c.subject.id);
      if (name) rows.push({ label: "Ad", value: name });
    }
    if (c.setting === "adStatus" || c.setting === "campaignStatus" || c.setting === "keywordStatus") {
      const to = statusWord(c.to);
      const from = statusWord(c.from);
      if (to) rows.push({ label: "Status", value: from && from !== to ? `${from} to ${to}` : to });
    }
  }
  return rows;
}
