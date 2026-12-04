"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useGrowthV2Rules } from "@/lib/api/growth-v2";
import { GROWTH_HOME, isNotSetUp, mandateStateOf } from "@/lib/growth-v2-nav";

/**
 * GM-2: a Growth page that has nothing to show without a plan sends a direct visit to Get started, so nothing renders empty.
 *
 * ★ONLY AN ANSWER OF "NO PLAN" REDIRECTS. While the rules read is loading nothing renders (so a refused screen never flashes), and
 * when it ERRORS the page renders as it always has, with its own error handling: an error is not "not set up" (Console Blueprint S1).
 *
 * NOT for a page the wizard or a manual campaign needs: Autonomy settings (the business time zone, and "Open Autonomy" from a refused
 * create), its Audiences and Your Business tabs, and Ad creatives and Signals stay reachable without a plan.
 */
export function RequirePlan({ children }: { children: React.ReactNode }) {
  const rules = useGrowthV2Rules();
  const router = useRouter();
  const notSetUp = isNotSetUp(mandateStateOf(rules.data));
  useEffect(() => {
    if (notSetUp) router.replace(GROWTH_HOME);
  }, [notSetUp, router]);
  if (notSetUp || rules.isPending) return null;
  return <>{children}</>;
}
