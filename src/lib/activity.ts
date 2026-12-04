/**
 * Activity (Console redesign): pure helpers for the page that shows what is running, what Peakhour did and what failed.
 */
import type { Job } from "@/hooks/use-jobs";
import type { Pillar } from "@/hooks/use-needs-you";

/** The pillar chips of the work log: "All" plus the pillars that have a work source today. */
export const ACTIVITY_PILLARS: ReadonlyArray<{ key: "all" | Pillar; label: string }> = [
  { key: "all", label: "All" },
  { key: "content", label: "Content" },
  { key: "growth", label: "Growth" },
  { key: "commerce", label: "Commerce" },
  { key: "presence", label: "Presence" },
  { key: "inbox", label: "Inbox" },
];

/** Read the `?pillar=` chip; anything unknown is All. */
export function parsePillarParam(value: string | null | undefined): "all" | Pillar {
  return ACTIVITY_PILLARS.some((p) => p.key === value) ? (value as "all" | Pillar) : "all";
}

/** The job sentence the rows read: its own name, else the kind made readable. */
export function jobTitle(job: Pick<Job, "displayName" | "kind">): string {
  if (job.displayName) return job.displayName;
  switch (job.kind) {
    case "content_analyse": return "Re-analysing content library";
    case "tag_drafts": return "Tagging batch";
    case "voice_card_refresh": return "Refreshing brand voice";
    case "beehiiv_sync_full": return "Syncing Beehiiv";
    default: return job.kind.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

export function isRunning(job: Pick<Job, "status">): boolean {
  return job.status === "running" || job.status === "pending";
}

/** Where the work that failed is started from, so "Try again" lands where the same work can be run. null when the kind has no known home. */
export function retryHome(job: Pick<Job, "kind" | "creativeId">): { href: string; label: string } | null {
  if (job.creativeId) return { href: "/dashboard/studio", label: "Open Studio" };
  switch (job.kind) {
    case "content_analyse":
    case "tag_drafts":
    case "voice_card_refresh":
      return { href: "/dashboard/content", label: "Open Content" };
    case "beehiiv_sync_full":
      return { href: "/dashboard/content/beehiiv", label: "Open Beehiiv" };
    default:
      return null;
  }
}

/**
 * The detail of a failed job. The api gives no reason and no charge for a job (`projectJobForUser` drops `lastError`), so the page says that
 * rather than guessing: it does not claim a charge or a refund. "Try again" is a link to where the work is run, never a button that does nothing.
 */
export function failedJobDetail(job: Pick<Job, "kind" | "creativeId" | "finishedAt">): { what: string; charged: string; retry: { href: string; label: string } | null } {
  return {
    what: "This did not finish. The reason is not shown here yet.",
    charged: "Whether you were charged is not shown here yet. Peaks > Charges lists every charge.",
    retry: retryHome(job),
  };
}
