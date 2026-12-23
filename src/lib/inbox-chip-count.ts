/**
 * The count on the Inbox's "Needs you" chip and tab. ★A COUNT ONLY WHEN IT IS KNOWN, and never for a queue the person does not look after (Settings > Team): `hidden` (the answer's `alsoWaitingHidden` names "inbox") gives no count at all, whatever number the answer still carries. Pure.
 */
export function needsYouChipCount(a: { chipKey: string; hidden: boolean; alsoInbox: number | null; complete: boolean; rowCount: number }): number | null {
  if (a.chipKey === "needs_you" && a.hidden) return null;
  if (a.chipKey === "needs_you" && typeof a.alsoInbox === "number") return a.alsoInbox;
  return a.complete ? a.rowCount : null;
}

/** The tab's count: the chip's own when it is the active one and known, else the answer's, and nothing when the queue is hidden. */
export function needsYouTabCount(a: { chipKey: string; chipCount: number | null; hidden: boolean; alsoInbox: number | null }): number | null {
  if (a.chipKey === "needs_you" && a.chipCount !== null) return a.chipCount;
  return a.hidden ? null : a.alsoInbox;
}
