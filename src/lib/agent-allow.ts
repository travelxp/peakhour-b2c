/** What "Save paused" says it does. Kept for the confirm copy on the plan; it is never a token: only `data-agent-free` frees a control. */
export const PAUSE_SENTENCE = "Saves the plan paused. Nothing is created on any channel and nothing spends.";

/** The one attribute that lets an agent press a control with no person. Put it only on controls that spend nothing and change nothing that matters: navigation, Save paused, tabs, filters. */
export const AGENT_FREE_ATTR = "data-agent-free";

const fold = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** True when every control the step names carries `data-agent-free`. No match, or any unmarked match, is false: fail closed. */
export function pressIsFree(names: string[]): boolean {
  if (typeof document === "undefined") return false;
  const wanted = names.map(fold).filter(Boolean);
  if (!wanted.length) return false;
  const controls = Array.from(document.querySelectorAll<HTMLElement>("button, [role=button], a[href], [role=tab], [role=menuitem]")).filter((el) => {
    if (el.closest("[inert], [data-agent-hidden]")) return false;
    const by = el.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    const name = fold(el.getAttribute("aria-label") ?? (by?.trim() ? by : el.textContent ?? ""));
    return wanted.includes(name) || wanted.includes(fold(el.textContent ?? ""));
  });
  return controls.length > 0 && controls.every((el) => !!el.closest(`[${AGENT_FREE_ATTR}]`));
}

/**
 * The `allow` for `createAgent`, FAIL CLOSED. Filling a field or picking an option runs. A step with a confirm sentence (anything that spends, and Start above all)
 * waits for `ask`, the person's answer; with no `ask` it is refused. A press runs with no person only when its control carries `data-agent-free`; every other press
 * (a priced Suggest a reply, Regenerate, a follow-up chip, an unmarked button) asks the person the same way.
 */
export function planAgentAllow(ask?: (sentence: string) => boolean | Promise<boolean>) {
  return (step: { confirm?: string; action?: string; label?: string; args?: unknown[] }): boolean | Promise<boolean> => {
    if (step.confirm) return ask ? ask(step.confirm) : false;
    if (step.action !== "press") return true;
    const names = [step.label ?? "", ...(typeof step.args?.[0] === "string" ? [step.args[0] as string] : [])];
    if (pressIsFree(names)) return true;
    return ask ? ask(`Press "${names.filter(Boolean).join(" / ") || "a button"}" on this page`) : false;
  };
}

// The production bridge (lib/page-agent.ts) is created with `allow` = this, asking the person in PageAgentConfirm.
