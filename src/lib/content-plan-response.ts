/** What a plain-JSON answer from Get Ideas or Plan Week means for the page. */
export type PlanJsonVerdict =
  | { kind: "complete"; count: number; ideas: { topic: string }[] }
  | { kind: "error"; message: string }
  | { kind: "none" };

/**
 * Get Ideas answers `{ data: { suggestions } }`; Plan Week answers `{ data: { plan } }`, where only the days that were saved (an `_id`) count and an empty plan was not
 * charged. An error body, or a failed response with no body, is an error.
 */
export function planJsonVerdict(json: unknown, ok: boolean): PlanJsonVerdict {
  const body = (json ?? {}) as { data?: { suggestions?: unknown; plan?: unknown }; error?: { message?: unknown } };
  if (Array.isArray(body.data?.suggestions)) {
    const ideas = (body.data.suggestions as Array<{ topic?: unknown }>).map((s) => ({ topic: typeof s?.topic === "string" ? s.topic : "" }));
    return { kind: "complete", count: ideas.length, ideas };
  }
  if (body.data && "plan" in body.data) {
    const saved = (Array.isArray(body.data.plan) ? (body.data.plan as Array<{ _id?: unknown; topic?: unknown }>) : []).filter((p) => !!p?._id && typeof p.topic === "string");
    if (saved.length > 0) return { kind: "complete", count: saved.length, ideas: saved.map((p) => ({ topic: p.topic as string })) };
    return { kind: "error", message: "No plan could be made this time, and nothing was charged. Try again in a moment." };
  }
  if (body.error) return { kind: "error", message: typeof body.error.message === "string" && body.error.message ? body.error.message : "Failed" };
  if (!ok) return { kind: "error", message: "Something went wrong. Try again in a moment." };
  return { kind: "none" };
}
