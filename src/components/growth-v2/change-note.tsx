"use client";

import { useCanSpend } from "@/hooks/use-can-spend";
import { changeNote } from "@/lib/growth-v2-role";

/** The one sentence about what saving a plan change does, for the signed-in role (GM-3). Nothing until the role is known. */
export function ChangeNote() {
  return <>{changeNote(useCanSpend())}</>;
}
