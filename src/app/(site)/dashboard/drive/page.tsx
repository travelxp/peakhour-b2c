"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { PriceButton } from "@/components/console/price-button";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { TabsStrip } from "@/components/console/tabs-strip";
import { LoadingState } from "@/components/console";
import { CleanupConfirm, CleanupView, useCleanup } from "@/components/drive/cleanup-view";
import { FilesView, NewCollectionButton } from "@/components/drive/files-view";
import { getDriveSummary } from "@/lib/api/media";
import { askReadWebsite, useReadWebsiteState } from "@/lib/drive/brand-events";
import { invalidateDrive } from "@/lib/drive/invalidate";
import { moveButtonText } from "@/lib/drive/tab-copy";
import { driveAbilities } from "@/lib/drive/files-state";
import { DRIVE_TABS, tabFromParam } from "@/lib/drive/tabs";
import { uploadQueue } from "@/lib/drive/upload-engine";
import { cn } from "@/lib/utils";

/**
 * Drive (D4 + D9): everything the business makes and owns, in one place. Replaces the old Media page at /dashboard/media.
 *
 * The page is a shell: five tabs (Files, Brand Kit, Clean up, Trash, Storage) in the shared TabsStrip, the Upload button, and a drop zone that is the whole
 * page. It starts uploads and leaves them to the one queue (lib/drive/upload-engine.ts) and the tray (mounted in the dashboard layout), so
 * leaving the page or closing the tray stops nothing. When a file lands the lists refresh.
 *
 * The tab lives in the URL (?tab=), so a link to "Smart Cleanup" or "Storage" works and the sidebar's storage meter can open the right one.
 * (Read through useSearchParams, not the hash: the hash is not there on the first render.)
 */


// Each tab other than Files is loaded when it is opened: the Drive page's first load carries only what Files needs.
const tabLoading = (label: string) => function TabLoading() { return <LoadingState shape="split" label={label} />; };
const BrandKitTab = dynamic(() => import("@/components/brand-kit/brand-kit-tab").then((m) => m.BrandKitTab), { loading: tabLoading("Loading your Brand Kit…") });
const StorageView = dynamic(() => import("@/components/drive/storage-view").then((m) => m.StorageView), { loading: tabLoading("Loading your storage…") });
const TrashView = dynamic(() => import("@/components/drive/trash-view").then((m) => m.TrashView), { loading: tabLoading("Loading Trash…") });

/** True when a drag carries files (not text or a link dragged around the page). */
const carriesFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");

function DriveHome() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const { org, orgs, business } = useAuth();
  const role = orgs.find((o) => o._id === org?._id)?.role;
  const abilities = driveAbilities(role);
  const tab = tabFromParam(params.get("tab"));
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  // The tab counts and the header's Move button read what the tabs read ("drive", "summary" and "drive", "cleanup"), so each is asked once.
  const summary = useQuery({ queryKey: ["drive", "summary"], queryFn: getDriveSummary, staleTime: 30_000 });
  const cleanup = useCleanup();
  const readState = useReadWebsiteState();

  const addFiles = useCallback(
    (list: FileList | File[] | null | undefined) => {
      const files = list ? [...list] : [];
      if (files.length > 0 && abilities.canEdit) uploadQueue.add(files);
    },
    [abilities.canEdit],
  );

  // A file landing refreshes everything that lists files or counts bytes.
  useEffect(
    () =>
      uploadQueue.onDone(() => {
        invalidateDrive(qc);
        void qc.invalidateQueries({ queryKey: ["drive", "collections"] });
      }),
    [qc],
  );

  // Drag anywhere on the page. A counter, because dragenter and dragleave also fire for every child the pointer crosses.
  useEffect(() => {
    if (!abilities.canEdit) return;
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      addFiles(e.dataTransfer?.files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [abilities.canEdit, addFiles]);

  return (
    <PageShell width="wide">

      <PageHeader
        title="Drive"
        description={`Every photo, video and document for ${business?.name ?? "your business"}, including everything made in Studio.`}
        actions={
          abilities.canEdit ? (
            <>
            {tab === "files" && <NewCollectionButton />}
            {tab === "brand" && readState !== "no-website" && readState !== "view-only" && (
              <PriceButton type="button" variant="outline" price={0} disabled={readState !== "ready"} onClick={askReadWebsite}>
                Read my website
              </PriceButton>
            )}
            {tab === "cleanup" && cleanup.totals.count > 0 && (
              <PriceButton type="button" price={0} disabled={cleanup.move.isPending} onClick={() => cleanup.setConfirmOpen(true)}>
                {moveButtonText(cleanup.totals.count)}
              </PriceButton>
            )}
            <Button type="button" onClick={() => input.current?.click()}>
              <Upload aria-hidden className="size-4" />
              Upload
            </Button>
            <input
              ref={input}
              type="file"
              multiple
              className="sr-only"
              aria-label="Choose files to upload"
              tabIndex={-1}
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            </>
          ) : undefined
        }
      />

      <TabsStrip
        label="Drive sections"
        pinnedTitle="Drive"
        tabs={DRIVE_TABS.map((t) => ({
          key: t.id,
          label: t.label,
          // A count is shown only once it is known: a failed read draws no number, never a 0.
          ...(t.id === "files" && summary.data ? { count: summary.data.fileCount.toLocaleString("en-US") } : {}),
          ...(t.id === "cleanup" && cleanup.q.data ? { count: cleanup.movableCount.toLocaleString("en-US") } : {}),
          ...(t.id === "trash" && summary.data ? { count: summary.data.trashCount.toLocaleString("en-US") } : {}),
        }))}
      />
      <div className="mt-4">
        {tab === "files" && <FilesView abilities={abilities} />}
        {tab === "brand" && <BrandKitTab onUpload={abilities.canEdit ? () => input.current?.click() : undefined} />}
        {tab === "cleanup" && <CleanupView c={cleanup} canEdit={abilities.canEdit} />}
        {tab === "trash" && <TrashView abilities={abilities} />}
        {tab === "storage" && <StorageView canEdit={abilities.canEdit} />}
      </div>
      <CleanupConfirm c={cleanup} />

      <div
        aria-hidden={!dragging}
        className={cn(
          "pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-background/80 backdrop-blur-sm transition-opacity",
          dragging ? "opacity-100" : "opacity-0",
        )}
      >
        <div className="rounded-2xl border-2 border-dashed border-foreground/40 bg-card px-10 py-8 text-center">
          <Upload aria-hidden className="mx-auto mb-2 size-6" />
          <div className="text-lg font-semibold">Drop to add to Drive</div>
          <div className="mt-1 text-sm text-muted-foreground">Images, videos and documents. Peakhour names and sorts them for you.</div>
        </div>
      </div>
    </PageShell>
  );
}

export default function DrivePage() {
  return (
    <Suspense fallback={null}>
      <DriveHome />
    </Suspense>
  );
}
