"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/providers/auth-provider";

/** Calls `onChange(previousBusinessId)` when the open business switches (not on first load). An open Ask conversation belongs to one business, so the surfaces start fresh then. */
export function useAskBusinessChange(onChange: (previous: string) => void): void {
  const businessId = useAuth().business?._id;
  const last = useRef(businessId);
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  });
  useEffect(() => {
    const before = last.current;
    last.current = businessId;
    if (before && businessId && before !== businessId) cb.current(before);
  }, [businessId]);
}
