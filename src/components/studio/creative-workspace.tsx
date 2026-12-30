"use client";

import { finalEndedOf, canMakePictures } from "@/lib/studio-flow";
import { StudioSteps } from "@/components/studio/studio-steps";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { planEditorHref, validPlanId } from "@/lib/plan-link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Image as NoPostIcon } from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { QueryError } from "@/components/dashboard/query-error";
import { EmptyState } from "@/components/molecules/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  AllDroppedCard,
  DroppedLine,
  EarlierPreviews,
  FailedCard,
  FinalTile,
  latestFinals,
  MakingCard,
  NotForMeDialog,
  PreviewViewer,
} from "@/components/studio/creative-sections";
import { ComingSoon } from "@/components/studio/coming-soon";
import { WordsWorkspace } from "@/components/studio/words-view";
import { FinalReview } from "@/components/studio/final-review";
import { PlatformSheet } from "@/components/studio/platform-sheet";
import { OneMore } from "@/components/studio/one-more";
import { usePeaksLeft } from "@/components/studio/studio-quote";
import { TweakPanelView } from "@/components/studio/tweak-panel";
import { MakeFinalSheet } from "@/components/studio/make-final";
import { BriefSummary, CreativeList, CreativeMore, PreviewDetail, stepLabels } from "@/components/studio/creative-split";
import { VersionHistorySheet } from "@/components/studio/version-history";
import { useFinalPrice } from "@/hooks/use-final-price";
import { useCancelJob } from "@/hooks/use-jobs";
import {
  useCreative,
  useHeart,
  usePress,
  usePressQuote,
  useSkip,
  useStudioAbilities,
  useStudioPalette,
  useTweak,
} from "@/hooks/use-studio-flow";
import { useSayChange, type SayChangeApi } from "@/hooks/use-say-change";
import { useStudioAvailability, useStudioPrefs } from "@/hooks/use-studio";
import type { CreativeView, PreviewView, ShortlistItem, TweakOp } from "@/lib/api/creative-studio";
import { ideasFeedStatus, STUDIO_ROUTES } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { stoppedLine } from "@/lib/studio-strip";
import { sayExamples, shownPart, type PartKey } from "@/lib/studio-parts";
import { revealPart } from "@/components/studio/picture-parts";
import { CREATIVE_PAGE_COPY } from "@/lib/studio-creative-copy";
import {
  creativePhase,
  finalsSummary,
  isActionable,
  isLandedTile,
  isShownTile,
  makingProgress,
  receiptsOf,
  STUDIO_PATHS,
  studioRefusal,
  type StudioRefusal,
} from "@/lib/studio-flow";

const C = STUDIO_COPY.creative;
const F = STUDIO_COPY.final;
const P = CREATIVE_PAGE_COPY;

const planHref = (id: string) => `${STUDIO_ROUTES.new}?c=${encodeURIComponent(id)}`;

/** The tweak sheet's contents: the free changes, and the two quoted ones with their own price. */
function TweakContainer({
  view,
  preview,
  alt,
  canMake,
  hidePicture,
  onHistory,
  part,
  onPart,
  say,
  saving,
}: {
  view: CreativeView;
  preview: PreviewView;
  alt: string;
  canMake: boolean;
  hidePicture?: boolean;
  onHistory: () => void;
  part: PartKey;
  onPart: (part: PartKey) => void;
  say: SayChangeApi;
  /** A heart or a skip is being saved: a change sent now would be refused as "changed by someone else". */
  saving: boolean;
}) {
  const creativeId = view.id;
  const tweak = useTweak(creativeId);
  const press = usePress();
  // The api's own list is the palette (the keys the tweak resolves). The brand kit is asked for only by an api that predates the field.
  const kitPalette = useStudioPalette(!view.palette?.length).data;
  const palette = view.palette?.length ? view.palette : (kitPalette ?? []);
  const availability = useStudioAvailability();
  const { proTools } = useStudioPrefs();
  const left = usePeaksLeft();
  const { bgOpen, bgScene } = say.of(preview.id);
  const setBgOpen = (open: boolean) => say.patch(preview.id, { bgOpen: open, bgScene: undefined });
  const [wordOpen, setWordOpen] = useState(false);
  const [bgOff, setBgOff] = useState(false);
  const [wordOff, setWordOff] = useState(false);
  const [bgRefusal, setBgRefusal] = useState<StudioRefusal | undefined>();
  const [wordRefusal, setWordRefusal] = useState<StudioRefusal | undefined>();
  const [error, setError] = useState<StudioRefusal | undefined>();
  const [announcement, setAnnouncement] = useState("");
  const bgQuote = usePressQuote(creativeId, "new_background", 1, bgOpen);
  const wordQuote = usePressQuote(creativeId, "wording", undefined, wordOpen);

  const mine = say.of(preview.id);
  const sayOn = availability.capabilities.typedChange === "on" && !say.off;
  const sayQuote = usePressQuote(creativeId, "typed_change", undefined, sayOn && canMake);
  const busy = tweak.isPending || mine.pending || saving;

  const run = (op: TweakOp) => {
    setError(undefined);
    say.patch(preview.id, { refusal: undefined });
    tweak.mutate(
      { previewId: preview.id, baseVersion: preview.layoutVersion, op },
      {
        onSuccess: () => setAnnouncement(op.op === "undo" ? C.undone : ""),
        onError: (e) => setError(studioRefusal(e)),
      },
    );
  };

  const quoted = (kind: "new_background" | "wording") => {
    const isBg = kind === "new_background";
    const q = isBg ? bgQuote : wordQuote;
    const open = isBg ? bgOpen : wordOpen;
    const setOpen = isBg ? setBgOpen : setWordOpen;
    const setRefusal = isBg ? setBgRefusal : setWordRefusal;
    const setOff = isBg ? setBgOff : setWordOff;
    const switchedOn = isBg ? canMakePictures(availability.capabilities, view.brief.productIds.length === 0) : availability.capabilities.wordOptions === "on";
    return {
      available: switchedOn && !(isBg ? bgOff : wordOff) && !q.notReleased,
      open,
      ...(isBg && bgScene ? { asked: bgScene } : {}),
      onOpen: () => setOpen(true),
      onCancel: () => {
        setOpen(false);
        setRefusal(undefined);
      },
      onClearRefusal: () => setRefusal(undefined),
      onConfirm: () => {
        setRefusal(undefined);
        // ★Awaited, not a `mutate` callback: that one is dropped when another preview is opened first, and the paid step would still be open, ready to be paid again.
        press.mutateAsync({ id: creativeId, kind, previewId: preview.id, ...(isBg && bgScene ? { scene: bgScene } : {}), receipts: receiptsOf(q.quote) }).then(
          () => {
            setOpen(false);
            toast.success(STUDIO_COPY.tweak.started);
          },
          (e: unknown) => {
            const r = studioRefusal(e, isBg ? "Another background" : "New wording");
            if (r.tone === "not_released") setOff(true);
            else setRefusal(r);
          },
        );
      },
      quote: {
        state: q.quote ? ("quote" as const) : q.unavailable ? ("unavailable" as const) : ("loading" as const),
        peaks: q.quote?.totalPeaks,
        onRetry: () => void q.refetch(),
      },
      left,
      pending: press.isPending || mine.pending,
      refusal: isBg ? bgRefusal : wordRefusal,
    };
  };

  return (
    <TweakPanelView
      preview={preview}
      alt={alt}
      palette={palette}
      products={view.brief.productIds.map((id) => ({ id, title: view.previews.find((p) => p.productId === id)?.productTitle ?? "Product" }))}
      canMake={canMake}
      pending={busy}
      say={
        availability.loading
          ? undefined
          : {
              available: sayOn && !sayQuote.notReleased,
              quote: { state: sayQuote.quote ? "quote" : sayQuote.unavailable ? "unavailable" : "loading", peaks: sayQuote.quote?.totalPeaks, onRetry: () => void sayQuote.refetch() },
              examples: sayExamples(preview, palette, canMakePictures(availability.capabilities, view.brief.productIds.length === 0) && !bgOff),
              disabled: !canMake || busy,
              pending: mine.pending,
              text: mine.text,
              onText: (text) => say.patch(preview.id, { text }),
              onSay: (text) => {
                setError(undefined);
                setAnnouncement("");
                void say.say(preview, text, receiptsOf(sayQuote.quote));
              },
              refusal: mine.refusal,
              onClearRefusal: () => say.patch(preview.id, { refusal: undefined }),
              answer: mine.answer?.layoutVersion === preview.layoutVersion ? mine.answer : undefined,
            }
      }
      error={error}
      part={part}
      onPart={onPart}
      proTools={proTools}
      hidePicture={hidePicture}
      onHistory={onHistory}
      background={quoted("new_background")}
      wording={quoted("wording")}
      onOp={run}
      announcement={announcement}
    />
  );
}

/** The four steps are all done only when a final is READY: one still waiting, failed or blocked is not a final yet. */
export function finalIsReady(view: { status: string; finals: Array<{ state: string }> }): boolean {
  return view.status === "has_final" || view.finals.some((f) => f.state === "ready");
}

/** A words post is done once an option is approved or has gone out (the api's WORDS_SETTLED rule: approved look, or posted, scheduled or sent as an ad). */
export function wordsSettled(view: { approval: { lookApproved: boolean }; previews: Array<{ sent?: { posted: string[]; scheduled: string[]; inAd: boolean } | null }> }): boolean {
  return view.approval.lookApproved || view.previews.some((p) => !!p.sent && (p.sent.posted.length > 0 || p.sent.scheduled.length > 0 || p.sent.inAd));
}

/** The way back to the Growth plan this was made for, from the brief the api returns (`brief.planId`): it survives the push from the plan screen to this page. Nothing when it was not made for a plan. */
export function BackToPlan({ planId }: { planId: string | undefined }) {
  const id = validPlanId(planId);
  if (!id) return null;
  return <Link className="text-sm underline underline-offset-2" href={planEditorHref(id)}>Back to the plan</Link>;
}

/**
 * The creative page (UX spec S6 to S8, S10): driven by the creative's status. A plan that has no previews yet goes back to the plan screen;
 * previews being made show progress and fill in tile by tile; failed and all-dropped sets say nothing was charged; ready previews show the
 * grid with the heart and tweak controls; finals show where each is (waiting its turn, making, checking, ready, or did not match).
 * One read, polled while anything is being made.
 */
export function CreativeWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const availability = useStudioAvailability();
  const q = useCreative(id);
  const { canMake } = useStudioAbilities();
  const left = usePeaksLeft();
  const heart = useHeart(id);
  const skip = useSkip(id);
  const press = usePress();
  const say = useSayChange(id);
  const cancel = useCancelJob();
  const [announcement, setAnnouncement] = useState("");
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [part, setPart] = useState<PartKey | null>(null);
  const [pickTick, setPickTick] = useState(0);
  const [changeNote, setChangeNote] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [finalOpen, setFinalOpen] = useState(false);
  const [finalOff, setFinalOff] = useState(false);
  const [skipId, setSkipId] = useState<string | null>(null);
  const [retryRefusal, setRetryRefusal] = useState<StudioRefusal | undefined>();
  const [releasedOff, setReleasedOff] = useState(false);
  const [postFinalId, setPostFinalId] = useState<string | null>(null);
  const view = q.data;
  const phase = view ? creativePhase(view) : undefined;
  // S17: the history is a panel of this page, kept in the address (?panel=versions) so it can be linked. Open to everyone who can open the post (the design moved it into More).
  const historyOpen = search.get("panel") === "versions";
  const setHistoryOpen = (open: boolean) => {
    const next = new URLSearchParams(search.toString());
    if (open) next.set("panel", "versions");
    else next.delete("panel");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // Announce each preview as it lands: "Preview 2 ready."
  const landedBefore = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!view || view.kind === "words") return;
    const landed = view.previews.filter((p) => p.state !== "rendering" && p.state !== "failed").map((p) => p.id);
    const before = landedBefore.current;
    landedBefore.current = new Set(landed);
    if (!before) return;
    const fresh = landed.filter((x) => !before.has(x));
    if (fresh.length > 0) setAnnouncement(C.previewReady(landed.indexOf(fresh[fresh.length - 1]!) + 1));
  }, [view]);

  useEffect(() => {
    if (focusTick === 0) return;
    const el = document.getElementById("studio-change-preview");
    el?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    el?.querySelector<HTMLElement>("summary, a")?.focus();
  }, [focusTick]);

  // After the picked part has rendered: its controls are what is measured, not the part that was there before.
  useEffect(() => {
    if (pickTick > 0) revealPart();
  }, [pickTick]);

  // A plan with no previews yet belongs on the plan screen.
  useEffect(() => {
    if (phase === "brief") router.replace(planHref(id));
  }, [phase, id, router]);

  const failedQuote = usePressQuote(id, "previews", view?.brief.count, phase === "failed" && canMake && view?.kind !== "words");
  const status = ideasFeedStatus(q);
  const shown = useMemo(() => (view ? view.previews.filter(isShownTile) : []), [view]);
  const landed = shown.filter(isLandedTile);
  const byId = (pid: string | null) => (pid ? view?.previews.find((p) => p.id === pid) : undefined);
  // The open picture: the one chosen in the list, else the first that has come through. Its Make final price is the api's quote for one final.
  const selectedPreview = landed.find((p) => p.id === selectedId) ?? landed[0];
  // "Change this preview": pick that exact preview (any of the post's, not just the open list), then bring its change panel into view. If it cannot be opened, say so; never open another.
  const openChange = (pid: string) => {
    const target = view?.previews.find((p) => p.id === pid);
    if (!target || !landed.some((p) => p.id === pid)) {
      setChangeNote(P.change.missing);
      return;
    }
    setChangeNote(null);
    setSelectedId(pid);
    setFocusTick((n) => n + 1);
  };
  // A part picked on the picture: its controls are opened, and brought into view where the panel is below the picture.
  const pickPart = (k: PartKey) => {
    setPart(k);
    setPickTick((n) => n + 1);
  };
  const finalQuote = useFinalPrice(
    selectedPreview ? [{ creativeId: id, previewId: selectedPreview.id, ad: selectedPreview.ad ? { needsReset: selectedPreview.ad.needsReset, finalRefused: selectedPreview.ad.finalRefused } : null }] : [],
    !!selectedPreview && isActionable(selectedPreview) && !finalEndedOf(selectedPreview, view?.finals) && canMake && availability.capabilities.final === "on" && !finalOff,
  );

  if (status === "loading" || phase === "brief") {
    return <Skeleton aria-busy="true" aria-label={C.loading} className="h-80 rounded-lg" />;
  }
  if (status === "offline") return <QueryError what={C.error.what} kind="offline" />;
  if (!view) {
    if (q.error instanceof ApiError && q.error.status === 404) {
      return <EmptyState icon={NoPostIcon} title={C.notFound.title} description={C.notFound.description} action={{ label: C.backToStudio, href: STUDIO_ROUTES.home }} />;
    }
    return <QueryError what={C.error.what} onRetry={() => void q.refetch()} />;
  }

  const onHeart = (p: PreviewView, on: boolean) => {
    heart.mutate(
      { previewId: p.id, on },
      {
        onSuccess: (r) => setAnnouncement(on ? C.heartAdded(r.shortlistCount) : C.heartRemoved(r.shortlistCount)),
        onError: (e) => toast.error(studioRefusal(e).text),
      },
    );
  };

  const activeJob = view.jobs.find((j) => j.id);
  const progress = makingProgress(view);
  const tiles = shown.length;
  const pendingTiles = phase === "making" ? Math.max(0, progress.total - tiles) : 0;
  const viewerIndex = Math.max(0, landed.findIndex((p) => p.id === viewerId));
  const finals = latestFinals(view.finals);
  const summary = finalsSummary(finals);
  const photoAlt = (pid: string) => {
    const p = view.previews.find((x) => x.id === pid);
    return F.alt(p?.headline ?? "", p?.productTitle ?? "");
  };
  const previewAlt = (pid: string) => {
    const p = view.previews.find((x) => x.id === pid);
    return STUDIO_COPY.finalReview.previewAlt(p?.headline ?? "", p?.productTitle ?? "");
  };
  const postFinal = postFinalId ? finals.find((f) => f.id === postFinalId) : undefined;
  const firstActionable = view.previews.find(isActionable);

  const retryPreviews = () => {
    setRetryRefusal(undefined);
    press.mutate(
      { id, kind: "previews", count: view.brief.count, receipts: receiptsOf(failedQuote.quote) },
      {
        onError: (e) => {
          const r = studioRefusal(e, "Making previews");
          // Switched off while the merchant was here: the designed card, no error and no toast.
          if (r.tone === "not_released") setReleasedOff(true);
          else setRetryRefusal(r);
        },
      },
    );
  };

  // Words only (S20): option cards instead of previews, with the same heart, Shortlist and hand-off. Its own switch, never the picture maker's.
  const words = view.kind === "words";
  const finalsReady = finals.filter((f) => f.state === "ready").length;
  const toLookAt = landed.filter((p) => isActionable(p) && !p.liked).length;
  const allDone = words ? wordsSettled(view) : finalIsReady(view);
  const steps = words ? (
    <StudioSteps current={3} words allDone={allDone} />
  ) : (
    <StudioSteps current={allDone ? 4 : 2} labels={stepLabels({ toLookAt, finalsReady })} />
  );
  if (words) {
    return (
      <div className="space-y-4">
        <BackToPlan planId={view.brief.planId} />
        {steps}
        <WordsWorkspace view={view} />
      </div>
    );
  }

  const selected = selectedPreview;
  const selectedIndex = selected ? landed.indexOf(selected) : -1;
  const productNames = view.brief.productIds.map((pid) => view.previews.find((p) => p.productId === pid)?.productTitle ?? "").filter(Boolean);
  const finalOn = availability.loading ? "unknown" : availability.capabilities.final === "on" && !finalOff ? "on" : "coming_soon";

  const makeSelectedFinal = () => {
    if (!selected) return;
    // The heart is the approval: making a final from this page is saying yes to this preview, so it is hearted first, then priced and confirmed in the sheet.
    if (selected.liked) {
      setFinalOpen(true);
      return;
    }
    heart.mutate(
      { previewId: selected.id, on: true },
      {
        onSuccess: () => setFinalOpen(true),
        onError: (e) => toast.error(studioRefusal(e).text),
      },
    );
  };
  const finalItems: ShortlistItem[] = selected
    ? [{ creativeId: id, previewId: selected.id, state: "shortlisted", headline: selected.headline ?? "", productTitle: selected.productTitle, thumbUrl: selected.thumbUrl, likedAt: null, lapsed: false, waitingLong: false, ad: selected.ad ? { needsReset: selected.ad.needsReset, finalRefused: selected.ad.finalRefused } : null }]
    : [];

  return (
    <div className="space-y-4" data-slot="studio-creative" data-phase={phase}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link href={STUDIO_ROUTES.home} className="text-sm underline underline-offset-2">
            ‹ {P.header.back}
          </Link>
          <BackToPlan planId={view.brief.planId} />
        </div>
        <div className="flex flex-wrap gap-2">
          {canMake && (
            <Button asChild variant="outline" className="h-11">
              <Link href={planHref(id)}>{P.header.editBrief}</Link>
            </Button>
          )}
          <Button asChild variant="outline" className="h-11">
            <Link href={STUDIO_PATHS.shortlist}>{P.header.shortlist}</Link>
          </Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{P.header.line(shown.length, landed.length)}</p>
      {steps}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {finalsReady > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-3 text-sm" data-slot="studio-final-banner">
          <span className="min-w-0 flex-1">
            <b>{P.banner.text}</b> {P.banner.rest}
          </span>
          <Button asChild size="sm" className="h-11 sm:h-8">
            <Link href="/dashboard/content/needs-ok">{P.banner.action}</Link>
          </Button>
        </div>
      )}

      {phase === "making" && (
        <MakingCard
          done={progress.done}
          total={progress.total}
          stopping={cancel.isPending}
          onStop={activeJob?.id && canMake ? () => cancel.mutate(activeJob.id!, { onSuccess: (r) => toast(stoppedLine({ isBatch: false }, r?.stopCharges)) }) : undefined}
        />
      )}

      {phase === "failed" && (releasedOff || failedQuote.notReleased) && (
        <ComingSoon
          title={STUDIO_COPY.comingSoon.previews.title}
          description={STUDIO_COPY.comingSoon.previews.description}
          actions={
            <Button asChild variant="outline" className="h-11">
              <Link href={planHref(id)}>{C.allFailed.backToPlan}</Link>
            </Button>
          }
        />
      )}
      {phase === "failed" && !releasedOff && !failedQuote.notReleased && (
        <FailedCard
          quote={{ state: failedQuote.quote ? "quote" : failedQuote.unavailable ? "unavailable" : "loading", peaks: failedQuote.quote?.totalPeaks }}
          left={left}
          count={view.brief.count}
          canMake={canMake}
          pending={press.isPending}
          refusal={retryRefusal}
          planHref={planHref(id)}
          onTryAgain={retryPreviews}
          onRetryQuote={() => void failedQuote.refetch()}
          makeLabel={STUDIO_COPY.brief.make(view.brief.count)}
        />
      )}
      {phase === "all_dropped" && <AllDroppedCard notes={view.safetySummary.notes} planHref={planHref(id)} />}

      {(phase === "making" || phase === "ready") && (
        <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
          <CreativeList previews={shown} waiting={pendingTiles} total={Math.max(progress.total, shown.length)} finals={finals} earlier={view.earlier} selectedId={selected?.id ?? null} onSelect={setSelectedId} />
          <div className="min-w-0 space-y-4">
            {selected ? (
              <div className="grid items-start gap-4 xl:grid-cols-2">
                <PreviewDetail
                  preview={selected}
                  number={selectedIndex + 1}
                  alt={C.previewAlt(selectedIndex + 1, landed.length, selected.headline ?? "", selected.productTitle ?? "")}
                  canMake={canMake}
                  final={finalOn}
                  finalQuote={{ state: finalQuote.quote ? "quote" : finalQuote.unavailable ? "unavailable" : "loading", peaks: finalQuote.quote?.peaks, free: finalQuote.quote?.free }}
                  // A heart, a skip or a final while a typed change is being read would make that change fail as "changed by someone else".
                  pending={heart.isPending || skip.isPending || say.of(selected.id).pending}
                  onPrev={selectedIndex > 0 ? () => setSelectedId(landed[selectedIndex - 1]!.id) : undefined}
                  onNext={selectedIndex < landed.length - 1 ? () => setSelectedId(landed[selectedIndex + 1]!.id) : undefined}
                  made={finalEndedOf(selected, view.finals) === "exists"}
                  onMakeFinal={makeSelectedFinal}
                  onHeart={(on) => onHeart(selected, on)}
                  onSkip={() => setSkipId(selected.id)}
                  onLook={() => setViewerId(selected.id)}
                  picking={isActionable(selected) && canMake && !selected.ad ? { part: shownPart(selected, part), onPick: pickPart } : undefined}
                />
                {isActionable(selected) && canMake && selected.ad && (
                  // A designed ad takes none of the classic changes: its own Edit screen is the one place.
                  <div id="studio-change-preview" className="scroll-mt-20 rounded-lg border p-3" data-slot="studio-change-preview">
                    <Button asChild variant="outline" className="h-11">
                      <Link href={STUDIO_PATHS.editAd(id, selected.id)}>{STUDIO_COPY.shortlist.editAd}</Link>
                    </Button>
                  </div>
                )}
                {isActionable(selected) && canMake && !selected.ad && (
                  <details open id="studio-change-preview" className="scroll-mt-20 rounded-lg border px-3" data-slot="studio-change-preview">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">{P.change.summary}</summary>
                    <div className="pb-3">
                      <TweakContainer
                        key={selected.id}
                        view={view}
                        preview={selected}
                        canMake={canMake}
                        hidePicture
                        part={shownPart(selected, part)}
                        onPart={setPart}
                        say={say}
                        saving={heart.isPending || skip.isPending}
                        onHistory={() => setHistoryOpen(true)}
                        alt={C.previewAlt(selectedIndex + 1, landed.length, selected.headline ?? "", selected.productTitle ?? "")}
                      />
                    </div>
                  </details>
                )}
              </div>
            ) : (
              <p role="status" className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                {P.list.making}
              </p>
            )}
            {phase === "ready" && <p className="text-sm text-muted-foreground">{C.disclosure}</p>}
            <DroppedLine
              count={view.safetySummary.dropped}
              notes={view.safetySummary.notes}
              onChangeWording={
                firstActionable && canMake
                  ? () => {
                      setPart("headline");
                      openChange(firstActionable.id);
                    }
                  : undefined
              }
            />
            {phase === "ready" && landed.some(isActionable) && canMake && (
              <section className="space-y-2 rounded-lg border bg-card p-3 sm:p-4" aria-labelledby="studio-more-choices">
                <h2 id="studio-more-choices" className="text-base font-semibold">
                  {P.moreChoices.title}
                </h2>
                <div className="flex flex-wrap gap-4">
                  <OneMore id={id} canMake={canMake} count={1} whole={view.brief.productIds.length === 0} />
                  <OneMore id={id} canMake={canMake} count={2} whole={view.brief.productIds.length === 0} />
                </div>
                <p className="text-sm text-muted-foreground">{P.moreChoices.help}</p>
              </section>
            )}
            <div id="studio-earlier">
              <EarlierPreviews previews={view.earlier} />
            </div>
          </div>
        </div>
      )}

      {finals.length > 0 && (
        <section aria-labelledby="studio-finals-title" className="space-y-3 rounded-lg border bg-card p-3 sm:p-4">
          <h2 id="studio-finals-title" className="text-lg font-semibold">
            {F.title}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {finals.map((f) => (
              <li key={f.id}>
                <FinalTile
                  final={f}
                  alt={photoAlt(f.previewId)}
                  canMake={canMake && !say.of(f.previewId).pending}
                  picture={
                    f.state === "ready" ? (
                      <FinalReview
                        creativeId={id}
                        finalId={f.id}
                        finalAlt={photoAlt(f.previewId)}
                        previewAlt={previewAlt(f.previewId)}
                        canPost={canMake}
                        onChoose={() => setPostFinalId(f.id)}
                      />
                    ) : undefined
                  }
                  onTryAgain={() => {
                    const p = byId(f.previewId);
                    if (p) onHeart(p, true);
                    router.push(STUDIO_PATHS.shortlist);
                  }}
                  onTweakPreview={() => openChange(f.previewId)}
                />
              </li>
            ))}
          </ul>
          {summary && <p className="text-sm text-muted-foreground">{summary}</p>}
        </section>
      )}

      {changeNote && (
        <p role="alert" className="rounded-lg border p-3 text-sm">
          {changeNote}
        </p>
      )}

      <BriefSummary view={view} productNames={productNames} editHref={planHref(id)} />
      <CreativeMore view={view} previews={landed} canMake={canMake} onHistory={() => setHistoryOpen(true)} />

      <PlatformSheet
        open={postFinal !== undefined}
        onOpenChange={(o) => !o && setPostFinalId(null)}
        view={view}
        finalId={postFinalId ?? ""}
        headline={view.previews.find((x) => x.id === postFinal?.previewId)?.headline ?? ""}
        canPost={canMake}
      />

      <MakeFinalSheet open={finalOpen && !!selected} onOpenChange={setFinalOpen} items={finalItems} onNotReleased={() => setFinalOff(true)} />

      <PreviewViewer
        previews={landed}
        index={viewerIndex}
        open={viewerId !== null && landed.length > 0}
        canMake={canMake && !say.anyPending}
        onIndex={(i) => setViewerId(landed[i]?.id ?? null)}
        onClose={() => setViewerId(null)}
        onHeart={onHeart}
        onTweak={(p) => {
          setViewerId(null);
          setSelectedId(p.id);
        }}
        onSkip={(p) => {
          setViewerId(null);
          setSkipId(p.id);
        }}
      />

      <VersionHistorySheet creativeId={id} open={historyOpen} onOpenChange={setHistoryOpen} previews={landed} canMake={canMake && !say.anyPending} />

      <NotForMeDialog
        open={skipId !== null}
        onOpenChange={(o) => !o && setSkipId(null)}
        pending={skip.isPending}
        onConfirm={(reasons) => {
          if (!skipId) return;
          skip.mutate(
            { previewId: skipId, reasons },
            {
              onSuccess: () => {
                setSkipId(null);
                setAnnouncement(C.skipped);
              },
              onError: (e) => toast.error(studioRefusal(e).text),
            },
          );
        }}
      />
    </div>
  );
}
