/** The composer's own limit (the textarea's maxLength), and the one the api's offer link is cut to. */
export const SAY_MAX = 600;
/**
 * ★A starting sentence from the address (`?say=`, set by Home's offer ideas, 2026-12-23): anything that is not a string is dropped, the rest is trimmed and capped at 600.
 * It only fills the box. It is text in a textarea, never HTML, and nothing is sent until the merchant presses the button.
 */
export function cleanSay(v: unknown): string {
  return typeof v === "string" ? v.trim().slice(0, SAY_MAX) : "";
}
