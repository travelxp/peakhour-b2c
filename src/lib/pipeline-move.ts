/**
 * Which call a drag on the idea board makes (FX-ROLES). Review and approval each carry a person's check (who submitted, who may approve), so the api refuses to
 * move a card into Review or in or out of Approved with a plain status change: a drop into Review submits it, a drop into Approved approves it, and every other
 * move is the plain status change. Moving a card OUT of Approved is not a drag: it is refused here before any call.
 */
export type PipelineMove = { kind: "call"; method: "post" | "patch"; path: string; body?: { status: string } } | { kind: "refused"; message: string };

export const OUT_OF_APPROVED_MESSAGE = "An approved item can't be dragged back. Open it to change it.";

export function pipelineMove(ideaId: string, from: string, to: string): PipelineMove {
  const base = `/v1/content/ideas/${ideaId}`;
  if (to === "archived") return { kind: "call", method: "patch", path: `${base}/status`, body: { status: to } };
  if (from === "approved") return { kind: "refused", message: OUT_OF_APPROVED_MESSAGE };
  if (to === "review") return { kind: "call", method: "post", path: `${base}/submit-review` };
  if (to === "approved") return { kind: "call", method: "post", path: `${base}/approve` };
  return { kind: "call", method: "patch", path: `${base}/status`, body: { status: to } };
}
