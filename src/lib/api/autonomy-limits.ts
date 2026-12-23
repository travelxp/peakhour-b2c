/**
 * Settings > Autonomy: the owner's limits (lane a11). One adapter over peakhour-api's /v1/autonomy routes.
 *
 *   GET  /v1/autonomy/limits      the daily ad spend limit, the largest budget change, a Peaks budget per agent, the hand-to-Support and never-promise lines.
 *   PUT  /v1/autonomy/limits      owner or admin. `null` clears a value; a list replaces the list.
 *   PUT  /v1/autonomy/growth-dial owner or admin. Lowers or restores the Growth ads dial, never above the level Peakhour earned.
 *
 * Agent budgets count Peaks spent this month. `null` for a budget means no limit; `used: null` means it is not counted without a limit.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { fmtNum } from "@/lib/number-format";

export type BudgetAgent = "pricing" | "merchandising" | "inbox";

export interface AgentBudgetView {
  budget: number | null;
  used: number | null;
  reached: boolean;
}

export interface LimitsView {
  ads: { currency: string | null; dailySpendLimit: number | null; largestBudgetChange: number | null };
  agents: Record<BudgetAgent | "assistant", AgentBudgetView>;
  handToSupport: string[];
  neverPromise: string[];
  updatedAt: string | null;
}

export interface LimitsPatch {
  adsDailySpendLimit?: number | null;
  adsLargestBudgetChange?: number | null;
  agentPeaksBudgets?: Partial<Record<BudgetAgent, number | null>>;
  handToSupport?: string[];
  neverPromise?: string[];
}

export const AUTONOMY_LIMITS_KEY = "autonomy-limits";
export const HAND_TO_SUPPORT_MAX = 10;
export const HAND_TO_SUPPORT_LINE_MAX = 240;
export const NEVER_PROMISE_MAX = 20;
export const NEVER_PROMISE_LINE_MAX = 160;
export const MONEY_MAX = 100_000_000;
export const BUDGET_MAX = 1_000_000;

/** What was typed -> what to send. Empty clears the limit. Two decimals at most. */
export function parseMoneyLimit(raw: string): { ok: true; value: number | null } | { ok: false; message: string } {
  const t = raw.trim().replace(/,/g, "");
  if (t === "") return { ok: true, value: null };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false, message: "Enter an amount like 500 or 500.50, or leave it empty for no limit." };
  const n = Number(t);
  if (n < 0.01 || n > MONEY_MAX) return { ok: false, message: `Enter an amount from 0.01 to ${fmtNum(MONEY_MAX)}, or leave it empty for no limit.` };
  return { ok: true, value: n };
}

/** A whole number of Peaks. Empty clears the budget. */
export function parsePeaksBudget(raw: string): { ok: true; value: number | null } | { ok: false; message: string } {
  const t = raw.trim().replace(/,/g, "");
  if (t === "") return { ok: true, value: null };
  if (!/^\d+$/.test(t)) return { ok: false, message: "Enter a whole number of Peaks, like 2000, or leave it empty for no limit." };
  const n = Number(t);
  if (n < 1 || n > BUDGET_MAX) return { ok: false, message: `Enter a number from 1 to ${fmtNum(BUDGET_MAX)}, or leave it empty for no limit.` };
  return { ok: true, value: n };
}

/** One rule per line: blank lines dropped, too many or too long refused (the api checks again). */
export function parseRuleLines(raw: string, max: number, lineMax: number): { ok: true; lines: string[] } | { ok: false; message: string } {
  const lines = raw.split("\n").map((l) => l.trim()).filter((l) => l !== "");
  const unique = lines.filter((l, i) => lines.indexOf(l) === i);
  if (unique.length > max) return { ok: false, message: `Keep it to ${max} lines.` };
  const long = unique.find((l) => l.length > lineMax);
  if (long) return { ok: false, message: `Keep each line under ${lineMax} characters.` };
  return { ok: true, lines: unique };
}

/** The sentence for an agent budget: what is used, or that there is no limit. */
export function budgetStatus(b: AgentBudgetView): string {
  if (b.budget === null) return "No limit. It can use any of your Peaks.";
  // review round 2: a used figure the api could not read is NOT zero Peaks
  if (b.used === null || b.used === undefined) return `It has a limit of ${fmtNum(b.budget)} Peaks this month. We couldn't read how much it has used just now, so try again in a moment.`;
  const used = fmtNum(Math.round(b.used));
  const cap = fmtNum(b.budget);
  return b.reached ? `It has used ${used} of ${cap} Peaks this month, so it has stopped. It starts again next month, or when you raise the limit.` : `It has used ${used} of ${cap} Peaks this month.`;
}

/** What the Growth dial may be set to: the three steps it shows, never above the earned level. */
export type GrowthDialStep = "watch" | "ask" | "own";

/** The api level for a dial step. "On its own" is the earned level when that is 2 or 3. */
export function growthLevelFor(step: GrowthDialStep, earned: 0 | 1 | 2 | 3): 0 | 1 | 2 | 3 {
  return step === "watch" ? 0 : step === "ask" ? 1 : (Math.max(earned, 2) as 2 | 3);
}

/**
 * The level a click on `step` should save, or null when there is nothing to save (the click is on the level already held, or the step is above what was earned).
 * ★It compares LEVELS, not steps: 2 and 3 are both "On its own", so at level 2 with 3 earned, "On its own" is a move to 3.
 */
export function growthDialTarget(step: GrowthDialStep, level: 0 | 1 | 2 | 3, earned: 0 | 1 | 2 | 3): 0 | 1 | 2 | 3 | null {
  if (growthStepAboveEarned(step, earned)) return null;
  const target = growthLevelFor(step, earned);
  return target === level ? null : target;
}

/** True when the step is above what Peakhour earned (the dial greys it out and says why). */
export function growthStepAboveEarned(step: GrowthDialStep, earned: 0 | 1 | 2 | 3): boolean {
  return step === "ask" ? earned < 1 : step === "own" ? earned < 2 : false;
}

export const autonomyLimitsApi = {
  read: () => api.get<LimitsView>("/v1/autonomy/limits"),
  save: (patch: LimitsPatch) => api.put<LimitsView>("/v1/autonomy/limits", patch),
  setGrowthDial: (level: 0 | 1 | 2 | 3) => api.put<{ level: number; earnedLevel: number; changed: boolean }>("/v1/autonomy/growth-dial", { level }),
};

export function useAutonomyLimits() {
  const { business } = useAuth();
  return useQuery({
    queryKey: [AUTONOMY_LIMITS_KEY, business?._id ?? null],
    queryFn: autonomyLimitsApi.read,
    enabled: !!business?._id,
    staleTime: 30_000,
    retry: false,
  });
}

export function useSaveLimits() {
  const qc = useQueryClient();
  const { business } = useAuth();
  return useMutation({
    mutationFn: (patch: LimitsPatch) => autonomyLimitsApi.save(patch),
    onSuccess: (view) => qc.setQueryData([AUTONOMY_LIMITS_KEY, business?._id ?? null], view),
  });
}

export function useSetGrowthDial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (level: 0 | 1 | 2 | 3) => autonomyLimitsApi.setGrowthDial(level),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["growth-v2"] }),
  });
}
