"use client";

import { useEffect, useState } from "react";
import { nextNow } from "@/lib/whatsapp-people";

/**
 * "Now" for relative dates (Today, Yesterday, a chip's `9:40 am`). It is read
 * when the screen opens and moves only when the calendar day in `timeZone`
 * changes, checked when the tab is shown again, the window is focused, and once
 * a minute. So a tab left open past midnight stays right without redrawing.
 */
export function useDayNow(timeZone: string | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // No zone named (the business has none and the viewer set none): the browser's own, as the dates are shown in.
    const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const check = () => setNow((prev) => nextNow(prev, Date.now(), zone));
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(check, 60_000);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [timeZone]);
  return now;
}
