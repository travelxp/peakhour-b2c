"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Heart, History, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { PictureParts } from "@/components/studio/picture-parts";
import { PreviewImage } from "@/components/studio/preview-card";
import { ApprovalSendSheet, type SendablePreview } from "@/components/studio/approval-send";
import { MediaImage } from "@/components/shared/media-image";
import { ApiError } from "@/lib/api";
import { creativeApi } from "@/lib/api/creative";
import { LIBRARY_KEYS } from "@/hooks/use-studio-library";
import type { CreativeView, FinalRow, PreviewView } from "@/lib/api/creative-studio";
import { shownPeaks } from "@/lib/studio-peaks";
import { STUDIO_ROUTES } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { BATCH_COPY } from "@/lib/studio-batch-copy";
import { CREATIVE_PAGE_COPY } from "@/lib/studio-creative-copy";
import { isActionable } from "@/lib/studio-flow";
import type { PartKey } from "@/lib/studio-parts";
import { cn } from "@/lib/utils";
import { PeaksText } from "@/components/peaks/peaks-text";

const P = CREATIVE_PAGE_COPY;

/** What a preview is called in the list: its headline, else its product, else its number. The number always follows, so "Preview 5" is the same picture everywhere. */
export function previewName(p: PreviewView, number: number): string {
  return p.headline?.trim() || p.productTitle?.trim() || `Preview ${number}`;
}

/** The names of the four steps, with a count on the two that have one. */
export function stepLabels(a: { toLookAt: number; finalsReady: number }): string[] {
  return [P.steps.brief, a.toLookAt > 0 ? P.steps.previewsCount(a.toLookAt) : P.steps.previews, a.finalsReady > 0 ? P.steps.finalCount(a.finalsReady) : P.steps.final, P.steps.post];
}

export interface CreativeListProps {
  previews: PreviewView[];
  /** How many previews this press is still making (tiles that are not there yet). */
  waiting: number;
  total: number;
  finals: FinalRow[];
  earlier: PreviewView[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** The pictures of one post, newest first by the api's order: previews (with the ones still being made), finals, then what was put aside. Each is one button that opens it beside the list. */
export function CreativeList({ previews, waiting, total, finals, earlier, selectedId, onSelect }: CreativeListProps) {
  // ONE numbering for the whole page (list, open picture, description, approval links, history): the pictures that have come through, in order.
  // A tile still being made or that did not come through has no number yet, so "Preview 3" is always the same picture.
  const opened = previews.filter((p) => p.state !== "rendering" && p.state !== "failed");
  const ready = opened.length;
  const numberOf = (p: PreviewView) => opened.indexOf(p) + 1;
  return (
    <nav aria-label={P.list.label} className="rounded-lg border bg-card" data-slot="studio-creative-list">
      <h2 className="flex items-center justify-between gap-2 border-b px-3 py-2 text-sm font-semibold">
        {P.list.previews}
        <span className="text-xs font-normal text-muted-foreground">{P.list.ready(ready, total)}</span>
      </h2>
      {total > 0 && <Progress value={Math.round((ready / Math.max(total, 1)) * 100)} aria-label={P.list.progress} className="h-1 rounded-none" />}
      <ul className="divide-y">
        {previews.map((p) => {
          const n = numberOf(p);
          const open = p.state !== "rendering" && p.state !== "failed";
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-current={selectedId === p.id ? "true" : undefined}
                disabled={!open}
                onClick={() => onSelect(p.id)}
                className={cn("flex min-h-14 w-full items-center gap-3 px-3 py-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60", selectedId === p.id && "bg-muted")}
              >
                <Thumb src={p.thumbUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {p.liked && (
                      <>
                        <span aria-hidden="true">♥ </span>
                        <span className="sr-only">{P.list.kept}</span>
                      </>
                    )}
                    {open ? previewName(p, n) : p.state === "failed" ? P.list.failedTitle : P.list.makingTitle}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{open ? P.list.sub(n, p.productTitle) : p.state === "failed" ? P.list.failed : P.list.making}</span>
                </span>
              </button>
            </li>
          );
        })}
        {Array.from({ length: waiting }, (_, k) => (
          <li key={`wait-${k}`} className="flex min-h-14 items-center gap-3 px-3 py-2" aria-busy="true">
            <span className="size-10 shrink-0 animate-pulse rounded bg-muted motion-reduce:animate-none" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{P.list.makingTitle}</span>
              <span className="block truncate text-xs text-muted-foreground">{P.list.making}</span>
            </span>
          </li>
        ))}
      </ul>
      {finals.length > 0 && (
        <>
          <h2 className="flex items-center justify-between gap-2 border-y px-3 py-2 text-sm font-semibold">
            {P.list.finals}
            <span className="text-xs font-normal text-muted-foreground">{finals.length}</span>
          </h2>
          <ul className="divide-y">
            {finals.map((f) => {
              const src = previews.find((p) => p.id === f.previewId);
              return (
                <li key={f.id}>
                  <a href="#studio-finals-title" className="flex min-h-14 items-center gap-3 px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <Thumb src={src?.thumbUrl ?? null} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {src ? previewName(src, opened.indexOf(src) + 1) : P.list.final} {f.state === "ready" && <Badge variant="secondary">{P.list.finalReady}</Badge>}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{P.list.finalState(f.state)}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {earlier.length > 0 && (
        <p className="border-t px-3 py-2 text-xs text-muted-foreground">
          <a href="#studio-earlier" className="underline underline-offset-2">
            {P.list.earlier(earlier.length)}
          </a>
        </p>
      )}
    </nav>
  );
}

function Thumb({ src }: { src: string | null }) {
  return (
    <span className="relative size-10 shrink-0 overflow-hidden rounded bg-muted" aria-hidden="true">
      {src ? <MediaImage src={src} alt="" width={80} height={80} className="size-full object-cover" /> : null}
    </span>
  );
}

export interface PreviewDetailProps {
  preview: PreviewView;
  number: number;
  alt: string;
  canMake: boolean;
  /** The price of making this one final, from the api's quote ("loading" and "unavailable" are not a price). */
  finalQuote: { state: "loading" | "quote" | "unavailable"; peaks?: number; free?: boolean };
  /** Final is switched on. "coming_soon": no price is shown, the button says it opens soon. */
  final: "on" | "coming_soon" | "unknown";
  pending: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onMakeFinal: () => void;
  /** This look already has its final: said in place of the button. */
  made?: boolean;
  onHeart: (on: boolean) => void;
  onSkip: () => void;
  onLook: () => void;
  /** Click a part of the picture to change it. Absent for a viewer and for a picture that cannot be changed now. */
  picking?: { part: PartKey; onPick: (part: PartKey) => void };
}

/** The picture that is open: Make this final (priced), Keep it, Not for me and Look closely, with the plain promise under them. */
export function PreviewDetail(p: PreviewDetailProps) {
  const { preview } = p;
  const actionable = isActionable(preview);
  const price = p.final === "on" && p.finalQuote.state === "quote" ? (p.finalQuote.free ? STUDIO_COPY.quote.free.toLowerCase() : p.finalQuote.peaks !== undefined ? `${shownPeaks(p.finalQuote.peaks)} Peaks` : null) : null;
  return (
    <section className="space-y-3 rounded-lg border bg-card p-3 sm:p-4" aria-label={previewName(preview, p.number)} data-slot="studio-preview-detail">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{previewName(preview, p.number)}</h2>
        <span className="flex items-center gap-1 text-sm text-muted-foreground">
          {P.detail.previewN(p.number)}
          <Button type="button" variant="ghost" size="sm" className="h-11 sm:h-8" disabled={!p.onPrev} onClick={p.onPrev}>
            {P.detail.previous}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-11 sm:h-8" disabled={!p.onNext} onClick={p.onNext}>
            {P.detail.next}
          </Button>
        </span>
      </div>
      <div className="relative mx-auto max-w-md overflow-hidden rounded-md border">
        <PreviewImage preview={preview} alt={p.alt}>{p.picking && <PictureParts preview={preview} selected={p.picking.part} onSelect={p.picking.onPick} />}</PreviewImage>
        <span className="pointer-events-none absolute start-2 top-2 rounded bg-background/90 px-2 py-0.5 text-xs">{P.detail.notFinal}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {p.made ? (
          <p className="flex h-11 items-center text-sm font-medium">{STUDIO_COPY.shortlist.chip.made}</p>
        ) : (
          <Button type="button" className="h-11" disabled={!actionable || !p.canMake || p.pending || p.final !== "on" || p.finalQuote.state !== "quote"} onClick={p.onMakeFinal}>
            {p.final === "coming_soon" ? BATCH_COPY.soon : P.detail.makeFinal}
            {price && <span className="opacity-80"> · <PeaksText>{price}</PeaksText></span>}
          </Button>
        )}
        <Button type="button" variant="outline" className="h-11" aria-pressed={preview.liked} disabled={!actionable || !p.canMake || p.pending} onClick={() => p.onHeart(!preview.liked)}>
          <Heart aria-hidden="true" className={cn("size-4", preview.liked && "fill-current")} />
          {preview.liked ? P.detail.kept : P.detail.keep} <span className="opacity-80">· {STUDIO_COPY.quote.free.toLowerCase()}</span>
        </Button>
        <Button type="button" variant="outline" className="h-11" disabled={!actionable || !p.canMake || p.pending} onClick={p.onSkip}>
          {STUDIO_COPY.creative.notForMe} <span className="opacity-80">· {STUDIO_COPY.quote.free.toLowerCase()}</span>
        </Button>
        <Button type="button" variant="ghost" className="h-11" onClick={p.onLook}>
          {P.detail.lookClosely}
        </Button>
      </div>
      {!p.made && p.final === "on" && p.finalQuote.state === "unavailable" && <p className="text-sm text-muted-foreground">{STUDIO_COPY.quote.unavailable}</p>}
      {!p.made && p.final === "on" && p.finalQuote.state === "loading" && <p className="text-sm text-muted-foreground">{STUDIO_COPY.quote.loading}</p>}
      {!p.made && <p className="text-sm text-muted-foreground">{P.detail.promise}</p>}
    </section>
  );
}

/** Step 1, read only: what this post was made from. Nothing here is a control; "Edit the brief" opens the plan. */
export function BriefSummary({ view, productNames, editHref }: { view: CreativeView; productNames: string[]; editHref: string }) {
  const b = view.brief;
  const rows: Array<[string, string]> = [
    [P.brief.making, view.kind === "words" ? P.brief.words : P.brief.picture],
    [P.brief.products, productNames.length > 0 ? productNames.join(", ") : P.brief.noProduct],
    [P.brief.says, b.line || P.brief.writeForMe],
    ...(b.scene ? ([[P.brief.keepInMind, b.scene]] as Array<[string, string]>) : []),
    [P.brief.where, P.brief.formats[b.format] ?? b.format],
    [P.brief.language, view.languages.join(", ") || b.language],
    [P.brief.count, String(b.count)],
    [P.brief.noPeople, b.noAiPeople ? P.brief.yes : P.brief.no],
  ];
  return (
    <details className="rounded-lg border px-3" data-slot="studio-brief-summary">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">{P.brief.summary}</summary>
      <div className="space-y-3 pb-3">
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">{P.brief.locked}</p>
        <Button asChild variant="outline" className="h-11">
          <Link href={editHref}>{P.header.editBrief}</Link>
        </Button>
      </div>
    </details>
  );
}

/**
 * More: ask someone to approve (a link, no account), go back to an earlier look, and the whole post (new version, put away, delete). For everyone who may change the post;
 * a viewer sees the explanation and no buttons that change anything.
 */
export function CreativeMore({
  view,
  previews,
  canMake,
  onHistory,
}: {
  view: CreativeView;
  previews: PreviewView[];
  canMake: boolean;
  onHistory: () => void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [sendOpen, setSendOpen] = useState(false);
  const [busy, setBusy] = useState<"new" | "away" | "delete" | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const sendable: SendablePreview[] = previews.flatMap((p, i) => (p.state === "ready" || p.state === "shortlisted" ? [{ id: p.id, number: i + 1, headline: p.headline }] : []));
  const M = P.more;
  const words = view.kind === "words";

  const newVersion = async () => {
    setBusy("new");
    try {
      const r = await creativeApi.newVersion(view.id);
      void qc.invalidateQueries({ queryKey: [LIBRARY_KEYS.creatives] });
      router.push(`${STUDIO_ROUTES.new}?c=${encodeURIComponent(r.creativeId)}`);
    } catch {
      toast.error(M.newVersionFailed);
      setBusy(null);
    }
  };
  const putAway = async () => {
    setBusy("away");
    try {
      const r = await creativeApi.bulk("archive", [view.id]);
      // The api judges each post on its own: only a post named in `done` was put away, anything else is said as a failure.
      if (!r.done.includes(view.id)) throw new Error("not put away");
      void qc.invalidateQueries({ queryKey: [LIBRARY_KEYS.creatives] });
      toast(M.putAwayDone);
      router.push(STUDIO_ROUTES.home);
    } catch {
      toast.error(M.putAwayFailed);
      setBusy(null);
    }
  };
  const doDelete = async () => {
    setBusy("delete");
    try {
      await creativeApi.deleteCreative(view.id);
      void qc.invalidateQueries({ queryKey: [LIBRARY_KEYS.creatives] });
      toast(M.deleted);
      router.push(STUDIO_ROUTES.home);
    } catch (e) {
      toast.error(e instanceof ApiError && e.code === "STILL_MAKING" ? M.deleteBlocked : M.deleteFailed);
      setBusy(null);
      setAskDelete(false);
    }
  };

  return (
    <details className="rounded-lg border px-3" data-slot="studio-creative-more">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">{M.summary}</summary>
      <div className="space-y-4 pb-3">
        {!words && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{M.approveTitle}</h3>
            <p className="text-sm text-muted-foreground">{M.approveHelp}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="h-11" onClick={() => setSendOpen(true)}>
                <Send aria-hidden="true" className="size-4" />
                {M.makeLink} <span className="opacity-80">· {STUDIO_COPY.quote.free.toLowerCase()}</span>
              </Button>
              <Button type="button" variant="outline" className="h-11" onClick={onHistory}>
                <History aria-hidden="true" className="size-4" />
                {M.history}
              </Button>
            </div>
          </section>
        )}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{M.wholeTitle}</h3>
          {!words && <Row title={M.newVersion} help={M.newVersionHelp} action={<Button type="button" size="sm" variant="outline" className="h-11 sm:h-8" disabled={!canMake || busy !== null} onClick={() => void newVersion()}>{M.newVersionButton} <span className="opacity-80">· {STUDIO_COPY.quote.free.toLowerCase()}</span></Button>} />}
          <Row title={M.putAway} help={M.putAwayHelp} action={<Button type="button" size="sm" variant="outline" className="h-11 sm:h-8" disabled={!canMake || busy !== null} onClick={() => void putAway()}>{M.putAwayButton}</Button>} />
          <Row title={M.delete} help={M.deleteHelp} action={<Button type="button" size="sm" variant="outline" className="h-11 text-destructive sm:h-8" disabled={!canMake || busy !== null} onClick={() => setAskDelete(true)}>{M.deleteButton}</Button>} />
          {!canMake && <p className="text-xs text-muted-foreground">{STUDIO_COPY.refusal.askAnEditor}</p>}
        </section>
        <p className="text-xs text-muted-foreground">{M.later}</p>
      </div>
      <ApprovalSendSheet creativeId={view.id} open={sendOpen} onOpenChange={setSendOpen} previews={sendable} canMake={canMake} />
      <AlertDialog open={askDelete} onOpenChange={(o) => busy !== "delete" && setAskDelete(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{M.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>{words ? M.deleteBodyWords : M.deleteBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy === "delete"}>{M.deleteCancel}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy === "delete"}
              onClick={(e) => {
                e.preventDefault();
                void doDelete();
              }}
            >
              {busy === "delete" ? M.deleting : M.deleteConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </details>
  );
}

function Row({ title, help, action }: { title: string; help: string; action: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 first:border-t-0 first:pt-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{help}</p>
      </div>
      {action}
    </div>
  );
}
