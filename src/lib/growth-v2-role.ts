/**
 * Who may start or change the Growth plan in the app (GM-3). The api decides (`hasRole(principal, "admin")`); this only says it first,
 * so the button is off with a reason instead of a 403. A viewer or an editor sees "Only an owner or admin can start the plan."
 */
export const CANNOT_START_PLAN = "Only an owner or admin can start the plan.";

export function canSpendRole(role: string | undefined): boolean {
  return role === "owner" || role === "admin";
}
