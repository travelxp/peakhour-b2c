"use client";

import { useState } from "react";

/**
 * The zone a schedule form works in (TZONE review): the caller's own, else the business's, SEEDED ONCE per business when its zone is first known and never again, and the person's own pick always wins.
 * ★A refetch or a late answer must not overwrite a zone somebody chose; a SWITCH to another business (`businessKey`) starts again from that business's own zone and drops the pick made for the other one.
 * `known` is false until a zone is given, read or picked: a form that makes a time out of it waits for that, and never schedules under a guessed UTC (`zone` is only a placeholder until then).
 */
export function useSeededZone(initial: string | undefined, business: string | null, businessKey: string | null = null): { zone: string; known: boolean; pick: (z: string) => void } {
  const [state, setState] = useState<{ key: string | null; picked: string | null; seeded: string | null }>({ key: businessKey, picked: null, seeded: null });
  let cur = state;
  // another business: everything held for the last one is dropped (state set during render, the documented way to reset on a prop change)
  if (state.key !== businessKey) {
    cur = { key: businessKey, picked: null, seeded: null };
    setState(cur);
  }
  // the first business zone is kept; a later one is ignored
  if (cur.seeded === null && business !== null) {
    cur = { ...cur, seeded: business };
    setState(cur);
  }
  const zone = cur.picked ?? initial ?? cur.seeded ?? business;
  return { zone: zone ?? "UTC", known: zone !== null, pick: (z) => setState((s) => ({ ...s, picked: z })) };
}
