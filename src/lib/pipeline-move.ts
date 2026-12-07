/**
 * Which call a drag on the idea board makes (FX-ROLES). Review and approval each carry a person's check (who submitted, who may approve), so the api refuses to
 * move a card into Review or in or out of Approved with a plain status change: a drop into Review submits it, a drop into Approved approves it, and every other
 * move is the plain status change. Taking a card back from Review is the SUBMITTER's to do (a withdraw); anyone else sends it back with Request changes, which
 * needs notes and so is not a drag. Moving a card out of Approved, or back to Approved from Scheduled, is refused here before any call.
 */
export type PipelineMove = { kind: "call"; method: "post" | "patch"; path: string; body?: { status: string } } | { kind: "refused"; message: string };

export const OUT_OF_APPROVED_MESSAGE = "An approved item can't be dragged back. Open it to change it.";
export const SCHEDULED_TO_APPROVED_MESSAGE = "A scheduled item can't be dragged back to Approved. Open it to change its schedule.";
export const NOT_SUBMITTER_MESSAGE = "Only the person who submitted this can take it back. Open it and use Request changes.";

/** Who is dragging and who submitted the card, when the board knows both (an unknown is left to the api to decide). */
export type MoveContext = { me?: string | null; submittedById?: string | null };

export function pipelineMove(ideaId: string, from: string, to: string, ctx: MoveContext = {}): PipelineMove {
  const base = `/v1/content/ideas/${ideaId}`;
  const patch: PipelineMove = { kind: "call", method: "patch", path: `${base}/status`, body: { status: to } };
  if (to === "archived") return patch;
  if (from === "approved") return { kind: "refused", message: OUT_OF_APPROVED_MESSAGE };
  if (from === "scheduled" && to === "approved") return { kind: "refused", message: SCHEDULED_TO_APPROVED_MESSAGE };
  if (to === "review") return { kind: "call", method: "post", path: `${base}/submit-review` };
  if (to === "approved") return { kind: "call", method: "post", path: `${base}/approve` };
  if (from === "review" && to === "writing" && ctx.me && ctx.submittedById && ctx.me !== ctx.submittedById) return { kind: "refused", message: NOT_SUBMITTER_MESSAGE };
  return patch;
}
