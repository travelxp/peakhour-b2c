import type { QueryClient } from "@tanstack/react-query";
import { editorFor } from "@/hooks/use-ad-edits";
import { ApiError } from "@/lib/api";
import { studioApi, type CreativeView, type ShortlistItem } from "@/lib/api/creative-studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { ADS_COPY } from "@/lib/studio-easy-copy";
import { wordsStuck } from "@/lib/studio-stuck";

/** Why nothing was bought, and the ad to open where that helps. */
export interface Stopped {
  item?: ShortlistItem;
  line: string;
  /** The ad found to be being made already. */
  running?: string;
}

/** One creative as read just before a press: what is there now, or why it could not be read. */
interface Read {
  view?: CreativeView;
  error?: unknown;
}

/**
 * ★NOTHING IS BOUGHT PAST A CHANGE, from wherever it is pressed: a designed ad's unsaved edits are saved, then each look is read again. Any one that is not as it was
 * shown stops the whole press and is named, so one changed ad never fails the others without saying why. Throws when it could not be checked: that is not a yes.
 */
export async function checkBeforeBuying(qc: QueryClient, chosen: ShortlistItem[]): Promise<Stopped | undefined> {
  const untitled = STUDIO_COPY.shortlist.untitled;
  const ads = chosen.filter((i) => i.ad);
  const saved = await Promise.all(ads.map((i) => editorFor(qc, i.creativeId, i.previewId).flush()));
  const unsaved = ads.find((_, k) => !saved[k]);
  if (unsaved) return { item: unsaved, line: ADS_COPY.blockedUnsaved(unsaved.headline || untitled) };
  // ★Each creative is read on its own: one that is not there names its ad, and does not fail the others without a word.
  const reads = new Map(
    await Promise.all(
      [...new Set(ads.map((i) => i.creativeId))].map(async (id): Promise<[string, Read]> => {
        try {
          return [id, { view: await studioApi.creative(id) }];
        } catch (error) {
          return [id, { error }];
        }
      }),
    ),
  );
  const isGone = (e: unknown) => e instanceof ApiError && e.status === 404;
  const missing = ads.find((i) => isGone(reads.get(i.creativeId)!.error));
  if (missing) return { line: `${missing.headline || untitled}: ${STUDIO_COPY.refusal.gone}` };
  // Any other read that failed: nothing is known, so it is tried again.
  for (const r of reads.values()) if (r.error) throw r.error;
  let priceChanged = false;
  for (const item of ads) {
    const look = reads.get(item.creativeId)!.view?.previews.find((x) => x.id === item.previewId);
    const named = (why: string) => `${item.headline || untitled}: ${why}`;
    // The heart lapsed (a link approval ended): it is the merchant's to give again.
    if (look && (look.state === "ready" || (look.state === "shortlisted" && !look.liked))) return { line: named(STUDIO_COPY.refusal.notApproved) };
    // One of several being made stops them all, and it is said so.
    if (look?.state === "finalizing" && chosen.length > 1) return { line: STUDIO_COPY.shortlist.alreadyOne(item.headline || untitled), running: item.previewId };
    if (look?.state !== "shortlisted") return { line: named(look?.state === "finalizing" ? STUDIO_COPY.refusal.alreadyRunning : STUDIO_COPY.refusal.conflict) };
    if (wordsStuck(look.ad)) return { item, line: named(look.ad!.finalRefused!.message) };
    // The words are set again, at their price, for an ad that did not need it when the price was shown (or the other way round).
    if (!!look.ad?.needsReset !== (!!item.ad?.needsReset && !wordsStuck(item.ad))) priceChanged = true;
  }
  return priceChanged ? { line: STUDIO_COPY.refusal.priceChangedNoFigure } : undefined;
}
