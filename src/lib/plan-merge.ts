import { fmtNum } from "./number-format";
import type { CampaignPlan } from "@/lib/api/campaign-plan";
import { activeApps, channelSharesFor, offerGap } from "@/lib/api/campaign-plan";
import { deepEqual } from "@/lib/channel-setting-values";

/**
 * FUP (K11 r2): the plan page's three-way merge, run when a save is refused because the plan changed on the server (409 PLAN_CHANGED).
 *   base   = the server copy the page last loaded or saved
 *   mine   = what is on the page now (the person's edits)
 *   theirs = the server copy now
 * Per field: the person did not touch it -> the server's value; only the person touched it -> theirs is the same as base, so mine; both changed it to the same value -> that value;
 * both changed it to different values -> THE SERVER'S value, and the field is named in `conflicts`: a field is never overwritten silently.
 * Channel settings are compared one setting at a time (`meta age_min`), so Ask saving one setting does not conflict with the person editing another.
 * The server owns `id`, `status` stamps and results: those always come from `theirs`.
 */
/** Fields merged one KEY at a time (an app, a channel's share), like channel settings, so two people touching different apps do not conflict. */
const KEYED = new Set<string>(["apps", "channelShares"]);
const SERVER_OWNED = new Set<string>(["id", "createdAt", "updatedAt", "abandonAt", "start", "result", "draftedBy", "startedByName"]);

const LABEL: Record<string, string> = {
  name: "the name",
  brief: "the goal",
  startDate: "the dates",
  endDate: "the dates",
  budget: "the budget",
  currency: "the currency",
  apps: "the channels",
  audienceIds: "who sees it",
  creativeIds: "the ads",
  landingUrl: "the landing page",
  rebalance: "weekly rebalancing",
  stockGuard: "the stock guard",
  stockGuardDays: "the stock guard",
  holdout: "the holdout",
  holdoutRegion: "the holdout",
  overlap: "older campaigns",
  productIds: "the products",
  offer: "the offer",
  boostPostUrn: "the boosted post",
  channelShares: "the budget split",
  status: "the saved state",
};

const SETTING_SEP = "\u0000";

export interface PlanMerge {
  plan: CampaignPlan;
  /** Plain-words names of the fields both sides changed (the server's value was kept), without repeats. */
  conflicts: string[];
  /**
   * Plain-words names of the fields whose MERGED value is not valid although mine and theirs each were (start after end, a half-filled offer, a budget split that no longer matches the
   * channels that are on). When this is not empty the page must not save the merged plan: it keeps the person's edits and names these fields so they choose.
   */
  invalid: string[];
}

/** What the api's PUT would refuse (or the plan page would not offer), by field. */
export function planProblems(p: CampaignPlan): Set<string> {
  const out = new Set<string>();
  if (p.startDate > p.endDate) out.add("the dates");
  if (offerGap(p.offer)) out.add("the offer");
  const shares = p.channelShares;
  if (shares && Object.keys(shares).length > 0) {
    if (channelSharesFor(shares, activeApps(p)) === null || Object.values(shares).some((v) => !Number.isInteger(v) || (v as number) < 1 || (v as number) > 100)) out.add("the budget split");
  }
  if (!(p.budget >= 0)) out.add("the budget");
  return out;
}

function pick3<T>(base: T, mine: T, theirs: T): { value: T; conflict: boolean } {
  if (deepEqual(mine, base)) return { value: theirs, conflict: false };
  if (deepEqual(theirs, base) || deepEqual(mine, theirs)) return { value: mine, conflict: false };
  return { value: theirs, conflict: true };
}

export function mergePlans(base: CampaignPlan, mine: CampaignPlan, theirs: CampaignPlan): PlanMerge {
  const conflicts = new Set<string>();
  const out: Record<string, unknown> = { ...theirs };
  const keys = new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)]);
  for (const k of keys) {
    if (SERVER_OWNED.has(k) || k === "channelSettings" || KEYED.has(k)) continue;
    const r = pick3((base as unknown as Record<string, unknown>)[k], (mine as unknown as Record<string, unknown>)[k], (theirs as unknown as Record<string, unknown>)[k]);
    if (r.value === undefined) delete out[k];
    else out[k] = r.value;
    if (r.conflict) conflicts.add(LABEL[k] ?? k);
  }
  // apps and channel shares: one key at a time (a set three-way merge)
  for (const k of KEYED) {
    const b = ((base as unknown as Record<string, Record<string, unknown> | undefined>)[k]) ?? {};
    const m = ((mine as unknown as Record<string, Record<string, unknown> | undefined>)[k]) ?? {};
    const t = ((theirs as unknown as Record<string, Record<string, unknown> | undefined>)[k]) ?? {};
    const merged: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(b), ...Object.keys(m), ...Object.keys(t)])) {
      const r = pick3(b[key], m[key], t[key]);
      if (r.conflict) conflicts.add(k === "apps" ? `the ${key.replace(/_/g, " ")} switch` : `the ${key} share`);
      if (r.value !== undefined) merged[key] = r.value;
    }
    if (Object.keys(merged).length > 0 || k === "apps") out[k] = merged;
    else delete out[k];
  }
  // one setting at a time
  const flat = (p: CampaignPlan): Map<string, unknown> => {
    const m = new Map<string, unknown>();
    for (const [ch, rows] of Object.entries(p.channelSettings ?? {})) for (const [key, v] of Object.entries(rows ?? {})) m.set(`${ch}${SETTING_SEP}${key}`, v);
    return m;
  };
  const b = flat(base), m = flat(mine), t = flat(theirs);
  const settings: Record<string, Record<string, unknown>> = {};
  for (const id of new Set([...b.keys(), ...m.keys(), ...t.keys()])) {
    const r = pick3(b.get(id), m.get(id), t.get(id));
    const [ch, key] = id.split(SETTING_SEP) as [string, string];
    if (r.conflict) conflicts.add(`${ch} ${key}`);
    if (r.value !== undefined) (settings[ch] ??= {})[key] = r.value;
  }
  out.channelSettings = settings;
  out.updatedAt = theirs.updatedAt;
  const plan = out as unknown as CampaignPlan;
  // a problem counts only when the MERGE made it: a plan that was already odd on either side is not blocked here
  const before = new Set([...planProblems(mine), ...planProblems(theirs)]);
  const invalid = [...planProblems(plan)].filter((f) => !before.has(f));
  return { plan, conflicts: [...conflicts], invalid };
}

const dayWords = (iso: string): string => {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(t) ? iso : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
};

/**
 * What the SAVED plan (theirs) has for each field a merge made invalid, in words, so the person can see the other side's value next to the field they must change
 * ("the dates: the saved plan has 5 Dec to 12 Dec"). One entry per field name in `fields`, in the same order.
 */
export function serverWords(fields: string[], theirs: CampaignPlan, money: (n: number) => string = (n) => (theirs.currency ? fmtNum(n, { style: "currency", currency: theirs.currency }) : fmtNum(n))): string[] {
  return fields.map((f) => {
    switch (f) {
      case "the dates":
        return `${f}: the saved plan has ${dayWords(theirs.startDate)} to ${dayWords(theirs.endDate)}`;
      case "the budget":
        return `${f}: the saved plan has ${money(theirs.budget)}`;
      case "the budget split": {
        const parts = Object.entries(theirs.channelShares ?? {}).map(([k, v]) => `${k.replace(/_/g, " ")} ${String(v)}%`);
        return `${f}: the saved plan has ${parts.length ? parts.join(", ") : "the standard split"}`;
      }
      case "the offer": {
        const o = theirs.offer;
        return `${f}: the saved plan has ${!o || o.kind === "none" ? "no offer" : `${o.kind.replace(/_/g, " ")}${o.value !== undefined ? ` ${String(o.value)}` : ""}${o.threshold !== undefined ? ` over ${String(o.threshold)}` : ""}`}`;
      }
      default:
        return `${f}: the saved plan has a different value`;
    }
  });
}
