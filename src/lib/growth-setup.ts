import type { RulesResponse } from "@/lib/api/growth-v2";
import { CAMPAIGNS_ROUTE, FIRST_RUN_ROUTE } from "@/lib/growth-v2-nav";
import { CONNECT_AD_ACCOUNT_HREF } from "@/lib/growth-v2-setup";

/**
 * The Get started steps (GH-home), in a module of their own: the sidebar badge reads them on EVERY dashboard page, so this file must stay small and import
 * nothing heavy (types only from the api client). The rest of the Growth home model lives in `growth-home.ts`, which only the Growth home page loads.
 */

export const TRACKING_ROUTE = `${CAMPAIGNS_ROUTE}/tracking`;

export interface SetupStep {
  id: "ad_account" | "time_zone" | "result_signal" | "plan";
  label: string;
  done: boolean;
  href: string;
}

/**
 * The steps before Growth can run properly, derived from the rules the api already sends (no new endpoint): an ad account is connected, the business clock is set,
 * every connected channel has a conversion signal chosen, and the plan is started. `undefined` rules (still loading) give no steps, never a guess.
 */
export function setupSteps(rules: Pick<RulesResponse, "mandate" | "guardrails" | "connections"> | undefined): SetupStep[] | undefined {
  if (!rules) return undefined;
  const connected = rules.connections.filter((c) => c.connected);
  const needsSignal = connected.filter((c) => c.signal === "needed" || c.signal === "needs_primary_goal");
  return [
    { id: "ad_account", label: "Connect an ad account", done: connected.length > 0, href: CONNECT_AD_ACCOUNT_HREF },
    { id: "time_zone", label: "Set your business time zone", done: !!rules.guardrails.timeZone, href: "/dashboard/settings" },
    { id: "result_signal", label: "Choose what counts as a result on each channel", done: connected.length > 0 && needsSignal.length === 0, href: TRACKING_ROUTE },
    { id: "plan", label: "Start your plan", done: !!rules.mandate, href: FIRST_RUN_ROUTE },
  ];
}

/** How many steps are left (undefined while unknown). */
export function stepsLeft(steps: SetupStep[] | undefined): number | undefined {
  return steps ? steps.filter((s) => !s.done).length : undefined;
}

export const stepsLeftWords = (n: number) => `${n} ${n === 1 ? "step" : "steps"} left`;
