"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { useCreateBrief, usePatchBrief } from "@/hooks/use-studio-flow";
import type { EasyPlan } from "@/lib/api/studio-easy";
import { briefFromPlan, patchFromPlan } from "@/lib/studio-easy";
import { isNotReleased } from "@/lib/studio-flow";

/** A draft that moved on (made elsewhere, put away) is left alone and a new one is made. */
const gone = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.code === "BRIEF_LOCKED" || e.code === "STATE_CONFLICT");

/**
 * The plan on screen, saved as ONE draft brief (free), because the price of a press is asked of a saved plan: changing the plan changes that draft, so looking through
 * suggestions leaves one draft and not one per suggestion. One save at a time; the newest plan is sent next. `synced` is true when the api holds this plan.
 */
export function useEasyDraft({
  plan,
  creativeId,
  enabled,
  onCreated,
  ads = false,
  draftStyle,
}: {
  plan: EasyPlan | undefined;
  creativeId: string | undefined;
  enabled: boolean;
  onCreated: (id: string) => void;
  /** Designed ads are on: a new draft says so. */
  ads?: boolean;
  /** The style the api holds for `creativeId`. */
  draftStyle?: string;
}) {
  const create = useCreateBrief();
  const patch = usePatchBrief(creativeId);
  const snapshot = plan ? JSON.stringify(briefFromPlan(plan, false, ads)) : "";
  const wantsAd = !!plan && briefFromPlan(plan, false, ads).style === "ad";
  /** Drafts made here as designed ads, before the api has been read back. */
  const made = useRef(new Set<string>());
  const [saved, setSaved] = useState<{ id: string; snapshot: string } | null>(null);
  const [failed, setFailed] = useState<{ snapshot: string; notReleased: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const synced = !!creativeId && saved?.id === creativeId && saved.snapshot === snapshot;

  // The newest callback without making it a reason to save again.
  const created = useRef(onCreated);
  useEffect(() => {
    created.current = onCreated;
  });

  useEffect(() => {
    if (!enabled || !plan || saving || synced || failed?.snapshot === snapshot) return;
    void (async () => {
      setSaving(true);
      // ★From the moment a save is sent, what the api holds is unknown: nothing counts as saved (so nothing is priced or pressed) until it answers, however the plan moves meanwhile.
      setSaved(null);
      try {
        let id = creativeId;
        // ★`style` is sent only when a brief is made: a draft saved without it is left as it is, and a designed one is made.
        if (id && wantsAd && draftStyle !== "ad" && !made.current.has(id)) id = undefined;
        if (id) {
          try {
            await patch.mutateAsync(patchFromPlan(plan));
          } catch (e) {
            if (!gone(e)) throw e;
            id = undefined;
          }
        }
        if (!id) {
          id = (await create.mutateAsync(briefFromPlan(plan, false, ads))).creativeId;
          if (wantsAd) made.current.add(id);
          created.current(id);
        }
        setSaved({ id, snapshot });
        setFailed(null);
      } catch (e) {
        setFailed({ snapshot, notReleased: isNotReleased(e) });
      } finally {
        setSaving(false);
      }
    })();
    // The plan is read through its snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, snapshot, creativeId, saving, synced, failed]);

  return {
    snapshot,
    synced,
    failed: failed?.snapshot === snapshot && !failed.notReleased,
    notReleased: failed?.snapshot === snapshot && failed.notReleased,
    retry: () => setFailed(null),
  };
}
