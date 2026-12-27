import { api } from "@/lib/api";

/** The idea statuses Plan's Ideas list holds: ideas not started. One definition for the page and the prefetch that warms it (kept tiny so the shared nav code stays light). */
export const NOT_STARTED_STATUSES: ReadonlySet<string> = new Set(["brainstorm", "planned"]);

export async function readNotStartedIdeas<T extends { status?: string }>(): Promise<T[]> {
  return (await api.get<T[]>("/v1/content/ideas?stage=idea")).filter((i) => !i.status || NOT_STARTED_STATUSES.has(i.status));
}
