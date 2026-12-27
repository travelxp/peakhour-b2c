/**
 * What the idea writer's auto-save may send (FX-ROLES). Only text the person CHANGED: an unchanged body, or one that just arrived from the server (a refresh that
 * pulled in someone else's edit, or the draft as it was opened), is never saved back, because the api reads any save of a draft in review as the saver's own edit.
 * `null` suspends auto-save (also once the text is finalized).
 */
export function autoSaveValue(input: { html: string; lastSyncedHtml: string; finalized: boolean }): string | null {
  if (input.finalized) return null;
  if (input.html === input.lastSyncedHtml) return null;
  return input.html;
}

/** The api's own sentence when a save lost a race (409: the draft changed under the editor), or null for any other failure. */
export function saveConflictMessage(error: unknown): string | null {
  const e = error as { status?: unknown; message?: unknown } | null;
  return e && e.status === 409 && typeof e.message === "string" && e.message ? e.message : null;
}
