"use client";

import { useAuth } from "@/providers/auth-provider";
import { driveAbilities } from "@/lib/drive/files-state";

/** What a viewer sees beside a Pause they cannot press (the api refuses a pause below the editor role, so the control says so first). */
export const VIEWER_PAUSE_NOTE = "Viewers can't pause an ad. Ask an editor, an admin or an owner.";

/**
 * May the signed-in member pause an ad: an editor, admin or owner (the api's own rule for a pause). `undefined` ONLY while the organisations load, so a control is enabled and
 * silent for that moment (no flash), and `false` once the role is known to be a viewer.
 */
export function useCanPause(): boolean | undefined {
  const { orgs, org } = useAuth();
  if (!orgs || orgs.length === 0) return undefined;
  return driveAbilities(orgs.find((o) => o._id === org?._id)?.role).canEdit;
}
