/** What "Save paused" says it does. It spends nothing and creates nothing, so an agent may press it without a person. */
export const PAUSE_SENTENCE = "Saves the plan paused. Nothing is created on any channel and nothing spends.";

/**
 * The `allow` for `createAgent` on the campaign plan. A step with no confirm sentence runs. "Save paused" is the one confirm that needs no person (it spends
 * nothing). Everything else, Start above all (it spends), waits for `ask`, the person's answer; with no `ask` it is refused.
 */
export function planAgentAllow(ask?: (sentence: string) => boolean | Promise<boolean>) {
  return (step: { confirm?: string }): boolean | Promise<boolean> => {
    if (!step.confirm || step.confirm === PAUSE_SENTENCE) return true;
    return ask ? ask(step.confirm) : false;
  };
}

// The production bridge (lib/page-agent.ts) is created with `allow` = this, asking the person in PageAgentConfirm.
