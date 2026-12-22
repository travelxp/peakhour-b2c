"use client";

import { useGrowthV2RulesForShell } from "@/lib/growth-v2-rules-shell";
import { setupSteps, stepsLeft, type SetupStep } from "@/lib/growth-setup";

/**
 * The steps before Growth runs properly, from the rules the sidebar and every Growth page already read (no extra request). `steps` is undefined while the rules load,
 * fail, or are only a preview sample: a count is never guessed.
 */
export function useGrowthSetup(): { steps: SetupStep[] | undefined; left: number | undefined } {
  // The shell's read of the same query (same key and options as useGrowthV2Rules), so the sidebar badge does not bundle the Growth api module.
  const rules = useGrowthV2RulesForShell();
  const steps = setupSteps(rules.data && !rules.data.preview ? rules.data.data : undefined);
  return { steps, left: stepsLeft(steps) };
}

/** Just the count, for the sidebar badge. */
export function useGrowthSetupLeft(): number | undefined {
  return useGrowthSetup().left;
}
