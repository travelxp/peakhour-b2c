import { ApiError } from "@/lib/api";

/** Why the list did not load, by what the api said: never a bare "still being read" for a problem that is not that. */
export function loadReason(error: unknown): string {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 400) return "Pick a business from the switcher to see its sources.";
  if (status === 401) return "Your session ended. Reload the page to sign in again.";
  if (status === 403) return "You don't have access to this business's sources. Ask its owner or an admin.";
  if (status >= 500) return "Peakhour had a problem reading them just now. They are still being read; try again in a moment.";
  return "Check your connection and try again. Your sources are still being read.";
}
