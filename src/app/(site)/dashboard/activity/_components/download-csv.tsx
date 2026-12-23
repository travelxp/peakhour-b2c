"use client";

import { useState } from "react";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { Download, Loader2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useWindow } from "@/components/console/window-picker";
import { Button } from "@/components/ui/button";
import { API_BASE_URL } from "@/lib/api";
import { ACTIVITY_CSV_PATH, activityCsvQuery } from "@/lib/api/activity-wire";
import { activityDays, windowFrom, parseByParam, parsePillarParam, parseStatusParam } from "@/lib/activity";
import { fetchWithOneRefresh } from "@/lib/activity-csv";
import { downloadBlob } from "@/lib/download";

/** The list as a file, with the same window and filters as the page. Fetched with the session cookie, so an expired session is a message and not a dead tab. */
export function DownloadCsv() {
  const params = useSearchParams();
  // FIGS: the window is cut on the BUSINESS zone's days (null until the api answers: then the UTC day, and the window is recut when the zone arrives)
  const { zone: businessZone, ready: zoneReady } = useBusinessZoneState();
  const w = useWindow(businessZone);
  const [busy, setBusy] = useState(false);
  const status = parseStatusParam(params.get("status"));
  async function download() {
    const pillar = parsePillarParam(params.get("pillar"));
    const by = parseByParam(params.get("by"));
    const q = activityCsvQuery({ days: activityDays(w), ...(windowFrom(w, zoneReady) ? { from: windowFrom(w, zoneReady) } : {}), ...(pillar !== "all" ? { pillar } : {}), ...(status === "done" || status === "failed" || status === "cancelled" ? { status } : {}), ...(by !== "anyone" ? { by } : {}) });
    setBusy(true);
    try {
      const res = await fetchWithOneRefresh(fetch, API_BASE_URL, `${ACTIVITY_CSV_PATH}?${q}`);
      if (!res.ok) {
        toast.error(res.status === 401 ? "Your session expired. Refresh the page and try again." : "We could not make that file. Try again in a moment.");
        return;
      }
      downloadBlob(await res.blob(), "peakhour-activity.csv");
    } catch {
      toast.error("We could not make that file. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="outline" size="sm" className="gap-2" onClick={() => void download()} disabled={busy || status === "running"} title={status === "running" ? "Running work is not in the file. Pick another status." : undefined}>
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
      Download CSV
    </Button>
  );
}
