"use client";

import * as React from "react";
import type { CampaignPlan } from "@/lib/api/campaign-plan";
import { serverTime, startDeadline, startRunning } from "@/lib/plan-started";

/** The longest a browser timer can wait; a larger number fires at once. */
export const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * ★THE ONE CLOCK EVERY READER OF A START USES (round 9). It returns the SERVER's time: the `serverNow` of the read plus what has passed here since the read arrived (`receivedAt`, the query's
 * `dataUpdatedAt`). The caller passes it to `startStalled` and `startedHeadline`. It re-renders once when the soonest deadline of a running Start passes, so "Taking longer" appears without a reload.
 * A timer longer than a browser can wait is clamped and set again when it fires.
 */
export function useServerClock(plans: ReadonlyArray<Pick<CampaignPlan, "serverNow" | "start" | "status">>, receivedAt: number): number {
  const [local, setLocal] = React.useState(() => Date.now());
  // the read arrived at `receivedAt`, so the local time is at least that
  const recv = Number.isFinite(receivedAt) ? receivedAt : 0;
  const localNow = Math.max(local, recv);
  const first = plans.find((p) => p.serverNow);
  const serverNow = first ? serverTime(first, recv, localNow) : localNow;
  const next = plans
    .filter(startRunning)
    .map(startDeadline)
    .filter((d): d is number => d !== undefined && d > serverNow)
    .reduce<number | undefined>((soonest, d) => (soonest === undefined || d < soonest ? d : soonest), undefined);
  React.useEffect(() => {
    if (next === undefined) return;
    const t = setTimeout(() => setLocal(Date.now()), Math.min(MAX_TIMER_MS, Math.max(0, next - serverNow) + 50));
    return () => clearTimeout(t);
  }, [next, serverNow]);
  return serverNow;
}

/** The server's time for one plan's Start; `undefined` plan reads as the local time. */
export function useStartClock(plan: Pick<CampaignPlan, "serverNow" | "start" | "status"> | undefined, receivedAt: number): number {
  return useServerClock(plan ? [plan] : [], receivedAt);
}
