"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { useStudioNoPlan, usePeaksLeft } from "@/components/studio/studio-quote";
import { CARD, PlanCard, SayBox, type PlanPrice } from "@/components/studio/easy/easy-start";
import { PlanningCard } from "@/components/studio/easy/easy-planning";
import { useFirstLight } from "@/components/studio/easy/first-light";
import { AsideCard, DriveLink, PickCard, WorkingCard, type ActPrice } from "@/components/studio/easy/easy-options";
import { EasyPost } from "@/components/studio/easy/easy-post";
import { AdsPick } from "@/components/studio/easy/ads-pick";
import { MissedAds, WaitingPosts } from "@/components/studio/easy/ads-missed";
import { AdsSteps } from "@/components/studio/easy/ads-steps";
import { editorFor } from "@/hooks/use-ad-edits";
import { useEasyDraft } from "@/components/studio/easy/use-easy-draft";
import { usePlanning } from "@/components/studio/easy/use-easy-planning";
import {
  FLOW_KEYS,
  useCreative,
  useFinalQuote,
  useHeart,
  useMakeFinals,
  useOpenPart,
  usePatchBrief,
  usePress,
  usePressQuote,
  useStudioAbilities,
} from "@/hooks/use-studio-flow";
import { useStudioAvailability } from "@/hooks/use-studio";
import { useAuth } from "@/providers/auth-provider";
import { isOnItsWay, whenLetGo } from "@/lib/studio-on-the-way";
import { ApiError } from "@/lib/api";
import { easyApi, type EasyPlan } from "@/lib/api/studio-easy";
import { lightBoxes, readyCount, unknownBoxes, type LightBox } from "@/lib/studio-first-light";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { adCaption, adThing, adThingOf, laterDays, SPREAD_DAYS } from "@/lib/studio-ads";
import { wordsStuck } from "@/lib/studio-stuck";
import { alreadyBought, easyNext, isOpening, NO_DRAFTS, planFromCreative, postable, unsentFinals, withDraft, handOff, markDone, workToResume, EASY_COUNT, EASY_FEWER, easyStage, latestByPreview, pickable, readSession, readyFinal, writeSession, type Bought, type EasySession, type PostDrafts, type Round, wasBought } from "@/lib/studio-easy";
import { ADS_COPY as A, EASY_COPY as C } from "@/lib/studio-easy-copy";
import { studioApi, type PreviewView } from "@/lib/api/creative-studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import {
  canMakePictures,
  assertOnline,
  endedIds,
  finalEndedOf,
  finalsSummary,
  gotNoAnswer,
  makingProgress,
  NO_ANSWER,
  receiptsOf,
  runningIn,
  studioRefusal,
  type StudioRefusal,
} from "@/lib/studio-flow";
import { formatInBusinessZone } from "@/lib/zoned-format";

// Loaded when first needed: the Edit screen and several posts.
const AdsEdit = dynamic(() => import("@/components/studio/easy/ads-edit").then((m) => m.AdsEdit), { ssr: false, loading: () => <LoadingState shape="split" label={C.loading} /> });
const AdsPosts = dynamic(() => import("@/components/studio/easy/ads-posts").then((m) => m.AdsPosts), { ssr: false, loading: () => <LoadingState shape="split" label={C.loading} /> });

const subscribeNever = () => () => {};

/** The simple Make page (owner approved 2026-12-29). It is drawn once the person and business are known: what it remembers is theirs. */
export function EasyMake() {
  const { user, business } = useAuth();
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  // A link to one ad's Edit screen (the creative page's). Read once; the address is then cleaned, so a later visit opens Make as usual.
  const params = useSearchParams();
  const [link, setLink] = useState<AdLink | null>(() => {
    const creativeId = params.get("edit");
    const previewId = params.get("ad");
    return creativeId && previewId ? { creativeId, previewId } : null;
  });
  useEffect(() => {
    if (link) window.history.replaceState(null, "", window.location.pathname);
  }, [link]);
  // ★A link belongs to the business it was opened in, and is used once: switching business must not carry it over.
  if (link && !link.businessId && business?._id) setLink({ ...link, businessId: business._id });
  const dropLink = useCallback(() => setLink(null), []);
  if (!mounted || !user?._id || !business?._id) return <LoadingState shape="split" label={C.loading} />;
  return <EasyFlow key={`${user._id}.${business._id}`} userId={user._id} businessId={business._id} link={link && link.businessId === business._id ? link : null} onLinkUsed={dropLink} />;
}

type Outcome =
  | { kind: "done"; when: string; channel: string; plan: EasyPlan; earlier?: string }
  | { kind: "scheduled"; channel: string; whens: string[] }
  | { kind: "posted"; channel: string }
  | { kind: "saved"; ads?: boolean };
type Lift = "words" | "product";
interface AdLink {
  creativeId: string;
  previewId: string;
  businessId?: string;
}

type Press =
  | { kind: "make"; n: number }
  | { kind: "use"; previewId: string }
  | { kind: "useAds"; ids: string[] }
  | { kind: "lift"; previewId: string; part: Lift; receipts: { main?: string } }
  | { kind: "more" }
  | undefined;

function EasyFlow({ userId, businessId, link, onLinkUsed }: { userId: string; businessId: string; link: AdLink | null; onLinkUsed: () => void }) {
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
  const businessZone = useBusinessZoneState().zone;

  const [session, setSessionState] = useState<EasySession | null>(() => {
    const held = readSession(userId, businessId);
    if (!link) return held;
    // ★A link opens the Edit step with that one ad.
    const round: Round = { step: "edit", picked: [link.previewId], ready: [], current: link.previewId };
    if (held?.creativeId === link.creativeId) return { ...held, round };
    return { creativeId: link.creativeId, fromCreative: true, round, plan: { title: C.resumedTitle, why: "", products: [], language: "en", format: "feed", timeZone: "" } };
  });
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
  const plan = session?.fromCreative && view ? planFromCreative(view, C.resumedTitle) : session && (session.asked || started) ? session.plan : (list[at % Math.max(1, list.length)] ?? session?.plan);
  const gone = q.error instanceof ApiError && q.error.status === 404;
  // "Back" shows the plan again while the options stay where they are.
  /** A priced press is on its way: the plan it is for is not saved over meanwhile. */
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [refusal, setRefusal] = useState<StudioRefusal | undefined>();
  // Kept for "Try again": the handlers are made new each draw, so the newest price is the one sent.
  const pressed = useRef<Press>(undefined);
  const [refusedPress, setRefusedPress] = useState<Press>();
  const [chosen, setChosen] = useState<string | null>(null);
  // Designed ads. What is ticked and the round gone on with are kept in the session (`ticks`, `round`).
  const [lifted, setLifted] = useState<Record<string, Lift>>({});
  /** Why the one press for full quality was not taken: which ad, and what is wrong with it. */
  const [blocked, setBlocked] = useState<string | undefined>();
  /** Back was pressed on this visit. */
  const [backed, setBacked] = useState(false);
  /** A step was taken on this visit, so the screen it leads to takes the focus. */
  const [moved, setMoved] = useState(false);
  /** The ads being posted, fixed when the post screen opens: scheduling one does not take its row away. */
  const [posting, setPosting] = useState<string[] | null>(null);
  const [drafts, setDrafts] = useState<PostDrafts>(NO_DRAFTS);
  const keepDraft = useCallback((p: Partial<PostDrafts>) => setDrafts((d) => withDraft(d, p)), []);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!link) return;
    // The link's ad is kept like any other work, so it is still there after a reload.
    writeSession(userId, businessId, sessionRef.current);
    onLinkUsed();
  }, [link, onLinkUsed, userId, businessId]);
  const clearAds = useCallback(() => {
    setBacked(false);
    setLifted({});
    setBlocked(undefined);
    setMoved(false);
    setPosting(null);
    setDrafts(NO_DRAFTS);
  }, []);
  const pressing = useRef(false);
  // ★A PRESS THE MERCHANT LEFT BUYS NOTHING: each has an id, and leaving the page or taking up another plan moves it on. It is compared after every wait.
  const pressId = useRef(0);
  useEffect(() => () => void pressId.current++, []);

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
      pressId.current++;
      clearAds();
      setSession(next ? { plan: next, ...(asked ? { asked } : {}), ...(keep ? { creativeId: s.creativeId } : {}) } : null);
    },
    [qc, setSession, userId, businessId, clearAds],
  );

  const planning = usePlanning(useCallback((p: EasyPlan) => showPlan(p, true), [showPlan]));

  // Not switched on: no box to type into, rather than one that refuses.
  const canPlan = availability.easyPlan && !planning.unavailable;
  const picturesOn = !!plan && canMakePictures(availability.capabilities, plan.products.length === 0);
  const comingSoon = !availability.loading && !picturesOn;
  // ★What is shown, posted, missing and forgotten is decided in one place (`easyNext`).
  const next = easyNext({
    view,
    using: session?.using,
    refused: session?.refused,
    gapSince: session?.gapSince,
    fromCreative: session?.fromCreative,
    gone,
    round: session?.round,
    backed,
    ticks: session?.ticks,
    posting,
    busy,
    adsOn: availability.designedAds,
    now,
  });
  const { stage, isAds, missed } = next;
  if (next.posting !== posting) setPosting(next.posting);
  const making = view && stage === "making" ? lightBoxes(view) : null;
  const makingTotal = view ? makingProgress(view).total : 0;
  const adsPlan = availability.designedAds && plan?.format === "feed";
  const productTitle = plan?.products[0]?.title || "";
  const thing = adThing(productTitle);
  const words = isAds ? A : C;
  const makingTitle = (view?.jobs.some((j) => j.kind === "more") ? words.makingMore : words.makingTitle)(making?.length ?? makingTotal, productTitle);
  const light = useFirstLight(making && view ? { creativeId: view.id, title: makingTitle, boxes: making } : null, stage === "making" || stage === "pick" ? view : undefined, stage === "pick");

  // Posted or scheduled on an earlier visit (or nothing left of it): forgotten, so Make opens on a suggestion.
  useEffect(() => {
    if (!next.clearSession) return;
    if (creativeId) markDone(userId, businessId, creativeId);
    setSession(null);
  }, [next.clearSession, creativeId, userId, businessId, setSession]);
  const stamp = next.stamp.join(",");
  useEffect(() => {
    if (stamp) patchSession({ gapSince: { ...sessionRef.current?.gapSince, ...Object.fromEntries(stamp.split(",").map((id) => [id, Date.now()])) } });
  }, [stamp, patchSession]);
  const { refetch } = q;
  useEffect(() => {
    if (!next.poll) return;
    const t = setInterval(() => {
      setNow(Date.now());
      void refetch();
    }, 2000);
    return () => clearInterval(t);
  }, [next.poll, refetch]);

  const draft = useEasyDraft({
    plan,
    creativeId,
    enabled: canMake && !busy && !!plan && !started && !outcome && !planning.planning && !noPlan && !availability.loading && picturesOn && (!creativeId || !!view || gone),
    ads: availability.designedAds,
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
  const openPart = useOpenPart(creativeId ?? "");

  /** What was bought is there: the round that led to it is over, so the bought ads are not held on the Edit step. */
  const settled = useCallback(
    (b: Bought) => {
      if (b.kind !== "finals") return;
      patchSession({ round: undefined, ticks: undefined });
      setMoved(true);
      setPosting(null);
    },
    [patchSession],
  );

  // ★A lost press that the page now SHOWS was made is settled: its "Try again" goes, and the next press is a new one and is not swallowed.
  const lostPress = session?.lost;
  useEffect(() => {
    if (!view || !lostPress || !wasBought(view, lostPress)) return;
    patchSession({ lost: undefined });
    settled(lostPress);
    setRefusal(undefined);
  }, [view, lostPress, patchSession, settled]);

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
  // ★Never a designed draft: Advanced makes classic pictures.
  const handOver = creativeId && draft.synced && !started && !adsPlan && view?.brief.style !== "ad";
  const handed = plan ? JSON.stringify({ plan, ...(handOver ? { creativeId } : {}) }) : "";
  useEffect(() => {
    handOff(businessId, handed ? (JSON.parse(handed) as { plan: EasyPlan; creativeId?: string }) : null);
  }, [handed, businessId]);

  /**
   * One priced press. ★A lost answer never buys twice: what the press was for is kept, and the next press first reads what is really there; when that can't be read,
   * nothing is pressed.
   */
  const buy = async (bought: Bought, run: (gone: () => boolean) => Promise<void>, what: string) => {
    if (pressing.current || !creativeId) return;
    pressing.current = true;
    const mine = ++pressId.current;
    const gone = () => pressId.current !== mine;
    setBusy(true);
    setRefusal(undefined);
    // ★A refusal belongs to the press it answered: its "Try again" presses that again, never whatever was pressed since.
    setRefusedPress(pressed.current);
    try {
      // ★Offline nothing is pressed: a read or a heart would wait for the line and the press would buy by itself later.
      if (!onlineManager.isOnline()) return void setRefusal(sessionRef.current?.lost ? NO_ANSWER : studioRefusal(new Error("offline"), what));
      const lost = sessionRef.current?.lost;
      if (lost) {
        let there: boolean;
        try {
          there = await alreadyBought(creativeId, lost);
        } catch {
          setRefusal(NO_ANSWER);
          return;
        }
        if (gone()) return;
        patchSession({ lost: undefined });
        if (there) {
          settled(lost);
          setBack(false);
          await q.refetch();
          return;
        }
      }
      await run(gone);
      if (gone()) return;
      setBack(false);
      await q.refetch();
    } catch (e) {
      if (gotNoAnswer(e)) {
        patchSession({ lost: bought });
        setRefusal(NO_ANSWER);
        // ★Busy until what is there has been read: a press before that would be told it is being made.
        await whenLetGo(qc, businessId, bought.kind === "finals" ? bought.previewIds : bought.kind === "final" ? [bought.previewId] : []);
      } else {
        const r = studioRefusal(e, what);
        const running = bought.kind === "finals" && bought.previewIds.length > 1 ? runningIn(e, bought.previewIds) : undefined;
        const stop = endedIds(e, bought.kind === "finals" ? bought.previewIds : bought.kind === "final" ? [bought.previewId] : []);
        if (r.code === "FINAL_EXISTS" && stop.length > 0) setNamed((n) => new Set([...n, ...landed.filter((p) => stop.includes(p.id)).map((p) => `${p.id}:${p.layoutVersion}`)]));
        const ended = bought.kind === "finals" && bought.previewIds.length > 1 ? stop[0] : undefined;
        const text = running ? STUDIO_COPY.shortlist.alreadyOne(label(running)) : ended ? `${label(ended)}: ${r.text} ${STUDIO_COPY.shortlist.restNotStarted}` : r.text;
        if (bought.kind === "finals" && stop.length > 0) untick(bought.previewIds, stop);
        setRefusal({ ...r, text });
      }
    } finally {
      pressing.current = false;
      setBusy(false);
    }
  };

  /** The ads the api will not make are taken out of what was chosen, so the next press is for the rest. */
  const untick = (pressedIds: string[], stop: string[]) => {
    const keep = (ids: string[]) => ids.filter((id) => !stop.includes(id));
    const round = sessionRef.current?.round;
    if (round?.step !== "edit") return patchSession({ ticks: keep(pressedIds) });
    const picked = keep(round.picked);
    const ready = keep(round.ready);
    const current = picked.find((id) => id === round.current) ?? picked.find((id) => !ready.includes(id)) ?? picked[0] ?? null;
    patchSession({ round: picked.length > 0 ? { step: "edit", picked, ready, current } : { ...round, step: "pick" }, ticks: picked });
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

  const landed = useMemo(() => (view ? pickable(view) : []), [view]);
  const pick = useQuery({
    queryKey: ["studio-easy-pick", creativeId ?? null, landed.map((p) => p.id).join(",")],
    queryFn: () => easyApi.pick(creativeId!),
    enabled: (stage === "pick" || stage === "edit") && !!creativeId && landed.length > 0,
    retry: false,
    staleTime: Infinity,
  });
  const pickId = pick.data?.previewId && landed.some((p) => p.id === pick.data.previewId) ? pick.data.previewId : null;
  /** The looks a refusal said have their final, by id and version: a changed look is a new one. */
  const [named, setNamed] = useState<ReadonlySet<string>>(() => new Set());
  const made = new Set(landed.filter((p) => named.has(`${p.id}:${p.layoutVersion}`) || finalEndedOf(p, view?.finals) === "exists").map((p) => p.id));
  const open = landed.filter((p) => !made.has(p.id));
  const selectedId = (chosen && landed.some((p) => p.id === chosen) ? chosen : null) ?? open.find((p) => p.id === pickId)?.id ?? open[0]?.id ?? landed[0]?.id ?? "";

  // A plan read back from a saved creative has no photo address: it is looked up for "Compare with your photo".
  const productId = plan?.products[0]?.id;
  const photo = useQuery({
    queryKey: ["studio-easy-photo", org?._id ?? null, business?._id ?? null, productId ?? null],
    queryFn: () => studioApi.productImages({ productId: productId!, limit: 1 }).then((r) => r.items?.[0]?.media.publicUrl ?? null),
    enabled: isAds && stage === "pick" && !!productId && !plan?.products[0]?.photoUrl,
    retry: false,
    staleTime: 60_000,
  });

  const finalOn = availability.capabilities.final === "on";
  // What a press for full quality is for: the round on the Edit step; on Pick the ticked ones in the order shown, else the one shown large.
  const ticks = landed.filter((p) => next.ticks.includes(p.id)).map((p) => p.id);
  const editPreview = stage === "edit" ? view?.previews.find((p) => p.id === next.current && p.ad) : undefined;
  // On the way to posting, what can be pressed for is the used ads that have no picture.
  const again = stage === "post" ? missed.map((m) => m.id) : [];
  const useIds = (stage === "edit" ? next.picked : stage === "post" ? again : ticks.length > 0 ? ticks : selectedId ? [selectedId] : []).filter((id) => !made.has(id));
  const pricing = stage === "pick" || stage === "edit" || again.length > 0;
  const units = isAds ? Math.max(1, useIds.length) : 1;
  // A free final needs no plan, so its price is read either way.
  const finalQuote = useFinalQuote(units, pricing && canMake && finalOn);
  const oneQuote = useFinalQuote(1, pricing && canMake && finalOn && units > 1);
  // Ads whose words are set again in a real font first: that price is added, once each, and its receipt goes with the press.
  // ★Not the ones whose words did not fit: those are open already, and are shortened free before anything is made.
  const resetIds = isAds ? useIds.filter((id) => ((ad) => ad?.needsReset && !wordsStuck(ad))(landed.find((p) => p.id === id)?.ad)) : [];
  const resetQuote = usePressQuote(creativeId, "open_words", undefined, pricing && canMake && !noPlan && resetIds.length > 0, undefined, resetIds[0]);
  const moreQuote = usePressQuote(creativeId, "more", EASY_FEWER, (stage === "pick" || stage === "aside") && canMake && picturesOn && !noPlan);

  /** ★Another screen of Studio has one of these on its way: said so, and nothing is hearted or bought. */
  const notAlready = (ids: string[]) => {
    const running = ids.find((id) => isOnItsWay(qc, businessId, id));
    if (running) throw new ApiError("ACT_ALREADY_RUNNING", STUDIO_COPY.refusal.alreadyRunning, 409, undefined, { previewId: running });
  };

  const takeOne = (previewId: string) => {
    const shown = finalQuote.quote;
    const preview = landed.find((p) => p.id === previewId);
    if (!preview || !creativeId || made.has(previewId)) return;
    if (!shown) return;
    void buy(
      { kind: "final", previewId: preview.id },
      async (gone) => {
        notAlready([preview.id]);
        // The heart is the merchant's yes to this picture; the final is made from it.
        if (preview.state !== "shortlisted") await (assertOnline(), heart.mutateAsync({ previewId: preview.id, on: true }));
        if (gone()) return;
        const r = await finals.mutateAsync({ items: [{ creativeId, previewId: preview.id }], quoteToken: shown.token });
        if (r.refused) throw new ApiError(r.refused.code, r.refused.message, 402);
      },
      "Making a final",
    );
  };

  /** What is wrong with an ad's unsaved change, as the line that stops a paid press. */
  const unsavedOf = (id: string) => {
    const why = editorFor(qc, creativeId!, id).snapshot().notice?.kind;
    return (why === "offer" ? A.blockedOffer : why === "tooLong" ? A.blockedTooLong : A.blockedUnsaved)(label(id));
  };
  /** The merchant is taken to the ad that stopped a press, with why. */
  const openAt = (id: string, ids: string[], why: string) => {
    if (stage === "edit") goTo(id);
    else goRound({ step: "edit", picked: ids, ready: ids.filter((x) => x !== id), current: id }, { ticks: ids });
    setBlocked(why);
  };

  /** Use these ads: each is hearted and made in full quality, in one press. */
  const takeAds = (ids: string[]) => {
    const shown = finalQuote.quote;
    const reset = resetIds.length > 0 ? resetQuote.quote : undefined;
    if (!shown || !creativeId || ids.length === 0 || (resetIds.length > 0 && !reset)) return;
    void buy(
      { kind: "finals", previewIds: ids },
      async (gone) => {
        setBlocked(undefined);
        // ★Every ad's unsaved edits are saved first, not only the one on show: what is bought is what was last done to it.
        const saved = await Promise.all(ids.map((id) => editorFor(qc, creativeId, id).flush()));
        if (gone()) return;
        // The round is read again: an ad taken out of it meanwhile is not bought.
        const round = sessionRef.current?.round;
        if (stage === "edit" && (round?.step !== "edit" || ids.some((id) => !round.picked.includes(id)))) return;
        // Read fresh: an edit just saved moves the look on.
        // ★Outright, not through the query: a parked read would carry this press on, and buy, when the line came back.
        const now = (await studioApi.creative(creativeId).catch(() => undefined)) ?? view;
        if (now) qc.setQueriesData<typeof now>({ queryKey: [FLOW_KEYS.creative] }, (old) => (old?.id === now.id ? now : old));
        if (gone()) return;
        // ★NOTHING IS BOUGHT PAST A CHANGE THAT IS NOT SAVED: a failed save, a question not answered, words too long. (One with a picture already cannot be opened.)
        const unsaved = ids.find((id, k) => !saved[k] && (now ? pickable(now) : landed).some((p) => p.id === id));
        if (unsaved) return openAt(unsaved, ids, unsavedOf(unsaved));
        // ★An ad whose words did not fit cannot be made: it is opened at the words to shorten (which is free).
        const stuck = ids.find((id) => wordsStuck(now?.previews.find((p) => p.id === id)?.ad));
        if (stuck) return openAt(stuck, ids, A.blockedTooLong(label(stuck)));
        notAlready(ids);
        // ★THE ONE PLACE THIS FLOW GIVES A HEART: inside the paid press, for just the ads being bought that lack one. It never takes one off, so a refused press leaves it:
        // the merchant did choose to buy that ad.
        for (const id of ids) {
          const look = now?.previews.find((p) => p.id === id);
          if (look?.state !== "shortlisted" || !look.liked) await (assertOnline(), heart.mutateAsync({ previewId: id, on: true }));
          if (gone()) return;
        }
        const before = sessionRef.current?.using;
        const left = sessionRef.current?.refused;
        const notAsked = left?.ids.filter((id) => !ids.includes(id)) ?? [];
        // ★The ready ads already waiting to be posted stay with the ones pressed for now.
        const waiting = now ? postable(now, before).map((f) => f.previewId) : [];
        const gapSince = Object.fromEntries(Object.entries(sessionRef.current?.gapSince ?? {}).filter(([id]) => !ids.includes(id)));
        patchSession({ using: [...new Set([...(before ?? []), ...waiting, ...ids])], refused: left && notAsked.length > 0 ? { ...left, ids: notAsked } : undefined, gapSince });
        let r: Awaited<ReturnType<typeof finals.mutateAsync>>;
        try {
          r = await finals.mutateAsync({ items: ids.map((previewId) => ({ creativeId, previewId })), quoteToken: shown.token, ...(reset ? { wordsToken: reset.main.token } : {}) });
          const started = new Set([...r.finals, ...(r.opening ?? [])].map((x) => x.previewId));
          if (r.refused && started.size === 0) throw new ApiError(r.refused.code, r.refused.message, 402);
          // Only some started: the rest are named, with why, on the screens that follow.
          if (r.refused) patchSession({ refused: { ids: [...notAsked, ...ids.filter((id) => !started.has(id))], message: r.refused.message } });
        } catch (e) {
          // Already being made is not a failure: that one stays waited for. The api started none of the others.
          const running = runningIn(e, ids);
          if (!gotNoAnswer(e)) patchSession({ using: running ? [...new Set([...(before ?? []), ...waiting, running])] : before, refused: left });
          throw e;
        }
        // ★Read before anything is let go: what is open is closed only once what was bought can be seen (else once a later read shows it).
        if ((await q.refetch()).isError) patchSession({ lost: { kind: "finals", previewIds: ids } });
        else settled({ kind: "finals", previewIds: ids });
        setPosting(null);
      },
      "Making a final",
    );
  };

  const lift = (previewId: string, part: Lift, receipts: { main?: string }) => {
    if (!creativeId) return;
    void buy(
      { kind: "open", previewId, part },
      async (gone) => {
        setBlocked(undefined);
        // What was typed is saved first: the lift works on the look as it is. ★Never a paid press past a change that did not save.
        const saved = await editorFor(qc, creativeId, previewId).flush();
        if (gone()) return;
        if (!saved) return openAt(previewId, next.picked, unsavedOf(previewId));
        patchSession({ using: sessionRef.current?.using?.filter((id) => id !== previewId) });
        setLifted((l) => ({ ...l, [previewId]: part }));
        try {
          await openPart.mutateAsync({ previewId, part, receipts });
        } catch (e) {
          // Refused: nothing was lifted, so nothing failed. With no answer it may well have started.
          if (!gotNoAnswer(e)) setLifted(({ [previewId]: _, ...rest }) => (void _, rest));
          throw e;
        }
      },
      part === "words" ? "Changing the words" : "Moving the product",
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
  const press_ = (what: NonNullable<Press>) => {
    // (a press made while another is on its way is not taken, so it is not the one to try again)
    if (!pressing.current) pressed.current = what;
    if (what.kind === "make") make(what.n);
    else if (what.kind === "use") takeOne(what.previewId);
    else if (what.kind === "useAds") takeAds(what.ids);
    else if (what.kind === "lift") lift(what.previewId, what.part, what.receipts);
    else more();
  };

  /** "Our pick", or "Ad N" by its place among the ads. */
  const label = (id: string) => (id === pickId ? A.ourPick : A.ad(landed.findIndex((p) => p.id === id) + 1));
  /** The ad whose lift was refused: its refusal is said on that ad alone. */
  const liftFor = refusal && refusedPress?.kind === "lift" ? refusedPress.previewId : undefined;
  const elsewhere = liftFor ? undefined : refusal;
  const retry = () => refusedPress && press_(refusedPress);
  const goRound = (round: Round, more: Partial<EasySession> = {}) => {
    if (!liftFor) setRefusal(undefined);
    setBlocked(undefined);
    setMoved(true);
    patchSession({ round, ...more });
  };
  const roundNow = (): Round => ({ step: "edit", picked: next.picked, ready: next.ready, current: next.current });
  const firstLeft = (picked: string[], ready: string[]) => picked.find((id) => !ready.includes(id)) ?? picked[0] ?? null;
  /** Free, and no heart is touched: the round is the only record of what was chosen. */
  const goOn = () => {
    const ids = ticks.length > 0 ? ticks : [selectedId];
    const ready = (session?.round?.ready ?? []).filter((id) => ids.includes(id));
    goRound({ step: "edit", picked: ids, ready, current: firstLeft(ids, ready) }, { ticks: ids });
  };
  const goTo = (id: string) => goRound({ ...roundNow(), current: id });
  const readyNext = () => {
    const id = next.current!;
    const ready = [...new Set([...next.ready, id])];
    goRound({ ...roundNow(), ready, current: firstLeft(next.picked, ready) });
  };
  const leaveOut = () => {
    const id = next.current!;
    const picked = next.picked.filter((x) => x !== id);
    const ready = next.ready.filter((x) => x !== id);
    goRound({ step: "edit", picked, ready, current: firstLeft(picked, ready) }, { ticks: next.ticks.filter((x) => x !== id) });
  };
  const liftingOf = (p: PreviewView): Lift | null => {
    const pressedNow = busy && pressed.current?.kind === "lift" && pressed.current.previewId === p.id;
    if (!isOpening(p) && !pressedNow) return null;
    const job = view?.jobs.find((j) => j.kind === "open_words" || j.kind === "open_product")?.kind;
    return lifted[p.id] ?? (job === "open_product" ? "product" : "words");
  };

  // Designed ads: each box says what the api says of that ad, in the shape of a feed post.
  const adLight = isAds
    ? { portrait: true, label: A.group, caption: (b: LightBox) => adCaption(b, view?.previews.find((p) => p.id === b.id), thing) }
    : undefined;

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
  if (outcome?.kind === "scheduled") {
    return (
      <section className={CARD} aria-labelledby="studio-easy-done">
        <h2 id="studio-easy-done" className="font-display text-xl font-semibold">
          {A.doneTitle(outcome.whens.length, outcome.whens[0] ?? "")}
        </h2>
        <p className="text-sm">
          {A.doneText(
            outcome.channel,
            outcome.whens.map((w) => w.slice(0, w.lastIndexOf(","))),
          )}
          <Link href="/dashboard/content/plan" className="underline underline-offset-2">
            {C.contentPlan}
          </Link>
          {C.doneUntil}
        </p>
        <Button type="button" className="h-11" onClick={() => showPlan(null)}>
          {C.doneForNow}
        </Button>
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
          {outcome.ads ? A.savedText : C.savedText}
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

  // The price is final (and words, for an ad that needs them). Shown from the price of one until the receipt for this many has arrived; nothing is pressed without it.
  const unit = units > 1 ? oneQuote.quote : finalQuote.quote;
  const finalPeaks = finalQuote.quote?.peaks ?? (unit ? unit.peaks * units : undefined);
  const resetPeaks = resetIds.length === 0 ? 0 : resetQuote.quote ? resetQuote.quote.totalPeaks * resetIds.length : undefined;
  const free = !!(finalQuote.quote ?? unit)?.free && resetIds.length === 0;
  const peaks = finalPeaks !== undefined && resetPeaks !== undefined ? ((finalQuote.quote ?? unit)?.free ? 0 : finalPeaks) + resetPeaks : undefined;
  const adUse: ActPrice = !finalOn || useIds.length === 0
    ? { state: "off" }
    : noPlan && !free
      ? { state: "noplan" }
      : peaks !== undefined
        ? left !== null && peaks > left
          ? { state: "short" }
          : { state: "ready", peaks, free }
        : finalQuote.unavailable || (resetIds.length > 0 && resetQuote.unavailable)
          ? { state: "failed", retry: () => void Promise.all([qc.invalidateQueries({ queryKey: ["peaks-quote"] }), resetQuote.refetch()]) }
          : { state: "loading" };
  const waitingForReceipt = !finalQuote.quote || (resetIds.length > 0 && !resetQuote.quote);
  const adName = (id: string) => view?.previews.find((p) => p.id === id)?.ad?.headline || view?.previews.find((p) => p.id === id)?.ad?.name || thing || "Your ad";
  const missedLines = missed.map((m) => ({
    id: m.id,
    text:
      m.why === "refused"
        ? A.missedRefused(adName(m.id), m.message ?? "")
        : m.why === "finalRefused"
          ? A.missedFinalRefused(adName(m.id), m.message ?? "")
          : m.why === "lift"
          ? A.missedLift(adName(m.id))
          : m.wordsSet
            ? A.missedWordsSet(adName(m.id))
            : (m.why === "final" ? A.missedFinal : A.missedNever)(adName(m.id)),
  }));

  if (view && !back && editPreview?.ad) {
    const lifting = liftingOf(editPreview);
    const pressedHere = lifted[editPreview.id] ?? null;
    const others = next.picked.filter((id) => id !== editPreview.id);
    const busyElsewhere = others.find((id) => {
      const p = view.previews.find((x) => x.id === id);
      return !!p && !!liftingOf(p);
    });
    const several = next.picked.length > 1;
    const said = !liftFor || liftFor === editPreview.id ? refusal : undefined;
    const unit1 = units > 1 ? oneQuote.quote : finalQuote.quote;
    const thisReset = editPreview.ad.needsReset && !wordsStuck(editPreview.ad) ? resetQuote.quote?.totalPeaks : 0;
    return (
      <div className="space-y-4">
        <AdsSteps at="edit" />
        <AdsEdit
          key={editPreview.id}
          creativeId={view.id}
          preview={editPreview}
          palette={view.palette ?? []}
          thing={thing}
          ads={landed.length}
          canMake={canMake}
          noPlan={noPlan}
          left={left}
          use={adUse}
          usePeaks={unit1 && thisReset !== undefined ? (unit1.free ? 0 : unit1.peaks) + thisReset : undefined}
          title={several ? A.editTitleOf(next.picked.indexOf(editPreview.id) + 1, next.picked.length) : A.editTitle}
          strip={
            several
              ? next.picked.flatMap((id) => {
                  const p = view.previews.find((x) => x.id === id);
                  if (!p) return [];
                  const part = liftingOf(p);
                  const status = part ? A.statusLifting(part === "words" ? null : adThingOf(p.ad, thing)) : next.ready.includes(id) ? A.statusReady : id === editPreview.id ? A.statusNow : A.statusLater;
                  return [{ id, name: label(id), thumb: p.thumbUrl ?? p.imageUrl, status, current: id === editPreview.id }];
                })
              : []
          }
          onGo={goTo}
          nextAd={others.some((id) => !next.ready.includes(id))}
          onNext={readyNext}
          onLeave={several ? leaveOut : undefined}
          count={next.picked.length}
          anyReset={resetIds.length > 0}
          waiting={busyElsewhere ? A.stillLifting(label(busyElsewhere)) : undefined}
          blocked={blocked}
          focus={moved}
          lifting={lifting}
          liftFailed={!lifting && !busy && !said && pressedHere && !editPreview.ad.opened[pressedHere] ? pressedHere : null}
          pending={busy}
          useWaiting={waitingForReceipt}
          buying={busy && pressed.current?.kind === "useAds"}
          refusal={said}
          onLift={(part, receipts) => press_({ kind: "lift", previewId: editPreview.id, part, receipts })}
          onUse={() => press_({ kind: "useAds", ids: next.picked })}
          onBack={() => {
            setBacked(true);
            // What was being posted is read again on the next Post screen.
            setPosting(null);
            goRound({ ...roundNow(), step: "pick" }, { ticks: next.picked });
          }}
          onRetry={retry}
          onRequote={onRequote}
        />
      </div>
    );
  }
  if (light.waiting && !back) {
    const { boxes, title } = light.waiting;
    const line = stage === "making" ? words.makingLine(readyCount(boxes), boxes.length) : words.madeLine(readyCount(boxes), boxes.length);
    return <WorkingCard title={title} line={line} note={words.makingNote} boxes={boxes} onShown={light.onShown} onBack={() => setBack(true)} light={adLight} />;
  }
  // Making, and nothing known of the pictures yet.
  if (view && !back && stage === "making") return <WorkingCard title={makingTitle} line={words.makingLine(0, makingTotal)} note={words.makingNote} boxes={unknownBoxes(makingTotal)} onBack={() => setBack(true)} light={adLight} />;
  // Words being set in a real font on the way to full quality: there is no final yet, and it is still being made.
  const beingMade = isAds && (session?.using?.length ?? 0) > 1;
  if (view && !back && stage === "finalizing")
    return (
      <div className="space-y-4">
        <MissedAds lines={missedLines.filter((l) => session?.refused?.ids.includes(l.id))} />
        <WorkingCard title={beingMade ? A.finalizingMany : C.finalizing} line={C.finalizingNote} note={STUDIO_COPY.quote.chargedOnlyIfItWorks} onBack={() => setBack(true)} />
      </div>
    );
  if (view && !back && stage === "pick" && landed.length > 0) {
    const last = view.lastPress;
    const lost = (last?.failed ?? 0) + (last?.dropped ?? 0);
    const use_: ActPrice = !finalOn || made.has(selectedId)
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
    // Only of a press that makes pictures: an open or a final that failed is not "0 of 1 came through".
    const cameThrough = last && (last.kind === "previews" || last.kind === "more") && lost > 0 && last.delivered !== null ? C.cameThrough(last.delivered, last.delivered + lost, last.charged?.units ?? null) : undefined;
    const note = finalsSummary([...latestByPreview(view.finals).values()]) ?? undefined;
    if (isAds) {
      return (
        <div className="space-y-4">
        <AdsSteps at="pick" />
        <WaitingPosts
          count={next.toPost}
          onGo={() => {
            setBacked(false);
            setMoved(true);
          }}
        />
        <MissedAds lines={missedLines} />
        <AdsPick
          focus={moved}
          options={landed}
          currentId={selectedId}
          ticked={new Set(ticks)}
          made={made}
          onShow={setChosen}
          onTick={(id, on) => {
            setChosen(id);
            // A refusal and its "Try again" were for the ticks as they were.
            setRefusal(undefined);
            setRefusedPress(undefined);
            patchSession({ ticks: on ? [...next.ticks.filter((x) => x !== id), id] : next.ticks.filter((x) => x !== id) });
          }}
          pickId={pickId}
          why={pick.data?.why}
          thing={thing}
          productPhoto={plan?.products[0]?.photoUrl ?? photo.data ?? undefined}
          photoByProduct={Object.fromEntries((plan?.products ?? []).flatMap((x) => (x.title && x.photoUrl ? [[x.title, x.photoUrl]] : [])))}
          canMake={canMake}
          use={adUse}
          reset={resetIds.length > 0}
          more={more_}
          cameThrough={cameThrough}
          note={missed.length > 0 ? undefined : note}
          pending={busy}
          useWaiting={waitingForReceipt}
          refusal={elsewhere}
          onContinue={goOn}
          onSkip={() => press_({ kind: "useAds", ids: useIds })}
          onMore={() => press_({ kind: "more" })}
          onRetry={retry}
          onRequote={onRequote}
          onBack={() => setBack(true)}
          onAnother={another}
        />
        </div>
      );
    }
    return (
      <PickCard
        options={landed}
        story={view.brief.format !== "feed"}
        selectedId={selectedId}
        made={made.has(selectedId)}
        onSelect={setChosen}
        pickId={pickId}
        why={pick.data?.why}
        channel={plan?.channel?.label}
        canMake={canMake}
        use={use_}
        more={more_}
        cameThrough={cameThrough}
        note={note}
        pending={busy}
        refusal={elsewhere}
        onUse={() => press_({ kind: "use", previewId: selectedId })}
        onMore={() => press_({ kind: "more" })}
        onRetry={retry}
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
        refusal={elsewhere}
        onMore={() => press_({ kind: "more" })}
        onRetry={retry}
        onRequote={onRequote}
        onNewPlan={another ?? (() => showPlan(null))}
      />
    );
  }
  const several = isAds && next.posting && view ? next.posting.flatMap((id) => view.finals.filter((f) => f.id === id)) : [];
  // Ads already scheduled keep their days: the ones still to post start after them, on this visit and on a later one.
  const sentBefore = view && isAds && stage === "post" ? [...latestByPreview(view.finals).values()].filter((f) => f.state === "ready" && !unsentFinals(view).includes(f) && !posting?.includes(f.id)).length : 0;
  const zone = plan?.timeZone || businessZone;
  const postPlan = plan && sentBefore > 0 && plan.suggestedAt && zone ? { ...plan, suggestedAt: laterDays(new Date(plan.suggestedAt), sentBefore * SPREAD_DAYS, zone).toISOString() } : plan;
  const missedNote = (
    <MissedAds
      lines={missedLines}
      use={adUse}
      canMake={canMake}
      pending={busy || waitingForReceipt}
      refusal={elsewhere}
      onMake={() => press_({ kind: "useAds", ids: again })}
      onRetry={retry}
      onRequote={onRequote}
    />
  );
  if (view && plan && !back && stage === "post" && several.length > 1) {
    return (
      <div className="space-y-4">
        <AdsSteps at="post" />
        {missedNote}
        <AdsPosts
        focus={moved}
        view={view}
        finals={several}
        plan={postPlan!}
        thing={thing}
        canMake={canMake}
        saved={session?.posts ?? {}}
        draft={drafts}
        onDraft={keepDraft}
        onSaved={(finalId, post) => patchSession({ posts: { ...sessionRef.current?.posts, [finalId]: post } })}
        onScheduled={({ channel, whens }) => {
          markDone(userId, businessId, view.id);
          clearAds();
          setSession(null);
          setOutcome({ kind: "scheduled", channel, whens });
          void suggestions.refetch();
        }}
        onKeep={() => {
          markDone(userId, businessId, view.id);
          clearAds();
          setSession(null);
          setOutcome({ kind: "saved", ads: true });
        }}
      />
      </div>
    );
  }
  // (an ad is posted from the fixed list only: any other ready final may be out already)
  const done = isAds ? several[0] : view ? readyFinal(view) : undefined;
  if (view && plan && !back && stage === "post" && done) {
    return (
      <div className="space-y-4">
        {isAds && <AdsSteps at="post" />}
        {missedNote}
        <EasyPost
        focus={isAds && moved}
        view={view}
        final={done}
        plan={postPlan!}
        canMake={canMake}
        saved={session?.post ?? session?.posts?.[done.id]}
        draft={drafts}
        onDraft={keepDraft}
        onSaved={(post) => patchSession({ post })}
        onScheduled={(when, channel, how) => {
          markDone(userId, businessId, view.id);
          clearAds();
          setSession(null);
          setOutcome(how?.posted ? { kind: "posted", channel } : { kind: "done", when, channel, plan, earlier: how?.earlier });
          void suggestions.refetch();
        }}
        onKeep={() => {
          markDone(userId, businessId, view.id);
          clearAds();
          setSession(null);
          setOutcome({ kind: "saved", ...(isAds ? { ads: true } : {}) });
        }}
      />
      </div>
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

  const made_ = back && started;
  return (
    <div className="space-y-4">
      {failedMade && view && (
        <div role="alert" className="rounded-lg border p-3 text-sm">
          <p className="font-semibold">{isAds ? A.noneTitle : C.noneTitle}</p>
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
            clearAds();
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
          refusal={elsewhere}
          count={count}
          ads={adsPlan || (made_ && isAds)}
          onMake={(n) => press_({ kind: "make", n })}
          onRetry={retry}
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

