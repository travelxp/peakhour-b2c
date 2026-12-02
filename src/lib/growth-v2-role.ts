/**
 * Who may start or change the Growth plan in the app (GM-3). The api decides (`hasRole(principal, "admin")`); this only says it first,
 * so the button is off with a reason instead of a 403. A viewer or an editor sees "Only an owner or admin can start the plan."
 *
 * ★THREE ANSWERS, NOT TWO: `true` (an owner or admin), `false` (anyone else), and `undefined` while the organisation is still loading.
 * An owner must never be told they cannot, nor an editor that their change applies, for the moment before the role is known: every
 * sentence below is empty or neutral for `undefined`.
 */
export const CANNOT_START_PLAN = "Only an owner or admin can start the plan.";

export type SpendRole = boolean | undefined;

export function canSpendRole(role: string | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** What saving a plan change does, for the role. Empty until the role is known. */
export function changeNote(canSpend: SpendRole): string {
  if (canSpend === true) return "A change you save applies right away.";
  if (canSpend === false) return "A change is confirmed on WhatsApp first.";
  return "";
}

/** The Describe-it box's promise about the draft it fills in. */
export function describeNote(canSpend: SpendRole): string {
  if (canSpend === true) return "Nothing changes in your plan until you save it.";
  if (canSpend === false) return "Nothing changes in your plan until you confirm it on WhatsApp.";
  return "Nothing changes in your plan until you confirm it.";
}

/** What to do with the form the draft filled in. */
export function checkItNote(canSpend: SpendRole): string {
  if (canSpend === true) return "Check it, change anything, then save it.";
  if (canSpend === false) return "Check it, change anything, then send it for confirmation.";
  return "Check it, change anything, then continue.";
}

/** When the End goal dialog says the goal stops spending. */
export function endGoalNote(label: string, canSpend: SpendRole): string {
  if (canSpend === true) return `${label} stops spending as soon as you end it.`;
  if (canSpend === false) return `${label} stops spending once you confirm on WhatsApp.`;
  return `${label} stops spending once the change is confirmed.`;
}

/** The dialogs' own default description and submit label for the role. */
export function dialogWords(canSpend: SpendRole): { description: string; label: string } {
  if (canSpend === true) return { description: "Your plan changes as soon as you save.", label: "Save change" };
  if (canSpend === false) return { description: "We send a link to your WhatsApp. Your plan changes only when you open it and enter the code.", label: "Send for confirmation" };
  return { description: "Review the change, then continue.", label: "Save change" };
}
