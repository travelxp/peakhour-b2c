"use client";

import { useEffect } from "react";
import { PageAgentConfirm } from "@/components/ask/page-agent-confirm";

/** Mounted once in the dashboard layout, after first paint: starts the page agent bridge (and WebMCP where the browser has it) and draws its confirm question. */
export function PageAgentHost() {
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    void import("@/lib/page-agent").then((m) => {
      if (!gone) stop = m.startPageAgent();
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  return <PageAgentConfirm />;
}
