"use client";

import { useMemo, useState } from "react";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { toast } from "sonner";
import { creativeApi, type MemoryLine, type MemoryPage } from "@/lib/api/creative";
import { ConfirmAction } from "@/components/console/confirm-action";
import { driveAbilities } from "@/lib/drive/files-state";
import { useStudioPrefs } from "@/hooks/use-studio";
import { MEMORY_KEY, MEMORY_TRENDS_KEY, useMemory, useMemoryTrends } from "@/hooks/use-studio-memory";
import { downloadText } from "@/lib/download";
import { ideasFeedStatus } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { assembleMemory, exportBody, patchPages, runChange, trendWindowOf } from "@/lib/studio-memory";
import { useAuth } from "@/providers/auth-provider";
import { useWindow } from "@/components/console/window-picker";
import { MemoryView, type MemoryActions } from "./memory-view";

const C = STUDIO_COPY.learned;

/**
 * The page's wiring (UX spec S15): read, stop using a line, edit and add (Pro tools), the opt-in switch, export and wipe. Every change is
 * free. A line leaves the page only after the api has said so, so a failed delete never looks like a done one.
 */
export function Memory() {
  const qc = useQueryClient();
  // "Is it getting better?" reads the picked window against the one before it, on its own query: the lines, rules and privacy do not depend on it, so a window the api refuses
  // or a new pick never reloads them. The api takes at most TREND_MAX_WINDOW_DAYS days; a longer address (typed by hand) is read as the last that many days, and the label says so.
  const win = useWindow();
  const trendWin = trendWindowOf(win);
  const memory = useMemory();
  const trends = useMemoryTrends({ from: trendWin.from, to: trendWin.to });
  const { proTools } = useStudioPrefs();
  const { org, orgs } = useAuth();
  const canChange = driveAbilities(orgs?.find((o) => o._id === org?._id)?.role).canEdit;
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [pooledBusy, setPooledBusy] = useState(false);
  const [privacyBusy, setPrivacyBusy] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: [MEMORY_KEY] });
  const data = useMemo(() => assembleMemory(memory.data?.pages), [memory.data]);
  const patch = (fn: (lines: MemoryLine[]) => MemoryLine[], top?: (first: MemoryPage) => MemoryPage) =>
    qc.setQueriesData<InfiniteData<MemoryPage, string | undefined>>({ queryKey: [MEMORY_KEY] }, (old) => (old ? { ...old, pages: patchPages(old.pages, fn, top) } : old));

  const actions: MemoryActions = useMemo(
    () => ({
      onStop: async (line: MemoryLine) => {
        setBusyIds((s) => new Set(s).add(line.id));
        const out = await runChange(() => creativeApi.deleteMemoryLine(line.id), { goneOn404: true });
        setBusyIds((s) => {
          const n = new Set(s);
          n.delete(line.id);
          return n;
        });
        if (out === "failed") {
          toast.error(C.stopFailed);
          return;
        }
        patch(
          (lines) => lines.filter((l) => l.id !== line.id),
          (first) => ({ ...first, totalLines: Math.max(0, (first.totalLines ?? 1) - 1) }),
        );
        toast(out === "gone" ? C.lineGone : C.stopped);
        void refresh();
      },
      onSave: async (line, text) => {
        const out = await runChange(() => creativeApi.editMemoryLine(line.id, text), { goneOn404: true });
        if (out === "done") {
          patch((lines) => lines.map((l) => (l.id === line.id ? { ...l, text } : l)));
          toast(C.saved);
          void refresh();
          return true;
        }
        if (out === "gone") {
          toast(C.lineGone);
          void refresh();
          return true;
        }
        toast.error(C.saveFailed);
        return false;
      },
      onAdd: async (text) => {
        const out = await runChange(() => creativeApi.addMemoryLine(text));
        if (out === "done") {
          toast(C.added);
          void refresh();
          return true;
        }
        toast.error(C.addFailed);
        return false;
      },
      onPooled: async (optIn) => {
        // One change at a time, and the server has the last word: the switch is off while a change is on its way, and the page re-reads after.
        setPooledBusy(true);
        const out = await runChange(() => creativeApi.setPooled(optIn));
        setPooledBusy(false);
        if (out === "done") {
          patch((lines) => lines, (first) => ({ ...first, pooledOptIn: optIn }));
          toast(optIn ? C.pooledOn : C.pooledOff);
        } else {
          toast.error(C.pooledFailed);
        }
        void refresh();
      },
      onPrivacy: async (change) => {
        // The same rule as the opt-in: one change at a time, the server has the last word, the page re-reads after.
        setPrivacyBusy(true);
        const out = await runChange(() => creativeApi.setPrivacy(change));
        setPrivacyBusy(false);
        if (out === "done") {
          patch((lines) => lines, (first) => ({ ...first, ...change }));
          const [what, on] = change.learnFromHearts !== undefined ? [C.learnLabel, change.learnFromHearts] : [C.finalsLabel, change.finalsAsExamples === true];
          toast(on ? C.privacyOn(what) : C.privacyOff(what));
        } else {
          toast.error(C.privacyFailed);
        }
        void refresh();
      },
      onExport: async () => {
        setExporting(true);
        try {
          // the export is the api's answer as it is: handed to the browser as a file, nothing uploaded
          downloadText(exportBody(await creativeApi.exportMemory()), C.exportFile, "application/json");
          toast(C.exportDone);
        } catch {
          toast.error(C.exportFailed);
        } finally {
          setExporting(false);
        }
      },
      onWipe: () => setWipeOpen(true),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- patch/refresh only close over the stable query client
    [qc],
  );

  const wipe = async () => {
    setWiping(true);
    const out = await runChange(() => creativeApi.wipeMemory());
    setWiping(false);
    setWipeOpen(false);
    if (out === "failed") {
      toast.error(C.wipeFailed);
      return;
    }
    toast(C.wiped);
    void refresh();
    void qc.invalidateQueries({ queryKey: [MEMORY_TRENDS_KEY] });
  };

  return (
    <>
      <MemoryView
        status={ideasFeedStatus(memory)}
        data={data}
        hasMore={!!memory.hasNextPage}
        loadingMore={memory.isFetchingNextPage}
        onMore={() =>
          void memory.fetchNextPage().then((r) => {
            if (r.isError) toast.error(C.moreLinesFailed);
          })
        }
        trendWindow={{ days: trendWin.days, from: trendWin.from, to: trendWin.to, custom: win.window === "custom" }}
        trendsRead={{ trends: trends.data, error: trends.isError, stale: trends.isPlaceholderData, onRetry: () => void trends.refetch() }}
        proTools={proTools}
        canChange={canChange}
        busyIds={busyIds}
        exporting={exporting}
        pooledBusy={pooledBusy}
        privacyBusy={privacyBusy}
        onRetry={() => void memory.refetch()}
        actions={actions}
      />
      <ConfirmAction
        open={wipeOpen}
        onOpenChange={(o) => !wiping && setWipeOpen(o)}
        title={C.wipeTitle}
        what="Studio stops using every line it learned from your hearts and edits. This can't be undone."
        where="Studio, for this business only"
        stops="Right away. Your files in Drive stay."
        cost={0}
        confirmLabel={C.wipeConfirm}
        cancelLabel={C.wipeCancel}
        destructive
        pending={wiping}
        onConfirm={() => void wipe()}
      />
    </>
  );
}
