import type { QueryClient } from "@tanstack/react-query";

/** Everything on the Drive tabs that lists files or counts bytes: one place, so a move, a restore or an upload refreshes all of it (the tab counts included). */
export const DRIVE_KEYS: ReadonlyArray<readonly string[]> = [["drive", "files"], ["drive", "trash"], ["drive", "cleanup"], ["drive", "summary"], ["storage-usage"]];

export function invalidateDrive(qc: QueryClient): void {
  for (const key of DRIVE_KEYS) void qc.invalidateQueries({ queryKey: key });
}
