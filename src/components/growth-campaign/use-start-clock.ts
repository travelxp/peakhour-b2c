"use client";

import * as React from "react";
import type { CampaignPlan } from "@/lib/api/campaign-plan";
import { START_POLL_LIMIT_MS } from "@/lib/plan-started";

/**
 * The time to judge a Start by. It re-renders ONCE when the ten-minute limit passes (`start.at` + the limit), so the "taking longer" line and the unlocked Back to the plan appear
 * without a reload, even when no new read lands. The caller passes the returned time to `startRunning` and friends.
 */
export function useStartClock(plan: Pick<CampaignPlan, "start"> | undefined): number {
  const [now, setNow] = React.useState(() => Date.now());
  const at = plan?.start?.at ? Date.parse(plan.start.at) : NaN;
  React.useEffect(() => {
    if (!Number.isFinite(at)) return;
    // one timer per Start: it fires at start.at + the limit (at once when that has passed) and takes the time again, so the page judges the Start by a fresh clock
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, at + START_POLL_LIMIT_MS - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [at]);
  return now;
}
