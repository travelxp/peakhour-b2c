"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { useStudioNoPlan, usePeaksLeft } from "@/components/studio/studio-quote";
import { CARD, PlanCard, SayBox, type PlanPrice } from "@/components/studio/easy/easy-start";
import { PlanningCard } from "@/components/studio/easy/easy-planning";
import { useFirstLight } from "@/components/studio/easy/first-light";
import { AsideCard, DriveLink, PickCard, WorkingCard, type ActPrice } from "@/components/studio/easy/easy-options";
import { EasyPost } from "@/components/studio/easy/easy-post";
import { useEasyDraft } from "@/components/studio/easy/use-easy-draft";
import { usePlanning } from "@/components/studio/easy/use-easy-planning";
import {
  FLOW_KEYS,
  useCreative,
  useFinalQuote,
  useHeart,
  useMakeFinals,
  usePatchBrief,
  usePress,
  usePressQuote,
  useStudioAbilities,
} from "@/hooks/use-studio-flow";
import { useStudioAvailability } from "@/hooks/use-studio";
import { useAuth } from "@/providers/auth-provider";
import { ApiError } from "@/lib/api";
import { easyApi, type EasyPlan } from "@/lib/api/studio-easy";
import { lightBoxes, readyCount, unknownBoxes } from "@/lib/studio-first-light";
import { alreadyBought, handOff, markDone, workToResume, EASY_COUNT, EASY_FEWER, easyStage, latestByPreview, pickable, readSession, readyFinal, writeSession, type Bought, type EasySession, wasBought } from "@/lib/studio-easy";
import { EASY_COPY as C } from "@/lib/studio-easy-copy";
import { STUDIO_COPY } from "@/lib/studio-copy";
import {
  canMakePictures,
  finalsSummary,
  gotNoAnswer,
  makingProgress,
  receiptsOf,
  studioRefusal,
  type StudioRefusal,
} from "@/lib/studio-flow";
import { formatInBusinessZone } from "@/lib/zoned-format";

const subscribeNever = () => () => {};
const NO_ANSWER: StudioRefusal = { code: "NETWORK", tone: "error", text: STUDIO_COPY.refusal.noAnswer, action: "retry" };

/** The simple Make page (owner approved 2026-12-29). It is drawn once the person and business are known: what it remembers is theirs. */
export function EasyMake() {
  const { user, business } = useAuth();
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  if (!mounted || !user?._id || !business?._id) return <LoadingState shape="split" label={C.loading} />;
  return <EasyFlow key={`${user._id}.${business._id}`} userId={user._id} businessId={business._id} />;
}

type Outcome = { kind: "done"; when: string; channel: string; plan: EasyPlan; earlier?: string } | { kind: "posted"; channel: string } | { kind: "saved" };

function EasyFlow({ userId, businessId }: { userId: string; businessId: string }) {
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const { canMake } = useStudioAbilities();
  const availability = useStudioAvailability();
  const noPlan = useStudioNoPlan();
  const left = usePeaksLeft();

  const suggestions = useQuery({
    queryKey: ["studio-easy-suggestions", org?._id ?? null, business?._id ?? null],
    queryFn: () => easyApi.suggestions(),
    retry: false,
    staleTime: 60_000,
  });
  const list = suggestions.data?.suggestions ?? [];
  const [at, setAt] = useState(0);

  const [session, setSessionState] = useState<EasySession | null>(() => readSession(userId, businessId));
  const sessionRef = useRef(session);
  const setSession = useCallback(
    (s: EasySession | null) => {
      sessionRef.current = s;
      writeSession(userId, businessId, s);
      setSessionState(s);
    },
    [userId, businessId],
  );
  const patchSession = useCallback((p: Partial<EasySession>) => sessionRef.current && setSession({ ...sessionRef.current, ...p }), [setSession]);

  // Once: what was started on another device is offered as a line, never put over the page.
  const resume = useQuery({
    queryKey: ["studio-easy-resume", userId, businessId],
    queryFn: async () => {
      const found = await workToResume(userId, businessId, sessionRef.current, C.resumedTitle);
      return found;
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const [taken, setTaken] = useState(false);
  const creativeId = session?.creativeId;
  /** The draft saved by this visit: reading it for the first time never takes the page (and the words typed on it) away. */
  const [createdHere, setCreatedHere] = useState<string | null>(null);
  const q = useCreative(creativeId);
  const view = creativeId ? q.data : undefined;
  const viewStage = view ? easyStage(view) : undefined;
  const started = !!viewStage && viewStage !== "start";
  // A typed plan and a plan something was made from are kept; a suggestion nothing was made from is read fresh, so its facts are today's.
  const plan = session && (session.asked || started) ? session.plan : (list[at % Math.max(1, list.length)] ?? session?.plan);
  const gone = q.error instanceof ApiError && q.error.status === 404;
  // "Back" shows the plan again while the options stay where they are.
  /** A priced press is on its way: the plan it is for is not saved over meanwhile. */
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [refusal, setRefusal] = useState<StudioRefusal | undefined>();
  const [chosen, setChosen] = useState<string | null>(null);
  const pressing = useRef(false);

  /** A plan that is not the one being worked on: its draft is kept only while nothing has been made from it. */
  const showPlan = useCallback(
    (next: EasyPlan | null, asked = false) => {
      const s = sessionRef.current;
      // What is left behind with pictures made is not picked up again here.
      if (s?.creativeId && qc.getQueriesData<{ id: string; status: string }>({ queryKey: [FLOW_KEYS.creative] }).some(([, d]) => d?.id === s.creativeId && d?.status !== "brief")) markDone(userId, businessId, s.creativeId);
      const keep = s?.creativeId && qc.getQueriesData<{ id: string; status: string }>({ queryKey: [FLOW_KEYS.creative] }).some(([, d]) => d?.id === s.creativeId && d?.status === "brief");
      setRefusal(undefined);
      setChosen(null);
      setBack(false);
      setOutcome(null);
      setSession(next ? { plan: next, ...(asked ? { asked } : {}), ...(keep ? { creativeId: s.creativeId } : {}) } : null);
    },
    [qc, setSession, userId, businessId],
  );

  const planning = usePlanning(useCallback((p: EasyPlan) => showPlan(p, true), [showPlan]));

  // Not switched on: no box to type into, rather than one that refuses.
  const canPlan = availability.easyPlan && !planning.unavailable;
  const picturesOn = !!plan && canMakePictures(availability.capabilities, plan.products.length === 0);
  const comingSoon = !availability.loading && !picturesOn;
  // Posted or scheduled already (seen on a later visit): there is nothing left to do with it.
  const stage = viewStage === "sent" || !viewStage ? "start" : viewStage;
  const making = view && stage === "making" ? lightBoxes(view) : null;
  const makingTotal = view ? makingProgress(view).total : 0;
  const makingTitle = (view?.jobs.some((j) => j.kind === "more") ? C.makingMore : C.makingTitle)(making?.length ?? makingTotal, plan?.products[0]?.title || plan?.title || "");
  const light = useFirstLight(making && view ? { creativeId: view.id, title: makingTitle, boxes: making } : null, stage === "making" || stage === "pick" ? view : undefined, stage === "pick");

  // Posted or scheduled on an earlier visit: forgotten, so Make opens on a suggestion.
  useEffect(() => {
    if (viewStage !== "sent") return;
    if (creativeId) markDone(userId, businessId, creativeId);
    setSession(null);
  }, [viewStage, creativeId, userId, businessId, setSession]);

  const draft = useEasyDraft({
    plan,
    creativeId,
    enabled: canMake && !busy && !!plan && !started && !outcome && !planning.planning && !noPlan && !availability.loading && picturesOn && (!creativeId || !!view || gone),
    onCreated: (id) => {
      setCreatedHere(id);
      setSession({ plan: plan!, ...(sessionRef.current?.asked ? { asked: true } : {}), creativeId: id });
    },
  });
  const quoteOn = canMake && !!creativeId && ((stage === "start" && draft.synced) || stage === "failed") && !noPlan;
  // ★One number for the quote, the label and the press.
  const count: number = stage === "failed" ? (view?.brief.count ?? EASY_COUNT) : EASY_COUNT;
  const quote = usePressQuote(creativeId, "previews", count, quoteOn, draft.snapshot);
  // ★A price kept from an earlier look at this plan is not one the api can be pressed at: the press carries only a count, so it would make whatever plan the api holds now.
  const priced = quoteOn ? quote.quote : undefined;
  const short = left !== null && !!priced && priced.totalPeaks > left;
  const fewer = usePressQuote(creativeId, "previews", EASY_FEWER, short && count > EASY_FEWER, draft.snapshot);

  const press = usePress();
  const patch = usePatchBrief(creativeId);
  const heart = useHeart(creativeId ?? "");
  const finals = useMakeFinals();

  // ★A lost press that the page now SHOWS was made is settled: its "Try again" goes, and the next press is a new one and is not swallowed.
  const lostPress = session?.lost;
  useEffect(() => {
    if (!view || !lostPress || !wasBought(view, lostPress)) return;
    patchSession({ lost: undefined });
    setRefusal(undefined);
  }, [view, lostPress, patchSession]);

  // The idea is linked only once the api is seen to have accepted the press: a refused press must not leave it on a draft the next plan reuses.
  const idea = session?.idea;
  useEffect(() => {
    if (!idea || !started) return;
    void patch.mutateAsync(idea).then(
      () => patchSession({ idea: undefined }),
      () => undefined,
    );
    // Once per idea and creative: `patch` is a new object on every draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea?.ideaId, creativeId, started]);

  // What "Advanced" opens is what is on the screen now.
  const handed = plan ? JSON.stringify({ plan, ...(creativeId && draft.synced && !started ? { creativeId } : {}) }) : "";
  useEffect(() => {
    handOff(businessId, handed ? (JSON.parse(handed) as { plan: EasyPlan; creativeId?: string }) : null);
  }, [handed, businessId]);

  /**
   * One priced press. ★A lost answer never buys twice: what the press was for is kept, and the next press first reads what is really there; when that can't be read,
   * nothing is pressed.
   */
  const buy = async (bought: Bought, run: () => Promise<void>, what: string) => {
    if (pressing.current || !creativeId) return;
    pressing.current = true;
    setBusy(true);
    setRefusal(undefined);
    try {
      const lost = sessionRef.current?.lost;
      if (lost) {
        let there: boolean;
        try {
          there = await alreadyBought(creativeId, lost);
        } catch {
          setRefusal(NO_ANSWER);
          return;
        }
        patchSession({ lost: undefined });
        if (there) {
          setBack(false);
          await q.refetch();
          return;
        }
      }
      await run();
      setBack(false);
      await q.refetch();
    } catch (e) {
      if (gotNoAnswer(e)) {
        patchSession({ lost: bought });
        setRefusal(NO_ANSWER);
      } else setRefusal(studioRefusal(e, what));
    } finally {
      pressing.current = false;
      setBusy(false);
    }
  };

  const make = (n: number) => {
    // ★Never a press of a plan the api is not known to hold.
    if (!quoteOn) return;
    const from = n === count ? quote : fewer;
    const shown = from.quote;
    // ★Never a press without its price: with no receipt the api would charge the live rate.
    if (!shown) return void from.refetch();
    void buy(
      { kind: "previews" },
      async () => {
        // What was bought is what a later visit shows.
        patchSession({ plan, ...(stage === "start" ? { idea: plan?.ideaId ? { ideaId: plan.ideaId, ...(plan.ideaKind ? { ideaKind: plan.ideaKind } : {}) } : undefined } : {}) });
        await press.mutateAsync({ id: creativeId!, kind: "previews", count: n, receipts: receiptsOf(shown) });
      },
      "Making previews",
    );
  };
  // Kept for "Try again": the handlers are made new each draw, so the newest price is the one sent.
  const pressed = useRef<{ kind: "make"; n: number } | { kind: "use"; previewId: string } | { kind: "more" }>(undefined);

  const landed = useMemo(() => (view ? pickable(view) : []), [view]);
  const pick = useQuery({
    queryKey: ["studio-easy-pick", creativeId ?? null, landed.map((p) => p.id).join(",")],
    queryFn: () => easyApi.pick(creativeId!),
    enabled: stage === "pick" && !!creativeId && landed.length > 0,
    retry: false,
    staleTime: Infinity,
  });
  const pickId = pick.data?.previewId && landed.some((p) => p.id === pick.data.previewId) ? pick.data.previewId : null;
  const selectedId = (chosen && landed.some((p) => p.id === chosen) ? chosen : null) ?? pickId ?? landed[0]?.id ?? "";

  const finalOn = availability.capabilities.final === "on";
  // A free final needs no plan, so its price is read either way.
  const finalQuote = useFinalQuote(1, stage === "pick" && canMake && finalOn);
  const moreQuote = usePressQuote(creativeId, "more", EASY_FEWER, (stage === "pick" || stage === "aside") && canMake && picturesOn && !noPlan);

  const takeOne = (previewId: string) => {
    const shown = finalQuote.quote;
    const preview = landed.find((p) => p.id === previewId);
    if (!preview || !creativeId) return;
    if (!shown) return;
    void buy(
      { kind: "final", previewId: preview.id },
      async () => {
        // The heart is the merchant's yes to this picture; the final is made from it.
        if (preview.state !== "shortlisted") await heart.mutateAsync({ previewId: preview.id, on: true });
        const r = await finals.mutateAsync({ items: [{ creativeId, previewId: preview.id }], quoteToken: shown.token });
        if (r.refused) throw new ApiError(r.refused.code, r.refused.message, 402);
      },
      "Making a final",
    );
  };

  const more = () => {
    const shown = moreQuote.quote;
    if (!shown || !view) return;
    void buy(
      { kind: "more", had: view.previews.length },
      async () => {
        await press.mutateAsync({ id: view.id, kind: "more", count: EASY_FEWER, receipts: receiptsOf(shown) });
      },
      "Making previews",
    );
  };

  const onRequote = () => setRefusal(undefined);
  const press_ = (what: NonNullable<typeof pressed.current>) => {
    pressed.current = what;
    if (what.kind === "make") make(what.n);
    else if (what.kind === "use") takeOne(what.previewId);
    else more();
  };

  if (outcome?.kind === "posted") {
    return (
      <section className={CARD} aria-labelledby="studio-easy-posted">
        <h2 id="studio-easy-posted" className="font-display text-xl font-semibold">
          {C.postedTitle(outcome.channel)}
        </h2>
        <p className="text-sm">{C.postedText}</p>
        <Button type="button" className="h-11" onClick={() => showPlan(null)}>
          {C.backToMake}
        </Button>
      </section>
    );
  }
  if (outcome?.kind === "done" && outcome.earlier !== undefined) {
    return (
      <section className={CARD} aria-labelledby="studio-easy-earlier">
        <h2 id="studio-easy-earlier" className="font-display text-xl font-semibold">
          {C.earlierTitle(outcome.when)}
        </h2>
        <p className="text-sm">{C.earlierText(outcome.channel)}</p>
        <blockquote className="whitespace-pre-wrap rounded-lg border bg-muted p-3 text-sm">{outcome.earlier}</blockquote>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="h-11">
            <Link href="/dashboard/calendar">{C.changeInCalendar}</Link>
          </Button>
          <Button type="button" variant="ghost" className="h-11" onClick={() => showPlan(null)}>
            {C.backToMake}
          </Button>
        </div>
      </section>
    );
  }
  if (outcome?.kind === "saved") {
    return (
      <section className={CARD} aria-labelledby="studio-easy-saved">
        <h2 id="studio-easy-saved" className="font-display text-xl font-semibold">
          {C.savedTitle}
        </h2>
        <p className="text-sm">
          {C.savedText}
          <DriveLink />.
        </p>
        <Button type="button" className="h-11" onClick={() => showPlan(null)}>
          {C.backToMake}
        </Button>
      </section>
    );
  }
  if (outcome?.kind === "done") {
    const next = list.find((s) => s.title !== outcome.plan.title);
    const day = next?.suggestedAt ? formatInBusinessZone(next.suggestedAt, undefined, { day: "numeric", month: "short" }, next.timeZone) : "";
    return (
      <section className={CARD} aria-labelledby="studio-easy-done">
        <h2 id="studio-easy-done" className="font-display text-xl font-semibold">
          {C.doneTitle(outcome.when)}
        </h2>
        <p className="text-sm">
          {C.doneText(outcome.channel)}
          <Link href="/dashboard/content/plan" className="underline underline-offset-2">
            {C.contentPlan}
          </Link>
          {C.doneUntil}
        </p>
        {next && (
          <p className="text-sm">
            <b>{C.next}</b> {next.title}
            {day ? C.nextFor(day) : "."}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {next && (
            <Button
              type="button"
              className="h-11"
              onClick={() => {
                setAt(list.indexOf(next));
                showPlan(null);
              }}
            >
              {C.seeNext}
            </Button>
          )}
          <Button type="button" variant="ghost" className="h-11" onClick={() => showPlan(null)}>
            {C.doneForNow}
          </Button>
        </div>
      </section>
    );
  }

  if (planning.planning) {
    const p = planning.planning;
    return (
      <PlanningCard
        planning={p}
        onCancel={planning.cancel}
        onRetry={() => planning.start(p.request)}
        onAnswer={(productId) => planning.start({ ...p.request, answer: { productId } })}
      />
    );
  }

  // Coming back: what was being worked on is read before anything is offered, so nothing is offered twice. A read that has failed once leaves the page up.
  if (creativeId && !view && !gone && createdHere !== creativeId && q.errorUpdateCount === 0) return <LoadingState shape="split" label={C.loading} />;

  const other = list.findIndex((x) => x.title !== plan?.title) >= 0;
  const another =
    plan && other
      ? () => {
          const next = (list.findIndex((x) => x.title === plan.title) + 1) % list.length;
          setAt(next);
          showPlan(list[next]!);
        }
      : undefined;
  const more_: ActPrice = !picturesOn || noPlan
    ? { state: "off" }
    : moreQuote.quote
      ? { state: "ready", peaks: moreQuote.quote.totalPeaks }
      : moreQuote.unavailable
        ? { state: "failed", retry: () => void moreQuote.refetch() }
        : { state: "loading" };

  if (light.waiting && !back) {
    const { boxes, title } = light.waiting;
    const line = stage === "making" ? C.makingLine(readyCount(boxes), boxes.length) : C.madeLine(readyCount(boxes), boxes.length);
    return <WorkingCard title={title} line={line} note={C.makingNote} boxes={boxes} onShown={light.onShown} onBack={() => setBack(true)} />;
  }
  // Making, and nothing known of the pictures yet.
  if (view && !back && stage === "making") return <WorkingCard title={makingTitle} line={C.makingLine(0, makingTotal)} note={C.makingNote} boxes={unknownBoxes(makingTotal)} onBack={() => setBack(true)} />;
  if (view && !back && stage === "finalizing") return <WorkingCard title={C.finalizing} line={C.finalizingNote} note={STUDIO_COPY.quote.chargedOnlyIfItWorks} onBack={() => setBack(true)} />;
  if (view && !back && stage === "pick" && landed.length > 0) {
    const last = view.lastPress;
    const lost = (last?.failed ?? 0) + (last?.dropped ?? 0);
    const use_: ActPrice = !finalOn
      ? { state: "off" }
      : noPlan && !finalQuote.quote?.free
        ? { state: "noplan" }
        : finalQuote.quote
        ? left !== null && finalQuote.quote.peaks > left
          ? { state: "short" }
          : { state: "ready", peaks: finalQuote.quote.peaks, free: finalQuote.quote.free }
        : finalQuote.unavailable
          ? { state: "failed", retry: () => void qc.invalidateQueries({ queryKey: ["peaks-quote"] }) }
          : { state: "loading" };
    return (
      <PickCard
        options={landed}
        story={view.brief.format !== "feed"}
        selectedId={selectedId}
        onSelect={setChosen}
        pickId={pickId}
        why={pick.data?.why}
        channel={plan?.channel?.label}
        canMake={canMake}
        use={use_}
        more={more_}
        cameThrough={last && lost > 0 && last.delivered !== null ? C.cameThrough(last.delivered, last.delivered + lost, last.charged?.units ?? null) : undefined}
        note={finalsSummary([...latestByPreview(view.finals).values()]) ?? undefined}
        pending={busy}
        refusal={refusal}
        onUse={() => press_({ kind: "use", previewId: selectedId })}
        onMore={() => press_({ kind: "more" })}
        onRetry={() => pressed.current && press_(pressed.current)}
        onRequote={onRequote}
        onBack={() => setBack(true)}
        onAnother={another}
      />
    );
  }
  if (view && !back && stage === "aside") {
    return (
      <AsideCard
        more={more_}
        noPlan={noPlan}
        canMake={canMake}
        pending={busy}
        refusal={refusal}
        onMore={() => press_({ kind: "more" })}
        onRetry={() => pressed.current && press_(pressed.current)}
        onRequote={onRequote}
        onNewPlan={another ?? (() => showPlan(null))}
      />
    );
  }
  const done = view ? readyFinal(view) : undefined;
  if (view && plan && !back && stage === "post" && done) {
    return (
      <EasyPost
        view={view}
        final={done}
        plan={plan}
        canMake={canMake}
        saved={session?.post}
        onSaved={(post) => patchSession({ post })}
        onScheduled={(when, channel, how) => {
          markDone(userId, businessId, view.id);
          setSession(null);
          setOutcome(how?.posted ? { kind: "posted", channel } : { kind: "done", when, channel, plan, earlier: how?.earlier });
          void suggestions.refetch();
        }}
        onKeep={() => {
          markDone(userId, businessId, view.id);
          setSession(null);
          setOutcome({ kind: "saved" });
        }}
      />
    );
  }

  const failedMade = stage === "failed" && !back;
  const missing = priced?.missingPhoto?.[0];
  const price: PlanPrice = creativeId && !view && !gone && q.isError
    ? { state: "failed", text: C.readFailed, retry: () => void q.refetch() }
    : draft.failed
    ? { state: "failed", text: C.saveFailed, retry: draft.retry }
    : missing
      ? { state: "nophoto", productId: missing.productId, title: missing.title }
      : priced
      ? short && left !== null
        ? { state: "short", need: priced.totalPeaks, have: left, ...(count > EASY_FEWER && fewer.quote && fewer.quote.totalPeaks <= left ? { fewer: fewer.quote.totalPeaks } : {}) }
        : { state: "ready", peaks: priced.totalPeaks }
      : quoteOn && quote.unavailable
        ? { state: "failed", text: C.priceFailed, retry: () => void quote.refetch() }
        : { state: "loading" };

  return (
    <div className="space-y-4">
      {failedMade && view && (
        <div role="alert" className="rounded-lg border p-3 text-sm">
          <p className="font-semibold">{C.noneTitle}</p>
          <p>{view.safetySummary.notes.join(" ") || STUDIO_COPY.creative.allFailed.title}</p>
        </div>
      )}
      {!taken && resume.data && resume.data.creativeId !== creativeId && !started && (
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => {
            setTaken(true);
            setRefusal(undefined);
            setChosen(null);
            setBack(false);
            setSession(resume.data!);
          }}
        >
          {C.continuePost(resume.data.plan.products[0]?.title)}
        </Button>
      )}
      {plan ? (
        <PlanCard
          // A new plan starts with its boxes closed.
          key={`${plan.ideaId ?? ""}.${plan.title}`}
          plan={plan}
          asked={!!session?.asked && plan === session.plan}
          canMake={canMake}
          noPlan={noPlan}
          comingSoon={comingSoon || quote.notReleased || draft.notReleased}
          made={back && started}
          price={price}
          pending={busy}
          refusal={refusal}
          count={count}
          onMake={(n) => press_({ kind: "make", n })}
          onRetry={() => pressed.current && press_(pressed.current)}
          onPhoto={(productId, photo) =>
            showPlan({ ...plan, products: plan.products.map((x) => (x.id === productId ? { ...x, mediaId: photo.mediaId, ...(photo.url ? { photoUrl: photo.url } : {}) } : x)) }, true)
          }
          onOtherProduct={(product) => {
            // The words and setting were about the other product.
            const { ideaId: _i, ideaKind: _k, scene: _s, line: _l, ...rest } = plan;
            void [_i, _k, _s, _l];
            showPlan({ ...rest, title: C.postFor(product.title), why: "", products: [product] }, true);
          }}
          onShow={() => setBack(false)}
          onRequote={onRequote}
          onAnother={another}
          onChange={canPlan ? (text) => planning.start({ text, base: plan }) : undefined}
        />
      ) : null}
      {canMake && canPlan && <SayBox product={plan?.products[0]?.title} onPlan={(text) => planning.start({ text })} />}
      {!plan &&
        (suggestions.isError ? (
          <ErrorState what="your suggestions" {...(suggestions.error instanceof ApiError && suggestions.error.code === "LANGUAGE_NOT_READ" ? { reason: suggestions.error.message } : {})} onRetry={() => void suggestions.refetch()} />
        ) : suggestions.isPending ? (
          <LoadingState shape="split" label={C.loading} />
        ) : (
          <EmptyState title={C.noSuggestion.title} text={canMake && canPlan ? C.noSuggestion.text : C.noSuggestion.noBox} />
        ))}
    </div>
  );
}

