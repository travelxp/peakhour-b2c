"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { useStudioNoPlan, usePeaksLeft } from "@/components/studio/studio-quote";
import { CARD, PlanCard, SayBox, type PlanPrice } from "@/components/studio/easy/easy-start";
import { PlanningCard } from "@/components/studio/easy/easy-planning";
import { DriveLink, PickCard, WorkingCard, type ActPrice } from "@/components/studio/easy/easy-options";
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
import {
  alreadyBought,
  EASY_COUNT,
  EASY_FEWER,
  easyStage,
  pickable,
  readSession,
  readyFinal,
  writeSession,
  type Bought,
  type EasySession,
} from "@/lib/studio-easy";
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

type Outcome = { kind: "done"; when: string; channel: string; plan: EasyPlan } | { kind: "saved" };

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

  const creativeId = session?.creativeId;
  const q = useCreative(creativeId);
  const view = creativeId ? q.data : undefined;
  const viewStage = view ? easyStage(view) : undefined;
  const started = !!viewStage && viewStage !== "start";
  // A typed plan and a plan something was made from are kept; a suggestion nothing was made from is read fresh, so its facts are today's.
  const plan = session && (session.asked || started) ? session.plan : (list[at % Math.max(1, list.length)] ?? session?.plan);
  const gone = q.error instanceof ApiError && q.error.status === 404;
  // "Back" shows the plan again while the options stay where they are.
  const [back, setBack] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [refusal, setRefusal] = useState<StudioRefusal | undefined>();
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pressing = useRef(false);

  /** A plan that is not the one being worked on: its draft is kept only while nothing has been made from it. */
  const showPlan = useCallback(
    (next: EasyPlan | null, asked = false) => {
      const s = sessionRef.current;
      const keep = s?.creativeId && qc.getQueriesData<{ id: string; status: string }>({ queryKey: [FLOW_KEYS.creative] }).some(([, d]) => d?.id === s.creativeId && d?.status === "brief");
      setRefusal(undefined);
      setChosen(null);
      setBack(false);
      setOutcome(null);
      setSession(next ? { plan: next, ...(asked ? { asked } : {}), ...(keep ? { creativeId: s.creativeId } : {}) } : null);
    },
    [qc, setSession],
  );

  const planning = usePlanning(useCallback((p: EasyPlan) => showPlan(p, true), [showPlan]));

  // Not switched on: no box to type into, rather than one that refuses.
  const canPlan = availability.easyPlan && !planning.unavailable;
  const picturesOn = !!plan && canMakePictures(availability.capabilities, plan.products.length === 0);
  const comingSoon = !availability.loading && !picturesOn;
  // Posted or scheduled already (seen on a later visit): there is nothing left to do with it.
  const stage = viewStage === "sent" || !viewStage ? "start" : viewStage;

  // Posted or scheduled on an earlier visit: forgotten, so Make opens on a suggestion.
  useEffect(() => {
    if (viewStage === "sent") setSession(null);
  }, [viewStage, setSession]);

  const draft = useEasyDraft({
    plan,
    creativeId,
    enabled: canMake && !!plan && !started && !outcome && !planning.planning && !noPlan && !availability.loading && picturesOn && (!creativeId || !!view || gone),
    onCreated: (id) => setSession({ plan: plan!, ...(sessionRef.current?.asked ? { asked: true } : {}), creativeId: id }),
  });
  const quoteOn = canMake && !!creativeId && ((stage === "start" && draft.synced) || stage === "failed") && !noPlan;
  const count = stage === "failed" ? (view?.brief.count ?? EASY_COUNT) : EASY_COUNT;
  const quote = usePressQuote(creativeId, "previews", count, quoteOn, draft.snapshot);
  const short = quoteOn && left !== null && !!quote.quote && quote.quote.totalPeaks > left;
  const fewer = usePressQuote(creativeId, "previews", EASY_FEWER, short, draft.snapshot);

  const press = usePress();
  const patch = usePatchBrief(creativeId);
  const heart = useHeart(creativeId ?? "");
  const finals = useMakeFinals();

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

  const make = (n: 2 | 4) => {
    const shown = n === 2 ? fewer.quote : quote.quote;
    // ★Never a press without its price: with no receipt the api would charge the live rate.
    if (!shown) return void (n === 2 ? fewer : quote).refetch();
    void buy(
      { kind: "previews" },
      async () => {
        // What was bought is what a later visit shows.
        patchSession({ plan });
        // The idea is linked only now: looking at it saved nothing about it.
        if (plan?.ideaId && stage === "start") await patch.mutateAsync({ ideaId: plan.ideaId, ...(plan.ideaKind ? { ideaKind: plan.ideaKind } : {}) });
        await press.mutateAsync({ id: creativeId!, kind: "previews", count: n, receipts: receiptsOf(shown) });
      },
      "Making previews",
    );
  };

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
  const finalQuote = useFinalQuote(1, stage === "pick" && canMake && finalOn && !noPlan);
  const moreQuote = usePressQuote(creativeId, "more", EASY_FEWER, stage === "pick" && canMake && picturesOn && !noPlan);

  const use = () => {
    const shown = finalQuote.quote;
    const preview = landed.find((p) => p.id === selectedId);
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

  // Coming back: what was being worked on is read before anything is offered, so nothing is offered twice.
  if (creativeId && !view) {
    if (!gone) {
      if (q.isError) return <ErrorState what="what you were making" reason="Nothing new was charged." onRetry={() => void q.refetch()} />;
      return <LoadingState shape="split" label={C.loading} />;
    }
  }

  if (view && plan && !back && stage === "making") {
    const progress = makingProgress(view);
    const isMore = view.jobs.some((j) => j.kind === "more");
    const name = plan.products[0]?.title ?? plan.title;
    return (
      <WorkingCard
        title={(isMore ? C.makingMore : C.makingTitle)(progress.total, name)}
        line={C.makingLine(progress.done, progress.total)}
        note={C.makingNote}
        done={progress.done}
        total={progress.total}
        onBack={() => setBack(true)}
      />
    );
  }
  if (view && !back && stage === "finalizing") return <WorkingCard title={C.finalizing} line={C.finalizingNote} note={STUDIO_COPY.quote.chargedOnlyIfItWorks} onBack={() => setBack(true)} />;
  if (view && !back && stage === "pick" && landed.length > 0) {
    const last = view.lastPress;
    const lost = (last?.failed ?? 0) + (last?.dropped ?? 0);
    const use_: ActPrice = !finalOn
      ? { state: "off" }
      : finalQuote.quote
        ? left !== null && finalQuote.quote.peaks > left
          ? { state: "short" }
          : { state: "ready", peaks: finalQuote.quote.peaks, free: finalQuote.quote.free }
        : finalQuote.unavailable
          ? { state: "failed", retry: () => void qc.invalidateQueries({ queryKey: ["peaks-quote"] }) }
          : { state: "loading" };
    const more_: ActPrice = !picturesOn
      ? { state: "off" }
      : moreQuote.quote
        ? { state: "ready", peaks: moreQuote.quote.totalPeaks }
        : moreQuote.unavailable
          ? { state: "failed", retry: () => void moreQuote.refetch() }
          : { state: "loading" };
    return (
      <PickCard
        options={landed}
        selectedId={selectedId}
        onSelect={setChosen}
        pickId={pickId}
        why={pick.data?.why}
        channel={plan?.channel?.label}
        canMake={canMake}
        use={use_}
        more={more_}
        cameThrough={last && lost > 0 && last.delivered !== null ? C.cameThrough(last.delivered, last.delivered + lost, last.charged?.units ?? null) : undefined}
        note={finalsSummary(view.finals) ?? undefined}
        pending={busy}
        refusal={refusal}
        onUse={use}
        onMore={more}
        onRequote={onRequote}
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
        onScheduled={(when, channel) => {
          setSession(null);
          setOutcome({ kind: "done", when, channel, plan });
          void suggestions.refetch();
        }}
        onKeep={() => {
          setSession(null);
          setOutcome({ kind: "saved" });
        }}
      />
    );
  }

  const failedMade = stage === "failed" && !back;
  const price: PlanPrice = draft.failed
    ? { state: "failed", text: C.saveFailed, retry: draft.retry }
    : quote.quote
      ? short && left !== null
        ? { state: "short", need: quote.quote.totalPeaks, have: left, ...(fewer.quote && fewer.quote.totalPeaks <= left ? { fewer: fewer.quote.totalPeaks } : {}) }
        : { state: "ready", peaks: quote.quote.totalPeaks }
      : quote.unavailable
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
          onMake={make}
          onShow={() => setBack(false)}
          onRequote={onRequote}
          onAnother={
            list.some((x) => x.title !== plan.title)
              ? () => {
                  const next = (list.findIndex((x) => x.title === plan.title) + 1) % list.length;
                  setAt(next);
                  showPlan(list[next]!);
                }
              : undefined
          }
          onChange={canPlan ? (text) => planning.start({ text, base: plan }) : undefined}
        />
      ) : null}
      {canMake && canPlan && <SayBox product={plan?.products[0]?.title} onPlan={(text) => planning.start({ text })} />}
      {!plan &&
        (suggestions.isError ? (
          <ErrorState what="your suggestions" onRetry={() => void suggestions.refetch()} />
        ) : suggestions.isPending ? (
          <LoadingState shape="split" label={C.loading} />
        ) : (
          <EmptyState title={C.noSuggestion.title} text={C.noSuggestion.text} />
        ))}
    </div>
  );
}

