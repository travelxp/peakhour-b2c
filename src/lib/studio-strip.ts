import { peaksWord } from "@/lib/activity";
import { STUDIO_COPY } from "@/lib/studio-copy";

/**
 * The running-jobs strip (UX spec 4.4): which of the running background jobs are Studio's, the line each one reads, and which have just finished.
 * A Studio job row names its creative (`creativeId`, api CS-UI-5), and the strip links there; a batch of many products links to its own page
 * (`batchId`); a row with neither links to the Studio home.
 */

export type StudioJobKind = "previews" | "final" | "extend" | "other";

export interface StudioJob {
  id: string;
  kind: StudioJobKind;
  name: string;
  done: number | null;
  total: number | null;
  /** The creative the job works on; null for a job that names none. */
  creativeId: string | null;
  /** The batch it makes; null for a job of one creative. */
  batchId: string | null;
  /** It only prepares a batch's photos: its end is not "your previews are ready". */
  photosOnly: boolean;
  /** Stop does not cut it short: it finishes and is charged. */
  stopFinishes: boolean;
}

const JOB_KIND_OF: Record<string, StudioJobKind> = { creative_previews: "previews", creative_batch: "previews", creative_final: "final", creative_extend: "extend" };

interface JobRowLike {
  _id: string;
  kind: string;
  displayName?: string;
  creativeId?: string;
  batchId?: string;
  photosOnly?: boolean;
  stopFinishes?: boolean;
  progress?: { totalUnits: number; processedUnits: number };
}

/** The Studio jobs among the running ones, with the api's own plain name for each (it says "Making another background" for one press). */
export function studioJobs(rows: ReadonlyArray<JobRowLike>): StudioJob[] {
  return rows
    .filter((j) => j.kind in JOB_KIND_OF)
    .map((j) => {
      const kind = JOB_KIND_OF[j.kind]!;
      const total = j.progress && j.progress.totalUnits > 0 ? j.progress.totalUnits : null;
      return {
        id: j._id,
        kind,
        name: j.displayName?.trim() || STUDIO_COPY.strip.names[kind],
        done: total === null || !j.progress ? null : Math.min(total, Math.max(0, j.progress.processedUnits)),
        total,
        creativeId: j.creativeId ?? null,
        batchId: j.batchId ?? null,
        photosOnly: j.photosOnly === true,
        stopFinishes: j.stopFinishes === true,
      };
    });
}

/** The strip's line for one job: "Making your previews · 2 of 4 ready", or just the name while no count is known. */
export const jobLine = (j: StudioJob): string =>
  j.total !== null && j.done !== null ? STUDIO_COPY.strip.line(j.name, j.done, j.total) : STUDIO_COPY.strip.lineNoCount(j.name);

/** What a pressed Stop costs, from the api's own answer to that press (`stopCharges`). Without one, no figure is claimed. */
export function stoppedLine(job: Pick<StudioJob, "stopFinishes">, stopCharges: number | undefined): string {
  if (stopCharges === undefined) return STUDIO_COPY.strip.stoppedPlain;
  if (stopCharges <= 0) return STUDIO_COPY.strip.stopped(null);
  return job.stopFinishes ? STUDIO_COPY.strip.stopFinishes(peaksWord(stopCharges)) : STUDIO_COPY.strip.stopped(peaksWord(stopCharges));
}

/** The jobs that were running before and are not any more (finished, failed or stopped: the caller checks which). */
export function finishedJobs(before: ReadonlyArray<StudioJob>, now: ReadonlyArray<StudioJob>): StudioJob[] {
  const live = new Set(now.map((j) => j.id));
  return before.filter((j) => !live.has(j.id));
}

// ── Where the work is ──────────────────────────────────────────────────────────────────────────────────────

/** Where a job's work is seen: a batch on its own page, finals on the Shortlist (one press can make several, from several creatives), the rest on their creative, or the Studio home when the job names none. */
export function workHref({ kind, creativeId, batchId }: Pick<StudioJob, "kind" | "creativeId" | "batchId">, paths: { home: string; shortlist: string; creative: (id: string) => string; batch: (id: string) => string }): string {
  if (batchId) return paths.batch(batchId);
  if (kind === "final") return paths.shortlist;
  return creativeId ? paths.creative(creativeId) : paths.home;
}
