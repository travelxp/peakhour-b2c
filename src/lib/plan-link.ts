/**
 * A Growth plan's id as it travels in a link (`?plan=`) and in a brief (`brief.planId`). ★THE ONE PLACE it is checked: Studio's plan screen, its creative page and the plan's "Made in Studio" list
 * all use these, so an id that is not an id is neither sent to the api nor linked.
 */
const PLAN_ID = /^[a-f0-9]{24}$/i;

export const validPlanId = (id: string | undefined | null): string | null => (id && PLAN_ID.test(id) ? id : null);

/** The plan editor that is mounted: where "Back to the plan" goes. */
export const planEditorHref = (planId: string): string => `/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(planId)}`;
