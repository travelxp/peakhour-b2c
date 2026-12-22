"use client";

import { useState } from "react";

/**
 * The zone a schedule form works in (TZONE review): the caller's own, else the business's, SEEDED ONCE when the business's is first known and never again, and the person's own pick always wins.
 * ★A refetch, a business switch or a late answer must not overwrite a zone somebody chose. `known` is false until a zone is given, read or picked: a form that makes a time out of it waits for that,
 * and never schedules under a guessed UTC (`zone` is only a placeholder until then).
 */
export function useSeededZone(initial: string | undefined, business: string | null): { zone: string; known: boolean; pick: (z: string) => void } {
  const [picked, setPicked] = useState<string | null>(null);
  const [seeded, setSeeded] = useState<string | null>(null);
  // the first business zone is kept (state set during render, the documented way to derive from a prop once); a later one is ignored
  if (seeded === null && business !== null) setSeeded(business);
  const zone = picked ?? initial ?? seeded ?? business;
  return { zone: zone ?? "UTC", known: zone !== null, pick: setPicked };
}
