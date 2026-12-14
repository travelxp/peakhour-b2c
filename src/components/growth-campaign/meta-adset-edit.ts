import { budgetRaise, changeCount, changesToBody, effectiveChanges, extraSpend, mayRestartLearning, type CampaignChanges, type CampaignCurrent } from "@/lib/campaign-edit";
import type { MetaAdSetRow } from "./use-campaign-detail";

/**
 * What a running Instagram and Facebook ad set lets Peakhour change (RV-B4): its own budget, start and end, countries and ages. The edits sit on the campaign page's Settings tab under
 * "Ad set · <name>", held beside the campaign's own, and go out with the page's ONE Review and save: one request per ad set (the api writes an ad set's changes on that ad set).
 */
export type AdSetEdits = Record<string, CampaignChanges>;

export const AD_SET_FIELD_LEGEND: Partial<Record<keyof CampaignChanges, string>> = { dailyBudget: "Daily budget", lifetimeBudget: "Total budget", startDate: "Starts", endDate: "Ends", countries: "Countries (two letters, like IN, GB)", ageMin: "Youngest age", ageMax: "Oldest age" };

/** What an ad set holds now, in the units the edit is measured against. */
export function adSetCurrent(s: MetaAdSetRow): CampaignCurrent {
  return { name: s.name, dailyBudget: s.dailyBudget, lifetimeBudget: s.lifetimeBudget, startDate: s.startDate, endDate: s.endDate ?? null, countries: s.countries, ageMin: s.ageMin, ageMax: s.ageMax };
}

/** The fields an ad set offers: its own budget (daily, else total, else none: its campaign holds it), the dates, countries (not for cities or regions) and the ages. */
export function adSetFields(s: MetaAdSetRow): Array<keyof CampaignChanges> {
  const budget: Array<keyof CampaignChanges> = s.dailyBudget !== undefined ? ["dailyBudget"] : s.lifetimeBudget !== undefined ? ["lifetimeBudget"] : [];
  return [...budget, "startDate", "endDate", ...(s.finerGeo ? [] : (["countries"] as const)), "ageMin", "ageMax"];
}

/** The batched-save body for one ad set: the budget keys are the ad set's own (`adsetDailyBudget`, `adsetLifetimeBudget`) so the api writes them on the ad set, never the campaign. */
export function adSetBody(edits: CampaignChanges, current: CampaignCurrent) {
  const rename: Record<string, string> = { dailyBudget: "adsetDailyBudget", lifetimeBudget: "adsetLifetimeBudget" };
  return changesToBody(effectiveChanges(edits, current), current, "meta").map((c) => ({ ...c, setting: rename[c.setting] ?? c.setting }));
}

/** A sentence for an edit that cannot be sent, or null. */
export function adSetEditProblem(edits: CampaignChanges, current: CampaignCurrent): string | null {
  const min = edits.ageMin ?? current.ageMin;
  const max = edits.ageMax ?? current.ageMax;
  if (min !== undefined && max !== undefined && min > max) return "The youngest age cannot be above the oldest.";
  const start = edits.startDate ?? current.startDate;
  const end = edits.endDate !== undefined ? edits.endDate : current.endDate;
  if (start && end && end < start) return "The end date cannot be before the start date.";
  if (edits.countries !== undefined && edits.countries.length === 0) return "Pick at least one country.";
  if (edits.countries?.some((c) => !/^[A-Z]{2}$/.test(c))) return "Countries are two letters each, like IN or GB.";
  return null;
}

export function fieldWords(f: keyof CampaignChanges, v: unknown, money: (n: number) => string): string {
  if (v === undefined || v === null || v === "") return f === "endDate" ? "Runs until stopped" : "Not set";
  if (typeof v === "number") return f === "dailyBudget" ? `${money(v)} a day` : f === "lifetimeBudget" ? `${money(v)} in all` : String(v);
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

export interface AdSetReview {
  /** Changes held across every ad set. */
  count: number;
  /** One request per ad set that has changes. */
  groups: Array<{ adSetId: string; name: string; body: ReturnType<typeof adSetBody> }>;
  /** A sentence for the first edit that cannot be sent (named with its ad set), or null. */
  problem: string | null;
  /** The review's lines, one per change, named with their ad set. */
  lines: string[];
  raises: boolean;
  /** The most extra ad spend the raises can cause; null when one has no end date. */
  extra: number | null;
  restarts: boolean;
}

/** Every ad set's held edits as the page's one review: what is sent, what it says, whether it raises spend or can restart learning. */
export function reviewAdSets(sets: readonly MetaAdSetRow[], edits: AdSetEdits, money: (n: number) => string, today: Date): AdSetReview {
  let count = 0;
  let problem: string | null = null;
  let raises = false;
  let extra: number | null = 0;
  let restarts = false;
  const groups: AdSetReview["groups"] = [];
  const lines: string[] = [];
  for (const s of sets) {
    const e = edits[s.id];
    if (!e) continue;
    const cur = adSetCurrent(s);
    const eff = effectiveChanges(e, cur);
    const n = changeCount(e, cur);
    if (n === 0) continue;
    count += n;
    problem ??= (() => { const p = adSetEditProblem(e, cur); return p ? `${s.name}: ${p}` : null; })();
    groups.push({ adSetId: s.id, name: s.name, body: adSetBody(e, cur) });
    for (const f of Object.keys(eff) as Array<keyof CampaignChanges>) lines.push(`Ad set ${s.name}, ${(AD_SET_FIELD_LEGEND[f] ?? String(f)).replace(/ \(.*$/, "").toLowerCase()}: ${fieldWords(f, cur[f as keyof CampaignCurrent], money)} to ${fieldWords(f, eff[f], money)}.`);
    if (budgetRaise(eff, cur).raises) {
      raises = true;
      const x = extraSpend(eff, cur, today);
      extra = extra === null || x === null ? null : extra + x;
    }
    if (mayRestartLearning("meta", eff, cur)) restarts = true;
  }
  return { count, groups, problem, lines, raises, extra, restarts };
}

/** The campaign's budget when it lives on its ad sets: their sum when every ad set has the same kind (one currency), else the count: never one ad set's figure as the campaign's. */
export function adSetsBudgetWords(sets: readonly Pick<MetaAdSetRow, "dailyBudget" | "lifetimeBudget">[], money: (n: number) => string): string {
  const n = sets.length;
  const daily = sets.every((s) => s.dailyBudget !== undefined);
  const lifetime = sets.every((s) => s.lifetimeBudget !== undefined && s.dailyBudget === undefined);
  const sum = (f: "dailyBudget" | "lifetimeBudget") => sets.reduce((t, s) => t + (s[f] ?? 0), 0);
  if (n > 0 && daily) return `${money(sum("dailyBudget"))} a day across ${n === 1 ? "its ad set" : `${n} ad sets`}`;
  if (n > 0 && lifetime) return `${money(sum("lifetimeBudget"))} in all across ${n === 1 ? "its ad set" : `${n} ad sets`}`;
  return `Set on ${n === 1 ? "its ad set" : `${n} ad sets`}`;
}
