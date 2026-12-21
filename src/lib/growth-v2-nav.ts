/**
 * Growth v2 navigation: setup first (GM-2), then the screens, and the sub-tabs that
 * hold the pages that predate them (plan 1, U0).
 *
 * ★PURE, SO IT CAN BE TESTED WITHOUT A SIDEBAR. The dashboard layout renders
 * what `growthNav` returns; whether the full list or the two setup entries show is decided here, from the
 * mandate state, not inside JSX.
 */

export const GROWTH_HOME = "/dashboard/growth";

/** PL-3: every goal of the plan, with Add, Edit and End. */
export const GOALS_ROUTE = `${GROWTH_HOME}/goals`;

export interface GrowthNavSub {
  href: string;
  label: string;
  /** Extra path prefixes that light this entry up (a sub-tab's pages, a linked page). */
  matches?: string[];
  /** The sidebar can render a count here; Growth's entries carry none. */
  badge?: undefined;
}

/** GH-home: the steps before Growth runs properly (connect, time zone, result signal, plan). Listed right after Home; its badge counts the steps left and hides when none are. */
export const GET_STARTED_ROUTE = `${GROWTH_HOME}/get-started`;

/** The first-run wizard. Not in the nav any more (GM-2): Growth home starts it. */
export const FIRST_RUN_ROUTE = `${GROWTH_HOME}/start`;

/**
 * Whether the engine has a mandate, as the nav needs to know it.
 *
 * - `present`: a mandate exists, so setup has done its job.
 * - `absent`: the rules route answered and there is no mandate.
 * - `not_built`: the rules route is still a 501 (no lane has built it), so no mandate can exist yet.
 * - `unknown`: loading, or an error. ★NOT "not set up": it shows the same two setup entries only so the nav never flashes the
 *   full list and collapses, and an error is never read as an answer (Console Blueprint S1).
 */
export type MandateState = "present" | "absent" | "not_built" | "unknown";

/**
 * The mandate state from the rules query result. A preview (501 NOT_BUILT) is
 * `not_built`, whatever mandate the sample carries: the sample is not this
 * business's.
 */
export function mandateStateOf(rules: { preview: boolean; data: { mandate?: unknown } } | undefined): MandateState {
  if (!rules) return "unknown";
  if (rules.preview) return "not_built";
  return rules.data.mandate ? "present" : "absent";
}

/** True only when the api ANSWERED that there is no plan: the one case a Growth page may send the person to Get started. */
export function isNotSetUp(state: MandateState): boolean {
  return state === "absent" || state === "not_built";
}

/** Console redesign: the Growth routes. The pre-v2 routes (ads, channels, rules, learning) only redirect to these. */
export const DECISIONS_ROUTE = `${GROWTH_HOME}/decisions`;
/** Where a person connects an ad account. Here (not in growth-v2-setup) so the sidebar's setup badge does not bundle the ads channel helpers. */
export const CONNECT_AD_ACCOUNT_HREF = "/dashboard/integrations";

export const CAMPAIGNS_ROUTE = `${GROWTH_HOME}/campaigns`;
export const WORKING_ROUTE = `${GROWTH_HOME}/working`;

/**
 * GM-2: setup comes first. With a plan, the whole Growth nav: Home, Get started (GH-home: its badge is the steps left), Decisions, Campaigns, What's working, Goals (Console
 * redesign, MAP A2). Without one (or while that is still being asked), only the two ways in: Get started (Growth home), and
 * Campaigns (a manual campaign needs no setup). First run is no entry of its own: Get started starts it.
 *
 * The pre-redesign routes (Ad campaigns, Ad channels, Rules, Learning) are redirects now, so no entry needs `matches` for them;
 * the audiences, creatives and tracking pages sit under Campaigns' own path.
 */
export function growthNav(state: MandateState): GrowthNavSub[] {
  const campaigns: GrowthNavSub = {
    href: CAMPAIGNS_ROUTE,
    label: "Campaigns",
  };
  if (state !== "present") {
    return [{ href: GROWTH_HOME, label: "Get started", matches: [FIRST_RUN_ROUTE] }, campaigns];
  }
  return [
    { href: GROWTH_HOME, label: "Home", matches: [FIRST_RUN_ROUTE] },
    { href: GET_STARTED_ROUTE, label: "Get started" },
    { href: DECISIONS_ROUTE, label: "Decisions" },
    campaigns,
    { href: WORKING_ROUTE, label: "What's working" },
    { href: GOALS_ROUTE, label: "Goals" },
  ];
}

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(prefix + "/");

/**
 * The one entry that is active for `pathname`: the one with the longest matching
 * prefix across its `href` and `matches`. "Growth home" (`/dashboard/growth`) is a
 * prefix of every other Growth page, and must lose to the more specific entry.
 */
export function activeSubHref(pathname: string, subs: Array<{ href: string; matches?: string[] }>): string | undefined {
  let best: { href: string; len: number } | undefined;
  for (const sub of subs) {
    for (const prefix of [sub.href, ...(sub.matches ?? [])]) {
      if (under(pathname, prefix) && (!best || prefix.length > best.len)) best = { href: sub.href, len: prefix.length };
    }
  }
  return best?.href;
}
