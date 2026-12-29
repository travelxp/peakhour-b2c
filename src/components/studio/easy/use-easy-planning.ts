"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { easyApi, type EasyPlan, type EasyPlanRequest, type EasyQuestion } from "@/lib/api/studio-easy";
import { EASY_COPY as C } from "@/lib/studio-easy-copy";

export interface Planning {
  request: EasyPlanRequest;
  /** Only what the stream said: never a line of our own. */
  lines: Array<{ key: string; text: string }>;
  question?: EasyQuestion;
  error?: string;
}

/**
 * One planning run at a time. Each line shown is one the api sent; Cancel aborts the request. `onPlan` gets the finished plan. A plan switched off on the api's side
 * (`CREATIVE_NOT_RELEASED`) sets `unavailable`, and the page takes its boxes away.
 */
export function usePlanning(onPlan: (p: EasyPlan) => void) {
  const [planning, setPlanning] = useState<Planning | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const run = useRef<AbortController | null>(null);

  useEffect(() => () => run.current?.abort(), []);

  const cancel = useCallback(() => {
    run.current?.abort();
    run.current = null;
    setPlanning(null);
  }, []);

  const start = useCallback(
    (request: EasyPlanRequest) => {
      run.current?.abort();
      const me = new AbortController();
      run.current = me;
      setPlanning({ request, lines: [] });
      const live = () => run.current === me;
      const set = (f: (p: Planning) => Planning) => live() && setPlanning((p) => (p ? f(p) : p));
      let answered = false;
      void easyApi
        .plan(
          request,
          (e) => {
            if (!live()) return;
            if (e.event === "step") set((p) => ({ ...p, lines: [...p.lines, { key: e.key, text: e.text }] }));
            else if (e.event === "plan") {
              answered = true;
              run.current = null;
              setPlanning(null);
              onPlan(e.plan);
            } else if (e.event === "question") {
              answered = true;
              set((p) => ({ ...p, question: { text: e.text, choices: e.choices } }));
            } else {
              answered = true;
              if (e.code === "CREATIVE_NOT_RELEASED") {
                setUnavailable(true);
                cancel();
              } else set((p) => ({ ...p, error: e.message || C.planUnfinished }));
            }
          },
          me.signal,
        )
        .then(() => {
          if (!answered) set((p) => ({ ...p, error: C.planUnfinished }));
        })
        .catch((e: unknown) => {
          if (!live()) return;
          if (e instanceof ApiError && e.code === "CREATIVE_NOT_RELEASED") {
            setUnavailable(true);
            cancel();
          } else set((p) => ({ ...p, error: e instanceof ApiError && (e.status < 500 || e.code === "LANGUAGE_NOT_READ") && e.message ? e.message : C.planUnfinished }));
        });
    },
    [onPlan, cancel],
  );

  return { planning, start, cancel, unavailable };
}
