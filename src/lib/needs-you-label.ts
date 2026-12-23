/**
 * The words on the header's "Needs you" pill, in one place so the desktop pill, the phone bar and the tests agree.
 *
 * ★THREE STATES, NEVER A FOURTH. A count is a number (0 included: "Needs you · 0", the pill is always there), `null` when a
 * source could not be read ("Needs you · ?": a failed read is never shown as zero, rule E1), and while the first read is in
 * flight just "Needs you", so nothing flashes a wrong number.
 */
export function needsYouCount(total: number | null, status: "ok" | "error" | "loading"): string | null {
  if (total === null) return status === "loading" ? null : "?";
  return String(total);
}

/** "Needs you · 17", "Needs you · ?", or "Needs you" while loading. */
export function needsYouLabel(total: number | null, status: "ok" | "error" | "loading"): string {
  const n = needsYouCount(total, status);
  return n === null ? "Needs you" : `Needs you · ${n}`;
}

/** The sentence a screen reader gets for the pill. */
export function needsYouAria(total: number | null, status: "ok" | "error" | "loading"): string {
  const n = needsYouCount(total, status);
  if (n === null) return "Needs you: loading";
  if (n === "?") return "Needs you: the count could not be read. Open Home to see what is waiting.";
  return total === 0 ? "Needs you: nothing on the Home list. Inbox, Leads and Comments have their own counts in the menu" : `Needs you: ${total} ${total === 1 ? "thing is" : "things are"} waiting on you`;
}
