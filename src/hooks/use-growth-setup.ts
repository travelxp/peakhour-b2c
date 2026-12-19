"use client";

import { useGrowthV2Rules } from "@/lib/api/growth-v2";
import { setupSteps, stepsLeft, type SetupStep } from "@/lib/growth-setup";

/**
 * The steps before Growth runs properly, from the rules the sidebar and every Growth page already read (no extra request). `steps` is undefined while the rules load,
 * fail, or are only a preview sample: a count is never guessed.
 */
export function useGrowthSetup(): { steps: SetupStep[] | undefined; left: number | undefined } {
  const rules = useGrowthV2Rules();
  const steps = setupSteps(rules.data && !rules.data.preview ? rules.data.data : undefined);
  return { steps, left: stepsLeft(steps) };
}

/** Just the count, for the sidebar badge. */
export function useGrowthSetupLeft(): number | undefined {
  return useGrowthSetup().left;
}
