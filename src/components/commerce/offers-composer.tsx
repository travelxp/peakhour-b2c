"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmAction } from "@/components/console/confirm-action";
import { PriceButton } from "@/components/console/price-button";
import { priceLabel } from "@/components/console/price";
import { LoadingState } from "@/components/console/page-states";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useComposeAbandon, useComposeApprove, useComposeBlockers, useComposeGroups, useComposeRefine, useComposeRequote, useComposeTurn, useCurrentBusinessId, useDismissOfferIdea, useOffers, useOffersWhileSettingUp } from "@/hooks/use-commerce-offers";
import { useOfferDate } from "@/components/commerce/offers-running";
import { ASK_OWNER_APPROVE, BUDGET_PAGE_HREF, GroupChips, KeyFigures, LimitRows, MarginWarnings, OfferPicks, OverBudgetPanel, StartedCard, previewCurrency, type StartedOffer, unbroken } from "@/components/commerce/offer-preview-parts";
import { ApiError, api, newActionKey, whileKeepalive } from "@/lib/api";
import { offerPaths } from "@/lib/api/commerce-offers";
import { useActiveStore } from "@/providers/active-store-provider";
import { useAuth } from "@/providers/auth-provider";
import { cleanSay } from "@/lib/offer-say";
import { DECIDER_REASON } from "@/lib/commerce-decide";
import { scopeEpoch } from "@/lib/plan-stash";
import { NOT_SET_UP_HEAD, alreadyPaid, blockersFailure, overBudgetFromError, consoleSentence, lostReply, possiblySaved, savedRow, composeFailure, conflictLine, offerSentences, previewFromError, quoteLapsed, startedPending, termsRows, quoteNotHonoured, quoteNotHonouredSentence, seenConflictIds, type ComposeAnswer, type ComposeApproved, type ComposePreview, type ComposeRefine, type ComposeRefineInput, type OverBudget } from "@/lib/api/commerce-offers-compose";

export const COMPOSER_INTRO = "Say what to discount, by how much and for how long. For example: 20% off winter coats this weekend, keep a 25% margin.";
export const COMPOSER_FREE_LINE = "Showing you the offer is free. You pay only when you approve it, and the price is shown first.";

/** Commerce › Offers › Create an offer: type an offer, see it checked against your margin and your store's other discounts, then approve it. */
/**
 * SO1: what the toast says after the one press. ★"Offer approved" ONLY WHEN THE API SAYS THE OFFER STARTED (`start.approved === true`; an older api with no `start` reads top-level `approved`).
 * Otherwise the words follow where the offer stands, and the charge is said once: what was paid is not asked again.
 */
function announceApproval(r: ComposeApproved, quotedPeaks: number | null, retrying = false, withMessage = true): void {
  const peaks = r.peaks ?? quotedPeaks;
  // top-level `charged` with Peaks above 0 means THIS press charged, whatever `alreadySaved` says; a resume otherwise never says "N Peaks"
  // one rule with the gone-card toast: a charge with a figure names it, a charge with none says "Peaks were used."
  const thisPress = r.charged === true && (typeof peaks !== "number" || peaks > 0);
  const usedWords = typeof peaks === "number" ? `${peaks} Peaks used.` : "Peaks were used.";
  const writingWords = typeof peaks === "number" ? `${peaks} Peaks for writing it.` : "Peaks were used for writing it.";
  // a resume is a saved row answered again: the api says so (alreadySaved), or a Try again on a row that is already paid; an answer that says THIS press charged is never a resume, even with no Peaks figure
  const resumed = r.charged !== true && (r.alreadySaved === true || (retrying && alreadyPaid(r)));
  const paid = resumed ? "This offer was saved earlier; nothing more was charged." : thisPress ? writingWords : "";
  const ls = r.start?.liveState;
  if (ls === "completed") {
    toast.success(["This offer has already finished.", thisPress ? writingWords : ""].filter(Boolean).join(" "));
    return;
  }
  const started = ls ? ls === "live" || ls === "scheduled" || ls === "setting_up" : r.start ? r.start.approved === true : r.approved !== false;
  if (started) {
    // SO6: never "live" until the offer state says so: a discount still being created is "setting up"
    // setting up says it once: the api's words are left out while the offer is still being created
    const note = startedPending(r) ? "Setting up in Shopify…" : (consoleSentence(r.start?.message) ?? "");
    const used = resumed ? paid : thisPress ? usedWords : "";
    toast.success(["Offer approved.", used, note].filter(Boolean).join(" "));
    return;
  }
  const status = r.start?.status ?? "pending";
  // the default reason agrees with the card: pending rows finish in Ideas waiting, approved rows are looked up in Offers › Running, rejected and expired rows have nothing to finish
  const defaultWhy = r.start?.approved === true && r.start?.retrying !== true && ls === "not_live" ? (r.start?.campaignId ? "Check Offers › Ended to see it." : thisPress || resumed ? "" : "Nothing more is charged.") : status === "approved" || r.start?.approved === true ? "Check Offers › Running to see where this offer stands." : status === "rejected" || status === "expired" ? "" : "Open Ideas waiting to finish it.";
  // the api's sentence only when it names no Shopify-only place; the Console's own pointer is always there
  const why = [withMessage ? consoleSentence(r.start?.message) : null, defaultWhy].filter(Boolean).join(" ");
  const notSetUp = r.start?.approved === true && r.start?.retrying !== true && ls === "not_live" && status !== "rejected" && status !== "expired";
  const head = notSetUp ? NOT_SET_UP_HEAD : status === "approved" || r.start?.approved === true ? "Approved, but not set up." : status === "rejected" || status === "expired" ? "Not started." : "Saved, but not started.";
  const later = thisPress && status === "pending" && r.start?.approved !== true ? " Finishing it later costs nothing more." : "";
  toast.warning([head, why, paid ? `${paid}${later}` : ""].filter(Boolean).join(" "));
}

/** The price-label suffix shown when an earlier press may have saved the offer: pressing again is free if it did. */
const EARLIER_PRESS = "(free if your earlier press went through)";
const PRICE_DOWN = "We can't price this offer right now. Nothing was charged. Try again in a few minutes.";

/** Did a failed change perhaps reach the session? A lost reply or a server error may have; the copy check fails after the save. A plain 4xx refusal saved nothing. */
function mayHaveSaved(e: unknown): boolean {
  return !(e instanceof ApiError) || lostReply(e) || e.status >= 500 || e.code === "COPY_FAILED_CHECK";
}

/** A change made while an earlier one stands refused carries that one with it; a later choice of the same thing wins. */
function withRefused(refused: Omit<ComposeRefineInput, "sessionId">, next: Omit<ComposeRefineInput, "sessionId">): Omit<ComposeRefineInput, "sessionId"> {
  const out = { ...refused, ...next };
  if (next.durationHours !== undefined) delete out.windowWords;
  if (next.windowWords !== undefined) delete out.durationHours;
  const excluded = [...(refused.excludeProductIds ?? []), ...(next.excludeProductIds ?? [])].filter((id) => !next.restoreProductIds?.includes(id));
  const restored = [...(refused.restoreProductIds ?? []), ...(next.restoreProductIds ?? [])].filter((id) => !next.excludeProductIds?.includes(id));
  delete out.excludeProductIds;
  delete out.restoreProductIds;
  return { ...out, ...(excluded.length > 0 ? { excludeProductIds: excluded } : {}), ...(restored.length > 0 ? { restoreProductIds: restored } : {}) };
}

export function OfferComposer({ initialText = "" }: { initialText?: string } = {}) {
  const blockers = useComposeBlockers();
  const store = useActiveStore();
  const { business } = useAuth();
  // a disabled query (no business yet) stays pending forever, so loading is shown only while it is really fetching
  if (blockers.isPending && blockers.fetchStatus !== "idle") return <LoadingState shape="list" label="Checking your store" />;
  // the error screen only when there is nothing to show: a failed background refetch must not unmount a saved card
  if (blockers.isError && !blockers.data) {
    const f = blockersFailure(blockers.error);
    return (
      <section data-slot="composer-error" role="alert" className="flex flex-col items-start gap-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
        <b>{f.retry ? "We could not check your store" : "You can't describe an offer here"}</b>
        <p>{f.sentence}</p>
        {f.retry && <Button variant="outline" size="sm" onClick={() => void blockers.refetch()} disabled={blockers.isFetching}>{blockers.isFetching ? "Checking…" : "Try again"}</Button>}
      </section>
    );
  }
  if (blockers.data && !blockers.data.canDescribe) {
    const real = blockers.data.blockers.filter((b) => b.code !== "check_failed");
    // a "can't" with nothing to say is a failed check too: never an empty list of reasons
    const failed = blockers.data.checkFailed === true || blockers.data.blockers.length === 0 || real.length !== blockers.data.blockers.length;
    return (
      <section data-slot={real.length === 0 ? "composer-retry" : "composer-blocked"} className="flex flex-col items-start gap-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
        <b>{real.length === 0 ? "We could not check everything just now" : "You can't describe an offer yet"}</b>
        {real.length > 0 && <ul className="list-disc pl-5">{real.map((b) => <li key={b.code}>{b.sentence}</li>)}</ul>}
        {failed && <p>{real.length === 0 ? "Nothing is wrong that we know of. Try again in a moment." : "We could not check everything just now. Try again in a moment."}</p>}
        {failed && <Button variant="outline" size="sm" onClick={() => void blockers.refetch()} disabled={blockers.isFetching}>{blockers.isFetching ? "Checking…" : "Try again"}</Button>}
      </section>
    );
  }
  if (!blockers.data) return null;
  // a store switch drops the old card and everything it held
  return <ComposerBody key={`${business?._id ?? "none"}:${store.merchantId ?? "none"}`} business={business?._id ?? null} initialText={cleanSay(initialText)} />;
}

// a start further off than this, when its preview arrived, is one the merchant picked
const LATER_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
// read when an answer arrives (never in render)
const arrivalTime = () => Date.now();
/** The calendar day of an instant in the store's zone, as the api reads dates ("2027-01-05"); null without a zone. */
function localDay(iso: string, zone: string | null): string | null {
  if (!zone) return null;
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  } catch {
    return null;
  }
}
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
// rounded: five calendar days across a clock change are 119 or 121 hours
const daysBetween = (from: string, to: string | null) => (to ? Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) : 0);

function ComposerBody({ business, initialText }: { business: string | null; initialText: string }) {
  // the business the page is on now, read from the auth cache when asked (the layout may have unmounted this card on a loading screen, so no effect of a parent can be relied on)
  const currentBusiness = useCurrentBusinessId();
  // a scope change (a business switch) moves the cookie before ["me"] refreshes: one that began since this card mounted also forbids the close
  const [mountEpoch] = useState(() => scopeEpoch());
  const turn = useComposeTurn();
  const refine = useComposeRefine();
  const requote = useComposeRequote();
  const abandon = useComposeAbandon();
  const access = useCommerceAccess();
  const [text, setText] = useState(initialText);
  const [answer, setAnswer] = useState<ComposeAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  // an approved session is never offered "Start again" and is never abandoned
  const [sessionSaved, setSessionSaved] = useState(false);
  // a requote or a refine was answered SESSION_CLOSED: the lost press had approved the session, so the card moves to its saved state
  const [closed, setClosed] = useState<{ sid: string; n: number; rec: string | null; mode: "row" | "repair" | "unknown" | "terminal" }>({ sid: "", n: 0, rec: null, mode: "row" });
  const [cardPending, setCardPending] = useState(false);
  // ★A RAISED BUDGET IS SENT AGAIN on every following refine, fresh price and approve (the api saves it only on approval); it belongs to the one session it was raised on
  const [raised, setRaised] = useState<{ sid: string; minor: number } | null>(null);
  // the change the api refused as over budget: a raise sends it again, or the raised budget would be shown against the old choices
  const [refusedEdit, setRefusedEdit] = useState<Omit<ComposeRefineInput, "sessionId"> | null>(null);
  // ★THE LAST PREVIEW THE MERCHANT SAW, and when it arrived: its choices stay on screen through any refusal, and "a later start" is judged from its arrival, not from when the page opened
  const [seen, setSeen] = useState<{ a: Extract<ComposeAnswer, { kind: "preview" }>; at: number } | null>(null);
  // the products being picked to add: kept, with the picker open, until the change succeeds
  const [adding, setAdding] = useState<{ open: boolean; ids: string[] }>({ open: false, ids: [] });
  // a new group could not carry the picked start date over: said until a date is on the offer again
  const [dateNote, setDateNote] = useState(false);
  // the offer a group press is replacing, held (not abandoned) until the new offer arrives
  const [previous, setPrevious] = useState<{ a: Extract<ComposeAnswer, { kind: "preview" }>; raised: { sid: string; minor: number } | null; fromGroup: string | null } | null>(null);
  const previousRef = useRef<string | null>(null);
  // the session everything above belongs to (openId is emptied by a save, this is not)
  const offerRef = useRef<string | null>(null);
  const [started, setStarted] = useState<StartedOffer | null>(null);
  // ★THE LAST PREVIEW THE api HOLDS for the open session: every preview answer replaces it, a refused change or price leaves it (the api saves nothing then), and anything that may have moved the session without showing us drops it
  const [lastPreview, setLastPreview] = useState<Extract<ComposeAnswer, { kind: "preview" }> | null>(null);
  // a change that failed in a way that may still have been saved: the preview on screen is not approvable until it is read again
  const [unsure, setUnsure] = useState<string | null>(null);

  // the open session, for the best-effort close when the merchant leaves. Set where it changes (never read in render), so an answer that arrives for a session that is no longer the open one is told apart and dropped.
  const store = useActiveStore();
  // the path string, not the store object: that object is a fresh value whenever the stores read failed, and a re-render must not abandon the open session
  const abandonPath = store.path(offerPaths.composeAbandon);
  const openId = useRef<string | null>(null);
  const mounted = useRef(true);
  const abandonRef = useRef(abandon.mutate);
  // an approve in flight, or one that was not answered for sure (a lost reply, "still starting"): the session may be saved, so Start again, a new sentence, a store switch and pagehide never abandon it until a definitive answer comes back
  const pendingRef = useRef(false);
  const maybeSavedRef = useRef(false);
  // set once a SESSION_CLOSED has shown the session was approved: later closed answers on it are the same saved offer
  const knownSavedRef = useRef(false);
  const holdsSession = () => pendingRef.current || maybeSavedRef.current;
  const onPending = useCallback((p: boolean) => {
    pendingRef.current = p;
    setCardPending(p);
  }, [setCardPending]);
  const onMaybeSaved = useCallback((m: boolean) => {
    maybeSavedRef.current = m;
  }, []);
  useEffect(() => {
    abandonRef.current = abandon.mutate;
  });
  // the open session's id is changed only by these three, all defined before the effects that read it
  const setSavedState = () => {
    openId.current = null;
    setSessionSaved(true);
  };
  const dropPrevious = (except?: string) => {
    if (previousRef.current && previousRef.current !== except) abandon.mutate({ sessionId: previousRef.current });
    previousRef.current = null;
    setPrevious(null);
  };
  // ★THE ONE PLACE state that belongs to one offer is cleared: another session, or none. Add new per-offer state HERE.
  const forgetOffer = () => {
    setRaised(null);
    setRefusedEdit(null);
    setSeen(null);
    setAdding({ open: false, ids: [] });
    setDateNote(false);
    setUnsure(null);
    setLastPreview(null);
    setClosed({ sid: "", n: 0, rec: null, mode: "row" });
  };
  const open = (a: ComposeAnswer | null) => {
    if (!a || offerRef.current !== a.sessionId) forgetOffer();
    offerRef.current = a ? a.sessionId : null;
    if (!a) {
      setFromGroup(null);
      setPicking(false);
      setChosen({ group: null, depth: 10, hours: 120 });
      setStartOwn("");
      setError(null);
    }
    if (!a || a.kind === "preview") dropPrevious(a?.sessionId);
    // ★every refusal replaces the refused change (the caller that knows it sets it again): an older one must never ride on a later change
    setRefusedEdit(null);

    // a refine or a fresh price on the same session keeps the "possibly saved" mark; another session starts clean
    if (!a || openId.current !== a.sessionId) {
      maybeSavedRef.current = false;
      knownSavedRef.current = false;
    }
    openId.current = a ? a.sessionId : null;
    pendingRef.current = false;
    setCardPending(false);
    setSessionSaved(false);
    setAnswer(a);
    if (a?.kind === "preview") {
      const at = arrivalTime();
      setUnsure(null);
      setLastPreview(a);
      setSeen({ a, at });
      if (a.preview.window.startsAt && Date.parse(a.preview.window.startsAt) > at + LATER_MS) setDateNote(false);
    }
  };
  const sessionClosedFor = (sid: string, e: unknown): boolean => {
    // the api answers SESSION_CLOSED for an abandoned session too: only when an earlier press may have approved it is it a saved offer
    if (!(e instanceof ApiError) || e.code !== "SESSION_CLOSED") return false;
    const d = e.details as { status?: string; recommendationId?: string; repairable?: boolean } | undefined;
    const st = d?.status;
    if (st === "abandoned") {
      maybeSavedRef.current = false;
      knownSavedRef.current = false;
      return false;
    }
    // "composed" says the session was approved; an older api says nothing, so an earlier press that may have approved it decides
    if (st !== "composed" && !(maybeSavedRef.current || knownSavedRef.current)) return false;
    knownSavedRef.current = true;
    setSavedState();
    // "composed" always names its row (api round 23): the card can resume it free and read or poll it; an older api names none
    // composed + recommendationId: the row exists (read or poll it). composed + repairable: no row, Approve finishes it at the confirmed price. composed + repairable:false: no row and it cannot be finished (terminal). Composed with neither: the row could not be read, so it is saved but unknown. No status at all (an older api): a lost press decided it, as a row.
    const rec = st === "composed" && typeof d?.recommendationId === "string" ? d.recommendationId : null;
    const mode = st === "composed" && !rec ? (d?.repairable === true ? "repair" : d?.repairable === false ? "terminal" : "unknown") : "row";
    // finishing needs the preview's card (its tick, price and clashes): bring the last one back if a refusal replaced it
    if (mode === "repair" && answer && answer.kind !== "preview" && seen?.a.sessionId === sid) setAnswer(seen.a);
    setClosed((c) => ({ sid, n: c.n + 1, rec, mode }));
    setError(null);
    return true;
  };
  useEffect(() => {
    mounted.current = true;
    const path = abandonPath;
    // leaving the page: the browser is asked to finish the close even as the tab goes (keepalive)
    const onHide = () => {
      if (currentBusiness() !== business || scopeEpoch() !== mountEpoch) return;
      for (const sessionId of [holdsSession() ? null : openId.current, previousRef.current]) if (sessionId) void whileKeepalive(() => api.post(path, { sessionId })).catch(() => undefined);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      mounted.current = false;
      // after a business switch the close would go to the other business: left to the stale sweep
      if (currentBusiness() !== business || scopeEpoch() !== mountEpoch) return;
      for (const sessionId of [holdsSession() ? null : openId.current, previousRef.current]) if (sessionId) abandonRef.current({ sessionId });
    };
  }, [abandonPath, business, currentBusiness, mountEpoch]);

  const busyAny = turn.isPending || refine.isPending || requote.isPending || cardPending;
  const locked = !access.canAct;
  // "or pick it" before there is an offer: the chips are remembered here and sent by "Show me the offer"
  const groups = useComposeGroups(!locked);
  const groupList = groups.data?.groups ?? [];
  // an api without the route (404) shows no chips; any other failed read says so
  const groupsFailed = groups.isError && !groups.data && !(groups.error instanceof ApiError && groups.error.status === 404);
  const [chosen, setChosen] = useState<{ group: string | null; depth: number; hours: number }>({ group: null, depth: 10, hours: 120 });
  // the chip the open offer came from, and whether the last thing touched was the chips (then they are sent, not the sentence)
  const [fromGroup, setFromGroup] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  // "or type your own", before there is an offer: it overrides the chip only while it is a whole number from 1 to 99
  const [startOwn, setStartOwn] = useState("");
  const ownTyped = startOwn.trim();
  const ownValid = /^\d{1,2}$/.test(ownTyped) && Number(ownTyped) >= 1;
  const startDepth = ownValid ? Number(ownTyped) : chosen.depth;
  const pickable = groupList.filter((g) => !g.tooLarge);
  const selectedGroup = pickable.find((g) => g.id === chosen.group)?.id ?? pickable[0]?.id ?? null;
  const offersZone = useOffers().data?.timezone ?? null;
  const dayOf = useOfferDate(offersZone);
  const run = (input: { sessionId?: string; text?: string; pick?: string; group?: string; depthPercent?: number; durationHours?: number }, arrive?: (a: ComposeAnswer) => void) => {
    setError(null);
    setStarted(null);
    setRefusedEdit(null);
    const sid = input.sessionId;
    const from = offerRef.current;
    // a follow-up turn can change the session even when it shows no preview
    if (sid !== undefined) setLastPreview(null);
    turn.mutateAsync(input).then(
      (a) => {
        // the merchant left while it was being read: close the session it opened
        if (!mounted.current) {
          // not after a business switch or any scope change: the close would go to the other business
          if (a.sessionId && currentBusiness() === business && scopeEpoch() === mountEpoch) abandonRef.current({ sessionId: a.sessionId });
          return;
        }
        // the session it was for was closed meanwhile: its answer is dropped
        if (sid !== undefined && openId.current !== sid) return;
        // the offer a group was to replace has been closed or left meanwhile
        if (input.group !== undefined && offerRef.current !== from) {
          if (a.sessionId) abandon.mutate({ sessionId: a.sessionId });
          return;
        }
        if (arrive) arrive(a);
        else open(a);
        if (a.kind === "ask") setText("");
      },
      (e) => {
        if (!mounted.current) return;
        // a follow-up turn on a session that was closed: only an open preview card can show the saved states
        if (sid !== undefined && answer?.kind === "preview" && sessionClosedFor(sid, e)) return;
        setError(composeFailure(e));
        // the group has gone, or grown past what one offer takes: read the chips again
        if (e instanceof ApiError && (e.code === "BAD_GROUP" || e.code === "TOO_MANY_PRODUCTS")) void groups.refetch();
      },
    );
  };
  // every sentence (and answer to a question) that fed the offer on screen: closing clears the box only while it still holds one of them, never a new one typed since
  const fedTexts = useRef<Set<string>>(new Set());
  // the sentence last sent: "Show me the offer" comes back over an open offer only once the box says something else
  const [sent, setSent] = useState("");
  const clearIfSame = () => setText((t) => (fedTexts.current.has(t.trim()) ? "" : t));
  const start = () => {
    // a saved (approved) session is never abandoned: the merchant closes its card first
    if (text.trim() === "" || sessionSaved) return;
    // a fresh offer starts its own list; an answer to a question adds to the open one
    if (!(answer && answer.kind === "ask")) {
      fedTexts.current = new Set();
      setFromGroup(null);
    }
    fedTexts.current.add(text.trim());
    setSent(text.trim());
    // an answer to a question belongs to the open session; a fresh sentence starts a new offer, so the one still open is closed first and its card goes
    if (answer && answer.kind === "ask") {
      run({ sessionId: answer.sessionId, text: text.trim() });
      return;
    }
    if (answer) {
      if (!holdsSession()) abandon.mutate({ sessionId: answer.sessionId });
      open(null);
    }
    run({ text: text.trim() });
  };
  // ★A GROUP CHIP IS A NEW OFFER, AND THE OPEN ONE STAYS UNTIL IT ARRIVES: a refused or failed press must not destroy what the merchant has
  const composeGroup = (group: string, depth: number, hours: number) => {
    if (sessionSaved) return;
    setChosen({ group, depth, hours });
    setStartOwn("");
    setPicking(true);
    const old = answer;
    const held = holdsSession();
    const dated = startDay !== null;
    const oldOffer = old?.kind === "preview" ? { a: old, raised, fromGroup } : null;
    if (!old) setFromGroup(group);
    run({ group, depthPercent: depth, durationHours: hours }, (a) => {
      // refused with nothing to raise: the offer on screen stays, with the api's words
      if (oldOffer && a.kind === "refused" && !a.budget) {
        setError(a.message);
        if (a.sessionId) abandon.mutate({ sessionId: a.sessionId });
        return;
      }
      fedTexts.current = new Set();
      const hold = a.kind !== "preview" && !held ? oldOffer : null;
      if (old && !held && !hold && old.sessionId !== a.sessionId) abandon.mutate({ sessionId: old.sessionId });
      open(a);
      setFromGroup(group);
      setChosen({ group, depth, hours });
      if (hold) {
        previousRef.current = hold.a.sessionId;
        setPrevious(hold);
      }
      setDateNote(dated);
    });
  };
  const keepPrevious = () => {
    if (!previous || !answer) return;
    abandon.mutate({ sessionId: answer.sessionId });
    previousRef.current = null;
    setPrevious(null);
    setError(null);
    open(previous.a);
    setRaised(previous.raised);
    setFromGroup(previous.fromGroup);
  };
  const reset = () => {
    if (answer && !holdsSession()) abandon.mutate({ sessionId: answer.sessionId });
    open(null);
    setText("");
    setError(null);
    setStarted(null);
  };
  const raiseFor = (sid: string): number | undefined => (raised?.sid === sid ? raised.minor : undefined);
  const doRefine = (change: Omit<ComposeRefineInput, "sessionId">, raiseTo?: number) => {
    if (!answer) return;
    setError(null);
    let input = change;
    // ★A LENGTH ALONE WOULD START THE OFFER TODAY: with a start date picked, the change is sent as dates that keep it, counted in calendar days
    if (input.durationHours !== undefined && startDay !== null) {
      if (startDay === "") {
        setError("We couldn't read your store's time zone, so the start date can't be kept. Use pick a date instead.");
        return;
      }
      input = { windowWords: `${startDay} to ${addDays(startDay, Math.max(1, Math.round(input.durationHours / 24)) - 1)}` };
    }
    const sid = answer.sessionId;
    const raise = raiseTo ?? raiseFor(sid);
    const edit = answer.kind === "refused" && refusedEdit ? withRefused(refusedEdit, input) : input;
    refine.mutate({ sessionId: sid, ...edit, ...(raise !== undefined ? { raiseBudgetToMinor: raise } : {}) }, {
      onSuccess: (a) => {
        if (openId.current !== sid) return;
        open(a);
        if (a.kind === "preview") {
          if (raiseTo !== undefined) setRaised({ sid, minor: raiseTo });
          if (edit.addProductIds !== undefined) setAdding({ open: false, ids: [] });
        } else if (a.kind === "refused" && a.budget) setRefusedEdit(edit);
      },
      onError: (e) => {
        if (sessionClosedFor(sid, e)) return;
        setError(composeFailure(e));
        if (mayHaveSaved(e)) {
          setUnsure(sid);
          setLastPreview(null);
        } else if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
          // a definite no: the change it was made of is finished with
          setRefusedEdit(null);
        }
      },
    });
  };

  const over = answer?.kind === "refused" ? answer.budget : undefined;
  // ★a refused (or unread) change on an open offer keeps that offer's choices: the start picks would show another group, and the next press would compose a different offer
  const kept = answer && seen?.a.sessionId === answer.sessionId ? seen : null;
  // the start the merchant picked, if any: on the offer last seen, or in the dates just refused for the budget
  const zone = offersZone ?? null;
  const keptStart = kept?.a.preview.window.startsAt ?? null;
  const laterStart = keptStart !== null && Date.parse(keptStart) > kept!.at + LATER_MS ? keptStart : null;
  const refusedStart = /^(\d{4}-\d{2}-\d{2}) to /.exec(refusedEdit?.windowWords ?? "")?.[1] ?? null;
  // null: no start picked. "": one is, but its day can't be worked out without the store's time zone
  const startDay = refusedStart ?? (laterStart === null ? null : (localDay(laterStart, zone) ?? ""));
  const shownHours = kept ? (laterStart !== null ? daysBetween(laterStart, kept.a.preview.window.endsAt) * 24 || kept.a.preview.window.durationHours : kept.a.preview.window.durationHours) : null;
  // ★OVER BUDGET: the chips show what was refused, the thing the raise would save. A first compose is known only when it was picked here (the refusal carries no depth, length or group)
  const tried = over ? refusedEdit : null;
  const triedDays = /^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$/.exec(tried?.windowWords ?? "");
  const triedHours = tried?.durationHours ?? (triedDays ? (daysBetween(triedDays[1]!, triedDays[2]!) + 1) * 24 : null);
  const shownPicks = kept
    ? { depth: tried?.depthPercent ?? kept.a.preview.depthPercent, hours: triedHours ?? shownHours, refine: kept.a.refine }
    : over ? { depth: fromGroup ? chosen.depth : null, hours: fromGroup ? chosen.hours : null, refine: null } : null;
  // ★AI DOWN (or the sentence reader failed): said as a notice on the box, with the api's own words
  const aiDown = answer?.kind === "refused" && answer.code === "ai_error";
  const asked = text.trim() !== "" && text.trim() !== sent;

  // the chips send themselves only when there is no offer on screen and no question waiting for an answer
  const canPick = !shownPicks && answer?.kind !== "ask" && selectedGroup !== null;
  // AI down: the notice says to pick below, so the sentence it could not read is not sent again until it is edited
  const usePick = canPick && (text.trim() === "" || picking || (aiDown && !asked));
  // ★THE LAST THING TOUCHED WINS, AND THE SCREEN SAYS SO: unsent words lead (no chip looks chosen) until a chip is pressed, and then the line by the button offers them back
  const unsent = asked && answer?.kind !== "ask";
  const sentenceLeads = unsent && !picking;
  const picksOverSentence = unsent && picking && (shownPicks !== null || selectedGroup !== null);
  // with an offer on screen the picks are already applied to it: the button comes back for words not yet sent
  const showSend = turn.isPending || sessionSaved || (!(picksOverSentence && shownPicks) && (!shownPicks || asked || answer?.kind === "ask"));
  // with an offer on screen a chip composes at once, at the discount and length shown (kept inside what a group compose takes)
  const pressGroup = (id: string) => {
    setPicking(true);
    if (!shownPicks) {
      setChosen((c) => ({ ...c, group: id }));
      return;
    }
    const depth = shownPicks.depth ?? refusedEdit?.depthPercent ?? chosen.depth;
    const hours = shownPicks.hours ?? chosen.hours;
    composeGroup(id, Number.isInteger(depth) && depth >= 1 && depth <= 99 ? depth : chosen.depth, Number.isInteger(hours) && hours >= 1 && hours <= 720 ? hours : chosen.hours);
  };
  const groupChips = groupsFailed || groupList.length > 0
    ? <GroupChips groups={groupList} maxProducts={groups.data?.maxProducts} failed={groupsFailed} retrying={groups.isFetching === true} selected={sentenceLeads ? null : shownPicks ? fromGroup : selectedGroup} disabled={busyAny || locked || sessionSaved} onPick={pressGroup} onRetry={() => void groups.refetch()} />
    : null;
  // before an offer the discount and length are picked only when there is a group to send them with
  const startPicks = !shownPicks && answer?.kind !== "ask" && selectedGroup !== null && !locked;
  // ★no group that can be sent: the chips would do nothing, so only what is known about the groups is shown
  const groupsAlone = !shownPicks && answer?.kind !== "ask" && selectedGroup === null && !locked ? groupChips : null;
  // the offer's own later start, in the store's time zone
  const startsOn = laterStart ? (dayOf(laterStart) ? `on ${dayOf(laterStart)}` : "on the date you picked") : null;
  const lost = sessionSaved && answer !== null && answer.kind !== "preview";

  return (
    <section data-slot="composer" className="flex flex-col gap-4">
      {/* always present, so a screen reader hears the change */}
      <p role="status" aria-live="polite" className="sr-only" data-slot="composer-announce">{turn.isPending || refine.isPending || requote.isPending ? "Updating the offer…" : answer?.kind === "preview" && !error ? "The offer preview is ready." : ""}</p>
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4">
        {aiDown && answer?.kind === "refused" && <div role="status" data-slot="composer-ai-down" className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">{answer.message}</div>}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="offer-sentence" className="text-sm font-semibold">{answer?.kind === "ask" ? answer.ask : "Describe it"}</label>
          <Textarea id="offer-sentence" value={text} rows={2} maxLength={600} disabled={locked || turn.isPending} placeholder={COMPOSER_INTRO} onChange={(e) => { setText(e.target.value); setPicking(false); }} />
          <p className="text-micro text-muted-foreground">{locked ? "Only an editor, admin or owner can describe an offer." : COMPOSER_FREE_LINE}</p>
        </div>
        {shownPicks && <OfferPicks key={answer!.sessionId} depth={sentenceLeads ? null : shownPicks.depth} hours={sentenceLeads ? null : shownPicks.hours} today={() => localDay(new Date(arrivalTime()).toISOString(), zone)} refine={shownPicks.refine} groups={groupChips} adding={adding} onAdding={setAdding} startsOn={startsOn} busy={busyAny || locked || sessionSaved} onRefine={(i) => { setPicking(true); doRefine(i); }} />}
        {shownPicks && dateNote && <p role="status" data-slot="composer-date-removed" className="text-sm font-semibold">The start date you picked was removed. This offer starts when you approve; pick the date again if you want it.</p>}
        {startPicks && (
          <OfferPicks
            key="start"
            depth={sentenceLeads ? null : startDepth}
            hours={sentenceLeads ? null : chosen.hours}
            own={startOwn}
            onOwn={(v) => {
              setStartOwn(v);
              setPicking(true);
            }}
            refine={null}
            groups={groupChips}
            beforeOffer
            busy={busyAny || sessionSaved}
            onRefine={(i) => {
              setPicking(true);
              setChosen((c) => ({ ...c, ...(i.depthPercent !== undefined ? { depth: i.depthPercent } : {}), ...(i.durationHours !== undefined ? { hours: i.durationHours } : {}) }));
            }}
          />
        )}
        {groupsAlone}
        {(showSend || picksOverSentence || (answer && answer.kind !== "preview" && !sessionSaved)) && (
          <div className="flex flex-wrap items-center gap-2">
            {/* while the budget is too small, "Raise" is the one dark button */}
            {showSend && <PriceButton price={0} variant={over ? "outline" : "default"} disabled={locked || (!usePick && text.trim() === "") || (usePick && ownTyped !== "" && !ownValid) || busyAny || sessionSaved} onClick={() => (usePick ? composeGroup(selectedGroup!, startDepth, chosen.hours) : start())}>{turn.isPending ? "Reading…" : answer?.kind === "ask" ? "Send" : "Show me the offer"}</PriceButton>}
            {picksOverSentence && (
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <span role="status" data-slot="composer-picks-lead">Using your picks, not the sentence above.</span>
                <Button type="button" size="sm" variant="outline" disabled={busyAny || locked} onClick={() => { setPicking(false); document.getElementById("offer-sentence")?.focus(); }}>Use the sentence</Button>
              </span>
            )}
            {answer && answer.kind !== "preview" && !sessionSaved && <Button variant="ghost" onClick={reset} disabled={busyAny}>Start again</Button>}
            {showSend && <span className="text-micro text-muted-foreground">Buy one get one, bundles and spend-over offers: describe them above.</span>}
          </div>
        )}
        {sessionSaved && answer?.kind === "preview" && <p className="text-micro text-muted-foreground" data-slot="composer-close-hint">Close the offer card below to describe a new one.</p>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive-on-tint">{error}</p>}
      {started && !answer && <StartedCard offer={started} />}
      {answer?.kind === "choose" && (
        <div role="group" aria-label={answer.message} className="flex flex-col gap-2 rounded-lg border bg-card p-4 text-sm">
          <h2 className="font-display text-base font-semibold">{answer.message}</h2>
          <div className="flex flex-col gap-1.5">
            {answer.choose.map((o) => (
              // ★THE DETAIL IS READ, NOT HOVERED (owner 2026-12-24): two choices with one name were told apart only by a tooltip, which a phone never shows.
              <Button key={o.id} variant="outline" className="h-auto w-full flex-col items-start gap-0.5 whitespace-normal py-2 text-left" disabled={turn.isPending} onClick={() => run({ sessionId: answer.sessionId, pick: o.id })}>
                <span>{o.label}</span>
                {o.detail && <span className="text-micro font-normal text-muted-foreground">{o.detail}</span>}
              </Button>
            ))}
          </div>
        </div>
      )}
      {lost && (
        <SavedElsewhere sessionId={answer!.sessionId} mode={closed.mode} canDecide={access.canDecide} onAnother={() => { open(null); clearIfSame(); setError(null); }} />
      )}
      {over && answer?.kind === "refused" && !sessionSaved && (
        <OverBudgetPanel figures={over} message={answer.message} currency={answer.storeCurrency ?? (lastPreview?.sessionId === answer.sessionId ? previewCurrency(lastPreview.preview) : undefined)} canRaise={over.canRaise && access.canDecide} busy={busyAny} onRaise={(minor) => doRefine(refusedEdit ?? {}, minor)} />
      )}
      {previous && answer && answer.kind !== "preview" && !sessionSaved && (
        <Button type="button" variant="outline" className="w-fit" disabled={busyAny} onClick={keepPrevious}>Keep the offer as it was</Button>
      )}
      {answer && answer.kind !== "preview" && !sessionSaved && lastPreview?.sessionId === answer.sessionId && (
        <Button type="button" variant="outline" className="w-fit" disabled={busyAny} onClick={() => { setError(null); setRefusedEdit(null); open(lastPreview); }}>Keep the offer as it was</Button>
      )}
      {answer?.kind === "refused" && !over && !aiDown && (
        <div role="status" data-slot="composer-refused" className="flex flex-col gap-1 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
          <p>{answer.message}</p>
          {answer.canSetOwnBudget && (answer.canEditOwnBudget === false
            ? <p>Ask the store owner or an admin to set an offer budget.</p>
            : <p><Link href={BUDGET_PAGE_HREF} target="_blank" className="underline underline-offset-2">Set your own offer budget</Link></p>)}
        </div>
      )}
      {answer?.kind === "preview" && (
        <PreviewCard
          key={answer.sessionId}
          preview={answer.preview}
          refine={answer.refine}
          notes={answer.notes}
          busy={busyAny}
          requoting={requote.isPending}
          raiseTo={raiseFor(answer.sessionId)}
          onRequote={(done) => {
            setError(null);
            const sid = answer.sessionId;
            const raise = raiseFor(sid);
            requote.mutate({ sessionId: sid, ...(raise !== undefined ? { raiseBudgetToMinor: raise } : {}) }, {
              onSuccess: (a) => {
                if (openId.current !== sid) return;
                open(a.kind === "preview" && answer.notes ? { ...a, notes: answer.notes } : a);
                done?.(a.kind === "preview");
              },
              onError: (e) => {
                done?.(false);
                if (!sessionClosedFor(sid, e)) setError(composeFailure(e));
              },
            });
          }}
          onRefine={(input, raiseTo) => doRefine(input, raiseTo)}
          onStartAgain={reset}
          onStarted={setStarted}
          onChanged={(p, r) => open({ kind: "preview", sessionId: p.sessionId, preview: p, refine: r, ...(answer.notes ? { notes: answer.notes } : {}) })}
          saved={sessionSaved}
          unsure={unsure === answer.sessionId}
          startsOn={startsOn}
          onPending={onPending}
          onMaybeSaved={onMaybeSaved}
          sessionClosed={closed.sid === answer.sessionId ? closed.n : 0}
          closedRowId={closed.sid === answer.sessionId ? closed.rec : null}
          closedMode={closed.mode}
          onSaved={setSavedState}
          onClosed={() => {
            open(null);
            // a saved session that is closed (held, failed, retry or a gave-up watch) is finished with: its sentence goes too
            if (sessionSaved) clearIfSame();
          }}
          onDone={() => {
            open(null);
            clearIfSame();
          }}
        />
      )}
    </section>
  );
}

/** A saved offer found while no preview is on screen: what can still be done depends on how the api left it. */
function SavedElsewhere({ sessionId, mode, canDecide, onAnother }: { sessionId: string; mode: "row" | "repair" | "unknown" | "terminal"; canDecide: boolean; onAnother: () => void }) {
  const approve = useComposeApprove();
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = useRef<Record<string, string> | null>(null);
  const finish = () => {
    setError(null);
    if (!key.current) key.current = newActionKey();
    // no price is sent: the api finishes it at the price already confirmed, or refuses
    approve.mutate({ sessionId, quoteToken: null, quotedPeaks: undefined, seenConflictIds: [], actionKey: key.current }, {
      onSuccess: (r) => setDone(consoleSentence(r.start?.message) ?? "Sent. Check Running to see where it stands."),
      onError: (e) => {
        if (!lostReply(e)) key.current = null;
        setError(composeFailure(e));
      },
    });
  };
  const where = <>Check <Link href="/dashboard/commerce/offers?tab=running" className="underline underline-offset-2">Running</Link> or <Link href="/dashboard/commerce/offers?tab=waiting" className="underline underline-offset-2">Ideas waiting</Link> to see where it stands.</>;
  return (
    <div role="status" data-slot="composer-already-saved" className="flex flex-col items-start gap-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
      {mode === "terminal" && <p>This offer can&apos;t be finished. Describe it again to make a new one.</p>}
      {mode === "repair" && <p>{done ?? "This offer was approved but not finished."}</p>}
      {mode === "unknown" && <p>This offer was saved, but we couldn&apos;t check where it stands. {where}</p>}
      {mode === "row" && <p>This offer was already approved and saved. {where}</p>}
      {mode === "repair" && !done && (canDecide
        ? <Button type="button" disabled={approve.isPending} onClick={finish}>{approve.isPending ? "Finishing…" : "Finish this offer"}</Button>
        : <p>{ASK_OWNER_APPROVE}</p>)}
      {error && <p role="alert" className="text-destructive-on-tint">{error}</p>}
      <Button type="button" variant="outline" onClick={onAnother}>Describe another offer</Button>
    </div>
  );
}

/** A column's name beside its figure, shown only where the table is stacked (the header row is then for screen readers). */
const stacked = (label: string) => <span aria-hidden className="hidden text-micro text-muted-foreground @max-xl:block">{label}</span>;

function PreviewCard({ preview, refine, notes, busy, requoting, raiseTo, onRequote, onRefine, onStartAgain, onStarted, onChanged, onDone, onClosed, onSaved, onPending, onMaybeSaved, sessionClosed, closedRowId, closedMode, saved, unsure, startsOn }: { preview: ComposePreview; refine: ComposeRefine; notes?: string[] | undefined; busy: boolean; requoting: boolean; raiseTo: number | undefined; onRequote: (done?: (ok: boolean) => void, reopen?: boolean) => void; onRefine: (i: Omit<ComposeRefineInput, "sessionId">, raiseTo?: number) => void; onStartAgain: () => void; onStarted: (o: StartedOffer) => void; onChanged: (p: ComposePreview, r: ComposeRefine) => void; onDone: () => void; onClosed: () => void; onSaved: () => void; onPending: (b: boolean) => void; onMaybeSaved: (m: boolean) => void; sessionClosed: number; closedRowId?: string | null; closedMode?: "row" | "repair" | "unknown" | "terminal"; saved: boolean; unsure: boolean; startsOn: string | null }) {
  const money = useCommerceMoney();
  const access = useCommerceAccess();
  const approve = useComposeApprove();
  const [confirming, setConfirming] = useState(false);
  // ★THE TICK BELONGS TO THE PREVIEW IT WAS MADE ON: any new preview (a change, a fresh price, PREVIEW_CHANGED) shows it unticked, so it is asked again
  const [tickedOn, setTickedOn] = useState<ComposePreview | null>(null);
  const ticked = tickedOn === preview;
  const warned = preview.marginWarning !== undefined;
  // an approval refused as over budget: its figures, for this preview only
  const [over, setOver] = useState<{ on: ComposePreview; budget: OverBudget; message: string } | null>(null);
  const overBudget = over?.on === preview ? over : null;
  // a confirmation opened on an earlier preview does not carry over to a new one
  useEffect(() => setConfirming(false), [preview]);
  const [error, setError] = useState<string | null>(null);
  // SO6: where the one press left the offer. `retry`: a saved row that did not start (a retry never charges). `setup`: started, Shopify still creating it. `failed`: Shopify could not set it up. `held`: nothing more to do here, the api's words and Close.
  const [phase, setPhase] = useState<null | "retry" | "setup" | "failed" | "held">(null);
  const [retryingByApi, setRetrying] = useState(false);
  // the held card's reason: a status line, not an error
  const [heldNote, setHeldNote] = useState<string | null>(null);
  // the polled failed offer's own reason, and whether we are closing it
  const [failedNote, setFailedNote] = useState<{ text: string | null; ended: boolean }>({ text: null, ended: true });
  // the session was closed with no row (composed and repairable): Approve sends no price and the api finishes the offer at the price the merchant confirmed
  const [repair, setRepair] = useState(false);
  // the session was closed but its row could not be read: saved, where it stands is unknown
  const [unknown, setUnknown] = useState(false);
  // a repair that cannot be finished (changed, refused, terminal): nothing was charged and only a new description is offered
  const [describeAgain, setDescribeAgain] = useState(false);
  const [paid, setPaid] = useState(false);
  // a short wait after "still starting from your earlier press": Approve stays off for a few seconds
  const [cool, setCool] = useState(false);
  // an earlier press was not answered for sure: it may have saved the offer, so the price says a retry is free if it did
  const [maybeSaved, setMaybeSaved] = useState(false);
  // the session was found closed by an approve we never heard back from: it is a saved row now, so Try again resumes it (free, same key)
  useEffect(() => {
    if (!sessionClosed) return;
    const mode = closedMode ?? "row";
    setRepair(mode === "repair");
    if (mode === "terminal") {
      // no row and it cannot be finished: only a new description is offered, never a priced Approve
      setUnknown(false);
      setDescribeAgain(true);
      setPhase("held");
      setHeldNote("This offer can't be finished. Describe it again to make a new one.");
      setError(null);
      return;
    }
    setUnknown(mode === "unknown");
    if (mode === "unknown") {
      // the row could not be read: never a priced Approve and never Start again; the merchant can check again
      setPhase((p) => p ?? "held");
      setHeldNote("This offer was saved, but we couldn't check where it stands.");
      setError(null);
      return;
    }
    // a card that was on "could not check" and now has an answer moves to its real state
    setPhase((p) => (p === null || (p === "held" && unknown) ? "retry" : p));
    // a repair has no row: nothing to read, poll or discard
    if (mode === "row") setRowStatus((r) => r ?? "pending");
    if (closedRowId) setRowId((r) => r ?? closedRowId);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionClosed]);
  const markMaybeSaved = (m: boolean) => {
    setMaybeSaved(m);
    onMaybeSaved(m);
  };
  useEffect(() => {
    if (!cool) return;
    const t = setTimeout(() => setCool(false), 5_000);
    return () => clearTimeout(t);
  }, [cool]);
  const [matchId, setMatchId] = useState<string | null>(null);
  // an answer with no way to match the offer: no polling; the merchant is told where to look
  const [watching, setWatching] = useState(true);
  const [rowId, setRowId] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [setupRun, setSetupRun] = useState(0);
  const dismiss = useDismissOfferIdea();
  // the status the saved row was left in: only a pending row can be declined
  const [rowStatus, setRowStatus] = useState<string | null>(null);
  // another press is still starting this offer: nothing can be declined meanwhile
  const [starting, setStarting] = useState(false);
  // data older than the start of the setup (a cached failed/held from before) is ignored
  const [setupAt, setSetupAt] = useState(0);
  // true once a fresh read was made after the setup began: data from a fetch that began earlier (a cached failed/held) is never used
  const [pollFresh, setPollFresh] = useState(false);
  const pollQ = useOffersWhileSettingUp(phase === "setup" && watching);
  const polled = pollFresh && pollQ.dataUpdatedAt >= setupAt ? pollQ.data : undefined;
  const refetchPoll = pollQ.refetch;
  useEffect(() => {
    if (phase !== "setup" || !watching) return;
    void Promise.resolve(refetchPoll?.()).then(() => setPollFresh(true), () => setPollFresh(true));
    // one fresh read per started offer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupRun, phase, watching]);
  const startedOf = (state: "live" | "scheduled", campaignId: string | null): StartedOffer => ({ title: preview.title, state, campaignId, currency: previewCurrency(preview), depthPercent: (preview.offerKind === undefined || preview.offerKind === "percent_off") && (preview.terms?.capMinor ?? null) === null ? preview.depthPercent : null });
  const price = preview.price;
  // the api marks an unpriceable preview `available: false`; a 503 PRICE_UNAVAILABLE on approve marks the card the same way until the offer changes
  const [priceDown, setPriceDown] = useState<string | null>(null);
  useEffect(() => {
    setPriceDown(null);
  }, [preview]);
  const priced = price.available !== false && priceDown === null && typeof price.peaks === "number";
  const conflicts = preview.shopifyConflicts;
  const said = offerSentences(preview);
  // an api without E3 sends no keep at all: no column
  const keepColumn = preview.products.some((p) => p.keepMinor !== undefined);
  const timezone = useOffers().data?.timezone ?? null;
  const endsOn = useOfferDate(timezone);

  // the signed price lapses (15 minutes): the card says so and offers a fresh one, instead of leaving an Approve that can only fail
  const [now, setNow] = useState(() => Date.now());
  const expiresAt = price.expiresAt;
  useEffect(() => {
    if (typeof expiresAt !== "number") return;
    const left = expiresAt - Date.now();
    if (left <= 0) return;
    const t = setTimeout(() => setNow(Date.now()), Math.min(left, 2_147_000_000) + 50);
    return () => clearTimeout(t);
  }, [expiresAt]);
  const lapsed = quoteLapsed(price, now);

  // SO6: polling stops after about two minutes for THIS started offer (the timer restarts per start), and the merchant is told where to look
  useEffect(() => {
    if (phase !== "setup" || !watching) return;
    // counts only the seconds the page is visible, so it cannot give up unseen
    let seen = 0;
    const t = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      seen += 5;
      if (seen >= 120) setWatching(false);
    }, 5_000);
    return () => clearInterval(t);
  }, [phase, watching, setupRun]);
  // ★ The only client-side rule about a polled state: the api sends liveState, retrying and settingUp and the card shows them as they come. This guard exists because the offers list is a cached read: one old cached "failed" or "held" (from before this start) must not end a setup that is really live, so a failed or held read is acted on only after a fresh read.
  // a failed or held read is believed only once a fresh read has shown the offer still working (pending), or two fresh reads in a row agree: one old cached "failed" must not end a retry
  const matched = phase === "setup" && watching && polled && matchId !== null ? polled.offers.find((o) => o.campaignId === matchId) : undefined;
  // the last read that said the offer is being closed: kept after the watch gives up, so the card never goes back to "Setting up"
  const [closingNote, setClosingNote] = useState<string | null>(null);
  const seenClosing = matched ? (matched.closing ? (consoleSentence(matched.reason) ?? "We are closing this offer.") : null) : closingNote;
  if (seenClosing !== closingNote) setClosingNote(seenClosing);
  const [reads, setReads] = useState<{ at: number; terminal: number; last: string | null; working: boolean }>({ at: 0, terminal: 0, last: null, working: false });
  // the count including this very render's read (state set while rendering is only seen by the next pass, so the decision below uses the value computed here)
  let seenReads = reads;
  if (phase === "setup" && polled && pollQ.dataUpdatedAt !== reads.at) {
    const bad = matched?.state === "failed" || matched?.state === "held";
    const kind = bad ? `${matched!.state}:${matched!.closing === true}` : null;
    // two reads must agree on the SAME state (and on closing or not): a change starts the count again
    seenReads = { at: pollQ.dataUpdatedAt, terminal: bad ? (reads.last === kind ? reads.terminal + 1 : 1) : 0, last: kind, working: reads.working || matched?.state === "pending" };
    setReads(seenReads);
  }
  const believed = matched !== undefined && (matched.state === "failed" || matched.state === "held" ? seenReads.working || seenReads.terminal >= 2 : ["live", "scheduled", "stopped", "ended"].includes(matched.state));
  const mine = believed ? matched : undefined;
  // a failed offer is sticky: moved to its own phase while rendering (stops polling; the two-minute timer cannot revert it)
  // a failed row that is still being closed is not final: the watch goes on until it settles or gives up
  if (mine?.state === "failed" && !mine.closing && phase === "setup") {
    setFailedNote({ text: consoleSentence(mine.reason), ended: true });
    setPhase("failed");
  }
  // held is final for this offer: the card says why, with Close
  if (mine?.state === "held" && !mine.closing && phase === "setup") {
    setHeldNote(consoleSentence(mine.holdReason) ?? "Shopify is holding this offer for now. Check Offers › Running to see where it stands.");
    // the hourly line follows the offer row's `retrying` alone; it is hidden only when the reason already says "every hour"
    setRetrying(mine.retrying === true && !/every hour/i.test(consoleSentence(mine.holdReason) ?? ""));
    setPhase("held");
  }
  const shownPhase = phase;
  const settledState = mine && mine.state !== "failed" && mine.state !== "held" ? mine.state : null;
  useEffect(() => {
    if (!settledState) return;
    // live or scheduled is good news; an offer that was stopped or has ended is not, and points to where it now is
    if (settledState === "live") toast.success("Your offer is live in Shopify.");
    else if (settledState === "scheduled") toast.success("Your offer is set up in Shopify and starts at its time.");
    if (settledState === "live" || settledState === "scheduled") onStarted(startedOf(settledState, matchId));
    else toast.warning(settledState === "stopped" ? "This offer was stopped. Check Offers › Ended to see it." : "This offer has ended. Check Offers › Ended to see it.");
    onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledState]);

  // where an answer about the offer leaves the card: the phase it set ("setup", "held" or "retry"), or null when it set none and the caller decides (close the card, or keep the preview)
  const place = (r: ComposeApproved, fallbackNote: string | null = null): "setup" | "held" | "retry" | null => {
    const ls = r.start?.liveState;
    const started = ls ? ls === "live" || ls === "scheduled" || ls === "setting_up" : r.start ? r.start.approved === true : r.approved !== false;
    const status = r.start?.status ?? "pending";
    setPaid((p) => p || alreadyPaid(r));
    setRowId((p) => r.start?.recommendationId ?? p);
    setStarting(r.start?.starting === true);
    setRowStatus((p) => (r.start?.approved === true ? "approved" : r.start?.status ?? p ?? (r.start?.recommendationId ? "pending" : null)));
    // the offer has already finished: the card closes (the toast says so), before any held check
    if (ls === "completed") return null;
    // approved but not live and the api does not say it retries: not a held offer; it is polled when a campaign came back, else it failed to set up
    const notSetUp = ls === "not_live" && r.start?.approved === true && r.start?.retrying !== true && status !== "rejected" && status !== "expired";
    if (started && startedPending(r)) {
      setMatchId(r.start?.campaignId ?? null);
      // the api sends `campaignId` whenever an offer campaign exists; with none there is nothing to match, so nothing is polled ("Check Offers › Running in a minute.")
      setWatching(!!r.start?.campaignId);
      setSetupRun((n) => n + 1);
      setSetupAt(Date.now());
      setPollFresh(false);
      setReads({ at: 0, terminal: 0, last: null, working: false });
      setPhase("setup");
      onSaved();
      return "setup";
    }
    // approved but not live, or a row that was turned down or lapsed: nothing to retry; the api's words and Close
    // a row whose status is "approved" is held whatever liveState or start.approved say (unless the offer actually started); it never gets Try again
    if (notSetUp) {
      setFailedNote({ text: consoleSentence(r.start?.message), ended: !!r.start?.campaignId });
      setPhase("failed");
      onSaved();
      return "held";
    }
    if ((ls === "not_live" && r.start?.retrying === true) || (!started && status === "approved") || status === "rejected" || status === "expired") {
      setHeldNote(consoleSentence(r.start?.message) ?? (status === "rejected" ? "This offer was turned down. Nothing was started." : status === "expired" ? "This offer ran out of time. Nothing was started." : fallbackNote));
      setPhase("held");
      setRetrying(r.start?.retrying === true && !/every hour/i.test(consoleSentence(r.start?.message) ?? ""));
      onSaved();
      return "held";
    }
    // a card on retry whose answer did not start the offer stays on retry with its message, but only for a pending (or missing) status: rejected, expired, approved and completed were handled above
    if (phase === "retry" && !started && (status === "pending") && r.start?.approved !== true) {
      setError(consoleSentence(r.start?.message) ?? "Still not started. Try again in a minute, or check Ideas waiting.");
      return "retry";
    }
    // a saved row is never charged again: not live and saved, the card stays with a free "Try again". Not saved (no row, nothing created) it stays a normal preview with the api's words.
    const saved = savedRow(r);
    if (ls === "not_live" || (!ls && !started && saved && (status === "pending" || status === undefined))) {
      if (consoleSentence(r.start?.message)) setError(consoleSentence(r.start?.message));
      // a card already on retry stays on retry whatever this answer carries
      if (saved || phase === "retry") {
        setPhase("retry");
        onSaved();
        return "retry";
      }
      return null;
    }
    return null;
  };

  // one key per press attempt (the first priced press and every retry): the api honours it (the charge is idempotent), so a resend after a lost or still-running reply reuses it and cannot charge twice; a definitive answer, or a changed offer or price, starts a new one
  const pressKey = useRef<Record<string, string> | null>(null);
  // a changed offer or a new price is a new press: its key is not reused
  useEffect(() => {
    pressKey.current = null;
  }, [preview, price.token]);
  const pending = approve.isPending;
  // the parent keeps its Start again / Show me the offer off until the request settles
  useEffect(() => {
    onPending(approve.isPending);
  }, [approve.isPending, onPending]);
  // ★FOCUS comes back to the Approve button when the dialog closes, or to the card once that button is gone: never to the top of the page
  const approveRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const focusBack = () => {
    const b = approveRef.current;
    (b && !b.disabled ? b : cardRef.current)?.focus();
  };
  useEffect(() => {
    const at = document.activeElement;
    if (phase !== null && (!at || at === document.body)) cardRef.current?.focus();
  }, [phase, pending]);
  // a press in flight: a second click in the same tick must not send a second request
  const inFlight = useRef(false);
  const go = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    // What is sent: a retry of a row we KNOW exists (rowId or paid) sends the shown token (the api ignores it for a saved row, which is resumed WITHOUT runChargedTask and can never charge) and ignores `lapsed`.
    // A retry with no known row sends NO token: if the session has no row the api answers QUOTE_REQUIRED, the card is priced again and the merchant sees the priced Approve before anything is charged, so "Trying again costs no Peaks." stays true.
    const retrying = phase === "retry";
    if (!pressKey.current) pressKey.current = newActionKey();
    const key = pressKey.current;
    approve.mutate(
      { sessionId: preview.sessionId, quoteToken: retrying && (repair || !(rowId || paid)) ? null : price.token, quotedPeaks: retrying ? undefined : (price.peaks ?? undefined), seenConflictIds: seenConflictIds(conflicts), actionKey: key, ...(warned && ticked ? { approveLowMargin: true as const } : {}), ...(raiseTo !== undefined ? { raiseBudgetToMinor: raiseTo } : {}) },
      {
        onSuccess: (r) => {
          inFlight.current = false;
          pressKey.current = null;
          markMaybeSaved(false);
          setRepair(false);
          const ls0 = r.start?.liveState;
          // not started by the answer's own flags (no liveState): a start that is not approved, or an older api's top-level flag
          const notStarted = ls0 ? ls0 === "not_live" : r.start ? r.start.approved !== true : r.approved === false;
          const unsaved = notStarted && !savedRow(r) && phase !== "retry";
          setConfirming(false);
          // nothing saved and nothing paid: the session stays open and closable, the preview stays with the api's words; no toast, no onSaved
          if (unsaved) {
            setError(consoleSentence(r.start?.message) ?? "This offer could not be started. Nothing was charged.");
            return;
          }
          const placed = place(r);
          // a retry that stays on retry shows its message inline only, with no second toast
          if (!(retrying && placed === "retry")) announceApproval(r, retrying ? null : price.peaks, retrying, !((placed === "retry" || placed === "held") && !!consoleSentence(r.start?.message)));
          if (placed !== null) return;
          if (ls0 === "live" || ls0 === "scheduled") onStarted(startedOf(ls0, r.start?.campaignId ?? null));
          onDone();
        },
        onError: (e) => {
          inFlight.current = false;
          setConfirming(false);
          // a lost reply (no answer, parse error, 408) has not been answered: the key stays
          const lost = lostReply(e);
          // a replay of the same key while the first press runs is answered 409 APPROVAL_IN_PROGRESS; the key stays only for a lost reply; a definitive answer, a 5xx, a 429 or "still starting" gets a new key (the session's charge id stops a double charge)
          if (!lost) pressKey.current = null;
          // possibly saved until a definitive answer: a lost reply, or another press still starting it
          const inProgress = e instanceof ApiError && e.code === "APPROVAL_IN_PROGRESS";
          markMaybeSaved(possiblySaved(e, maybeSaved));
          // the price cannot be worked out just now: nothing was charged; Approve stays off until the offer changes
          // a retry of a saved row never needs a price: its error is shown on the retry card below
          if (e instanceof ApiError && e.code === "PRICE_UNAVAILABLE" && !retrying) {
            setPriceDown(e.message || PRICE_DOWN);
            setError(null);
            return;
          }
          if (e instanceof ApiError && e.code === "ALREADY_APPROVED") {
            const dd = e.details as { approvalStatus?: string; liveState?: string; campaignId?: string; recommendationId?: string; charged?: boolean; start?: ComposeApproved["start"] } | undefined;
            // the campaign id may sit at the top level of the details: it joins `start` so the poll can run
            const start = { ...(dd?.start ?? {}), ...(dd?.start?.campaignId === undefined && dd?.campaignId ? { campaignId: dd.campaignId } : {}), ...(dd?.start?.charged === undefined && dd?.charged === true ? { charged: true } : {}), ...(dd?.start?.recommendationId === undefined && dd?.recommendationId ? { recommendationId: dd.recommendationId } : {}), ...(dd?.start?.liveState === undefined && dd?.liveState ? { liveState: dd.liveState as NonNullable<ComposeApproved["start"]>["liveState"] } : {}) };
            const ls = start.liveState;
            if (ls) {
              // every liveState reads as it does on a normal answer
              if (ls === "completed") {
                toast.success("This offer has already finished.");
                onDone();
                return;
              }
              if (ls === "live" || ls === "scheduled") {
                toast.success(ls === "live" ? "Your offer is live in Shopify." : "Your offer is set up in Shopify and starts at its time.");
                onStarted(startedOf(ls, start.campaignId ?? null));
                onDone();
                return;
              }
              // already approved: a not_live answer here is held (never a retry), with the api's sentence
              const placed = place({ approved: true, start: { ...start, approved: true } }, consoleSentence(e.message) ?? "This offer was already approved. Check Offers › Running to see where it stands.");
              if (placed !== null) {
                if (placed === "setup") toast.success("Offer approved. Setting up in Shopify…");
                return;
              }
            } else if (dd?.approvalStatus === "rejected" || dd?.approvalStatus === "expired") {
              // the row was turned down or ran out of time: the current api sends no liveState for these, so this branch is the live one; its own wording, held
              place({ approved: false, start: { approved: false, status: dd.approvalStatus, ...(dd.recommendationId ? { recommendationId: dd.recommendationId } : {}), ...(typeof dd.charged === "boolean" ? { charged: dd.charged } : {}) } });
              return;
            } else if (dd?.approvalStatus === "approved") {
              // approved but nothing says it was set up: the same as a normal answer with that status (held, no poll)
              toast.warning("Approved, but not set up. Check Offers › Running to see where it stands.");
              place({ approved: false, start: { approved: false, status: "approved" } }, consoleSentence(e.message) ?? "This offer was already approved. Check Offers › Running to see where it stands.");
              return;
            } else if (["executing", "completed"].includes(dd?.approvalStatus ?? "")) {
              // the recommendation's own status means the offer was CREATED, not that it finished: setting up, not confirmed
              toast.success("Offer approved. Setting up in Shopify…");
              place({ approved: true, start: { approved: true, liveState: "setting_up", ...(dd?.start?.campaignId ?? dd?.campaignId ? { campaignId: (dd?.start?.campaignId ?? dd?.campaignId)! } : {}) } });
              return;
            }
          }
          // another press of this session is still starting it: the card stays priced with its quote token; the error minted a new key for the next press (the session's charge id stops a double charge); the api resumes free if the row exists, or charges the price shown if not
          if (inProgress) {
            // the same in both modes: the message, and the button waits a moment (Try again too)
            setError("Still starting from your earlier press. Wait a moment, then press again; nothing more is charged if it was saved.");
            setCool(true);
            return;
          }
          // already approved and nothing above placed it: never leave a priced Approve for an approved session
          if (e instanceof ApiError && e.code === "ALREADY_APPROVED") {
            // an approved row: held, no Discard, no Try again
            setStarting(false);
            const dd2 = e.details as { recommendationId?: string } | undefined;
            if (dd2?.recommendationId) setRowId(dd2.recommendationId);
            setRetrying(false);
            place({ approved: false, start: { approved: false, status: "approved", ...(consoleSentence(e.message) ? { message: consoleSentence(e.message)! } : {}) } }, "This offer was already approved. Check Offers › Running to see where it stands.");
            return;
          }
          const repairDetails = e instanceof ApiError ? (e.details as { repair?: boolean } | undefined) : undefined;
          // a repair whose numbers changed: nothing was charged, the session stays closed; only a new description is offered
          // a repair refused for content carries repair:true and the api ends the session; a 402, 429 or CREDITS_EXHAUSTED keeps the repair card so the merchant can top up and press again
          const topUp = e instanceof ApiError && (e.status === 402 || e.status === 429 || e.code === "CREDITS_EXHAUSTED");
          if (e instanceof ApiError && repairDetails?.repair === true && !topUp && e.code !== "QUOTE_REQUIRED" && e.code !== "PREVIEW_CHANGED") {
            markMaybeSaved(false);
            setRepair(false);
            setDescribeAgain(true);
            setPhase("held");
            setHeldNote(`${consoleSentence(e.message) ?? "This offer can't be finished."} Nothing was charged. Describe it again to make a new one.`);
            setError(null);
            return;
          }
          if (e instanceof ApiError && e.code === "PREVIEW_CHANGED" && repairDetails?.repair === true) {
            markMaybeSaved(false);
            setRepair(false);
            setDescribeAgain(true);
            setPhase("held");
            setHeldNote("The numbers changed since you confirmed, so nothing was charged. Describe it again to see the new offer.");
            setError(null);
            return;
          }
          // a repair of an old session that has no stored price: the priced Approve from the answer if it carries one, otherwise the session is described again
          if (repair && e instanceof ApiError && e.code === "QUOTE_REQUIRED") {
            markMaybeSaved(false);
            setRepair(false);
            const priced0 = previewFromError(e) ?? (() => {
              const d = e.details as { preview?: ComposePreview; refine?: ComposeRefine } | undefined;
              return d?.preview ? { preview: d.preview, refine: d.refine ?? refine } : null;
            })();
            setPhase(priced0 ? null : "held");
            if (priced0) {
              onChanged(priced0.preview, priced0.refine);
              setError("The price needs confirming again.");
            } else {
              onChanged(preview, refine);
              setDescribeAgain(true);
              setHeldNote("This offer has no confirmed price, so it can't be finished. Describe it again to see the price.");
              setError(null);
            }
            return;
          }
          // a retry stays on the free retry card: no new quote, no priced preview; its error is shown
          if (retrying) {
            // the clashes or numbers moved: the card takes the current preview (so the next Try again sends the current ids) and stays on retry
            const moved = previewFromError(e);
            if (moved && moved.preview.sessionId === preview.sessionId) {
              onChanged(moved.preview, moved.refine);
              onSaved();
            }
            setError(composeFailure(e));
            return;
          }
          // the price was lapsed or not honoured: nothing was charged, so ask for a fresh price (no change of the offer is used) and say so once it is here
          if (quoteNotHonoured(e)) {
            setError(null);
            const said = quoteNotHonouredSentence(e);
            onRequote((ok) => setError(ok ? said : null));
            return;
          }
          // over budget at approval: the raise buttons, from the api's figures. Nothing was saved or charged.
          const short = overBudgetFromError(e);
          if (short) setOver({ on: preview, budget: short, message: composeFailure(e) });
          // a warning the preview did not carry is shown on it, so it can be ticked
          const unshown = e instanceof ApiError ? (e.details as { marginWarning?: ComposePreview["marginWarning"] } | undefined)?.marginWarning : undefined;
          if (unshown && !warned) onChanged({ ...preview, marginWarning: unshown }, refine);
          // the numbers or the clashes changed: show the new preview, nothing was saved or charged
          const changed = previewFromError(e);
          if (changed) onChanged(changed.preview, changed.refine);
          // over budget is said by the panel alone
          if (!short) setError(composeFailure(e));
        },
      },
    );
  };

  // ★OWNER OR ADMIN only ticks, raises, changes a limit or approves (the api checks again)
  const needsTick = warned && !ticked && (phase === null || repair);
  const stale = unsure && phase === null;
  const locked = busy || pending || phase !== null;
  const why = !access.canDecide ? ASK_OWNER_APPROVE : overBudget ? "Raise the budget first." : stale ? "Check the offer again first." : needsTick ? "Tick the box above to go on." : startsOn ? `It starts ${startsOn}. You can stop it any time.` : "It goes live in your store. You can stop it any time.";
  const more = (preview.conditions?.length ?? 0) > 0 || (notes?.length ?? 0) > 0 || termsRows(preview) !== null || said.where.length > 0;

  return (
    <article ref={cardRef} tabIndex={-1} data-slot="composer-preview" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-display text-lg font-semibold wrap-break-word">{preview.title}</h2>
        <span className="text-micro text-muted-foreground">preview · nothing is live</span>
        <p className="w-full text-sm text-muted-foreground" data-slot="composer-what">{said.what}</p>
        {startsOn && <p className="w-full text-sm font-semibold" data-slot="composer-starts">Starts {startsOn}.</p>}
        {!preview.terms?.whenSentence && said.window && <p className="w-full text-sm text-muted-foreground">{said.window}</p>}
      </header>

      <KeyFigures preview={preview} overBudget={overBudget !== null} later={startsOn !== null} />
      <MarginWarnings preview={preview} canApprove={access.canDecide} ticked={ticked} disabled={pending || (phase !== null && !repair)} onTick={(v) => setTickedOn(v ? preview : null)} />
      {overBudget && <OverBudgetPanel figures={overBudget.budget} message={overBudget.message} currency={previewCurrency(preview)} canRaise={overBudget.budget.canRaise && access.canDecide} busy={locked} onRaise={(minor) => { setError(null); onRefine({}, minor); }} />}
      {raiseTo !== undefined && !overBudget && (
        <p role="status" data-slot="composer-raised" className="rounded-md bg-success/12 px-3 py-2 text-sm"><b>Your offer budget will be {money(preview.spend?.budgetTotalMinor ?? raiseTo, previewCurrency(preview), { decimals: true })}</b> once you approve this offer.</p>
      )}

      {/* on a narrow card each product is stacked (name and margin, then the three amounts): no column is ever off the side. The roles keep it a table to a screen reader */}
      <div className="@container overflow-x-auto">
        <table role="table" className="w-full text-sm @max-xl:block" data-slot="composer-margins">
          <caption className="sr-only">Price and margin with the offer, for each product</caption>
          <thead role="rowgroup" className="@max-xl:sr-only">
            <tr role="row" className="text-left text-micro text-muted-foreground">
              <th role="columnheader" className="py-1 pr-3 font-normal">Product</th>
              <th role="columnheader" className="py-1 pr-3 text-right font-normal">Price</th>
              <th role="columnheader" className="py-1 pr-3 text-right font-normal">With the offer</th>
              {keepColumn && <th role="columnheader" className="py-1 pr-3 text-right font-normal">You keep on each</th>}
              <th role="columnheader" className="py-1 text-right font-normal">Margin</th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="@max-xl:block">
            {preview.products.map((p) => {
              const line = preview.marginWarning?.products.find((w) => w.productId === p.id);
              // a warning line's figure is shown when the table has none: it is the worst over the costs that are known
              const margin = p.marginAfterPct ?? line?.marginPct ?? null;
              const loss = (margin !== null && margin < 0) || (p.keepMinor ?? line?.keepMinor ?? 0) < 0;
              return (
                <tr key={p.id} role="row" className="border-t @max-xl:grid @max-xl:grid-cols-3 @max-xl:gap-x-2 @max-xl:py-1.5">
                  <td role="cell" className="py-1 pr-3 @max-xl:col-span-2 @max-xl:font-semibold">{p.title}</td>
                  <td role="cell" className="py-1 pr-3 text-right tabular-nums @max-xl:row-start-2 @max-xl:text-left">{stacked("Price")}<span className="whitespace-nowrap">{unbroken(money(p.priceMinor, p.currency, { decimals: true }))}</span></td>
                  <td role="cell" className="py-1 pr-3 text-right tabular-nums @max-xl:row-start-2 @max-xl:text-left">{stacked("With the offer")}{p.finalPriceMinor === null ? "Depends on the basket" : <span className="whitespace-nowrap">{unbroken(money(p.finalPriceMinor, p.currency, { decimals: true }))}</span>}</td>
                  {keepColumn && (
                    <td role="cell" className="py-1 pr-3 text-right tabular-nums @max-xl:row-start-2 @max-xl:text-left">
                      {stacked("You keep on each")}{typeof p.keepMinor === "number" ? <span className="whitespace-nowrap">{unbroken(money(p.keepMinor, p.currency, { decimals: true }))}</span> : "Not known"}
                      {/* ★the keep and the margin are this option's, not the one whose price the row shows */}
                      {p.keepOption && <span className="block text-micro text-muted-foreground">{p.keepOption.title ?? "Another option"}: sells for {money(p.keepOption.finalPriceMinor, p.currency, { decimals: true })} with the offer</span>}
                    </td>
                  )}
                  <td role="cell" className="py-1 text-right tabular-nums @max-xl:col-start-3 @max-xl:row-start-1">
                    {margin === null ? <span className="rounded-full bg-muted px-2 py-0.5 text-micro">{line ? "No cost" : "Not known"}</span> : <span className={`rounded-full px-2 py-0.5 text-micro ${loss ? "bg-destructive/12 text-destructive-on-tint" : line ? "bg-warning/15 text-warning-on-tint" : "bg-success/15 text-success-on-tint"}`}>{margin}%</span>}
                    {line?.costMissing && <span className="block text-micro text-warning-on-tint">a cost is missing</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {preview.dropped.length > 0 && (
        <details className="text-sm">
          <summary>{preview.dropped.length} {preview.dropped.length === 1 ? "product" : "products"} left out</summary>
          <ul className="list-disc pl-5">{preview.dropped.map((d) => <li key={d.id}><b>{d.title}</b>: {d.detail}</li>)}</ul>
        </details>
      )}

      <LimitRows preview={preview} refine={refine} canChange={access.canDecide} busy={locked} overBudget={overBudget !== null} onRefine={(i) => { setError(null); onRefine(i); }} />

      <div data-slot="composer-clashes" className="flex flex-wrap items-start gap-2 border-t pt-3 text-sm">
        <div className="min-w-0 flex-1">
          <b>Your other discounts</b>
          {conflicts?.state === "checked" && conflicts.items.length === 0 && <p className="text-micro text-muted-foreground">None of them overlap this offer.</p>}
          {conflicts?.state === "checked" && conflicts.items.length > 0 && (
            <ul className="list-disc pl-5">
              {conflicts.items.map((i) => <li key={i.id}>{conflictLine(i, endsOn)}</li>)}
              {conflicts.more ? <li>And {conflicts.more} more.</li> : null}
            </ul>
          )}
          {(!conflicts || conflicts.state === "not_checked") && <p className="text-micro text-muted-foreground">We could not read your store&apos;s discounts just now, so overlaps are not checked.</p>}
        </div>
        {conflicts?.state === "checked" && conflicts.items.length === 0 && <span className="rounded-full bg-success/15 px-2 py-0.5 text-micro text-success-on-tint">No clash</span>}
      </div>

      {more && (
        <details className="text-sm" data-slot="composer-more">
          <summary>What this offer covers</summary>
          <div className="mt-2 flex flex-col gap-2">
            <OfferCovers preview={preview} />
            {preview.conditions && preview.conditions.length > 0 && <ul className="list-disc pl-5">{preview.conditions.map((c) => <li key={c}>{c}</li>)}</ul>}
            {notes && notes.length > 0 && <ul className="list-disc pl-5">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
            {said.where.length > 0 && (
              <div data-slot="composer-where">
                <b>Where shoppers see it</b>
                <ul className="list-disc pl-5">{said.where.map((w) => <li key={w}>{w}</li>)}</ul>
              </div>
            )}
          </div>
        </details>
      )}

      {error && <p role="alert" className="text-sm text-destructive-on-tint">{error}</p>}
      {stale && (
        <p role="status" data-slot="composer-unsure" className="flex flex-wrap items-center gap-2 text-sm">
          <span>Your last change may have been saved, so this may not be the offer as it stands.</span>
          <Button size="sm" variant="outline" onClick={() => { setError(null); onRequote(); }} disabled={requoting || busy || pending}>{requoting ? "Checking…" : "Check the offer again"}</Button>
        </p>
      )}
      {lapsed && !maybeSaved && phase === null && (
        <p role="status" data-slot="composer-lapsed" className="flex flex-wrap items-center gap-2 text-sm">
          <span>The price shown has lapsed. Get a fresh one before you approve. It is free and does not use up a change.</span>
          <Button size="sm" variant="outline" onClick={() => { setError(null); onRequote(); }} disabled={requoting || busy || pending}>{requoting ? "Updating…" : "Get a fresh price"}</Button>
        </p>
      )}
      {shownPhase === "setup" && <p role="status" data-slot="composer-setting-up" className="flex flex-wrap items-center gap-2 text-sm">{closingNote !== null ? <>{closingNote}{!watching && " Check Offers › Ended later."}</> : <>Setting up in Shopify… {" "}{watching ? "This shows as live once Shopify confirms it." : "Check Offers › Running in a minute."}</>}<Link href={`/dashboard/commerce/offers?tab=${closingNote !== null ? "ended" : "running"}`} className="underline underline-offset-2">{closingNote !== null ? "Ended" : "Running"}</Link><Button size="sm" variant="outline" onClick={onClosed}>Close</Button></p>}
      {shownPhase === "failed" && (
        <p role="alert" data-slot="composer-setup-failed" className="flex flex-wrap items-center gap-2 text-sm text-destructive-on-tint">
          <span>{failedNote.text ?? "Shopify could not set this offer up."} Nothing more is charged.{failedNote.ended && <> Open Ended to see it. <Link href="/dashboard/commerce/offers?tab=ended" className="underline underline-offset-2">Ended</Link></>}</span>
          <Button size="sm" variant="outline" onClick={onClosed}>Close</Button>
        </p>
      )}
      {(shownPhase === "retry" || shownPhase === "held") && rowStatus === "pending" && !starting && rowId && access.canDecide && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" data-slot="composer-discard">
          <Button size="sm" variant="ghost" disabled={dismiss.isPending || pending} onClick={() => setDiscarding(true)}>Discard this offer</Button>
          {paid && <span>Your Peaks for this offer are not returned.</span>}
        </p>
      )}
      {shownPhase === "held" && (
        <p data-slot="composer-held" role="status" className="flex flex-wrap items-center gap-2 text-sm">
          <span>{heldNote ?? "Check Offers › Running to see where this offer stands."} <Link href="/dashboard/commerce/offers?tab=running" className="underline underline-offset-2">Running</Link></span>
          {retryingByApi && <span>We try again every hour by ourselves.</span>}
          {unknown && <Button size="sm" variant="outline" disabled={requoting || busy || pending} onClick={() => { setError(null); onRequote(); }}>{requoting ? "Checking…" : "Check again"}</Button>}
          <Button size="sm" variant="outline" onClick={onClosed}>{describeAgain ? "Describe another offer" : "Close"}</Button>
          {/* a session that is still open (nothing saved) can also be thrown away */}
          {!saved && <Button size="sm" variant="ghost" onClick={onStartAgain}>Start again</Button>}
        </p>
      )}
      {shownPhase !== "setup" && shownPhase !== "failed" && shownPhase !== "held" && shownPhase !== "retry" && (price.available === false || priceDown !== null) && <p role="status" data-slot="composer-unpriced" className="flex flex-wrap items-center gap-2 text-sm"><span>{priceDown ?? PRICE_DOWN}</span><Button size="sm" variant="outline" disabled={requoting || busy || pending} onClick={() => { setError(null); onRequote((ok) => { if (ok) setPriceDown(null); }); }}>{requoting ? "Updating…" : "Get a fresh price"}</Button></p>}
      {shownPhase !== "setup" && shownPhase !== "failed" && shownPhase !== "held" && (
        <div className="flex flex-wrap items-center gap-2">
          {shownPhase === "retry" ? (
            <>
              <Button disabled={!access.canDecide || needsTick || pending || busy || cool || dismiss.isPending} onClick={go}>{pending ? (repair ? "Approving…" : "Trying…") : repair ? "Approve to finish" : "Try again"}</Button>
              <Button variant="outline" onClick={onClosed} disabled={pending || dismiss.isPending}>Close</Button>
              <Link href="/dashboard/commerce/offers?tab=waiting" className="text-sm underline underline-offset-2">Ideas waiting</Link>
              <span data-slot="composer-paid" className="text-sm text-muted-foreground">{repair ? `Your earlier press didn't finish. Approve to finish it at the price you confirmed. ${paid || maybeSaved ? "It costs no extra Peaks." : "The confirmed price is charged once."}` : paid ? "No extra Peaks — you already paid for this offer." : "Trying again costs no Peaks."}</span>
            </>
          ) : (
            maybeSaved && priced ? (
              <Button ref={approveRef} disabled={!access.canDecide || needsTick || stale || overBudget !== null || cool} aria-disabled={pending || busy || undefined} className="aria-disabled:opacity-50" onClick={() => { if (!pending && !busy) setConfirming(true); }}>
                {pending ? "Approving…" : "Approve and start"}
                {!pending && <span className="font-normal opacity-75" data-slot="price">{priceLabel(price.peaks!)}{price.peaks! > 0 && ` ${EARLIER_PRESS}`}</span>}
              </Button>
            ) : (
                        <PriceButton ref={approveRef} price={priced ? price.peaks! : undefined} disabled={!access.canDecide || needsTick || stale || overBudget !== null || !priced || (lapsed && !maybeSaved) || cool} aria-disabled={pending || busy || undefined} className="aria-disabled:opacity-50" title={!access.canDecide ? DECIDER_REASON : !priced ? "There is no price for this just now, so it can't be approved." : undefined} onClick={() => { if (!pending && !busy) setConfirming(true); }}>
                {pending ? "Approving…" : "Approve and start"}
              </PriceButton>
            )
          )}
          {shownPhase === null && <Button variant="outline" onClick={onStartAgain} disabled={busy || pending}>Start again</Button>}
          {shownPhase === null && <span className="text-micro text-muted-foreground" data-slot="composer-why">{why}</span>}
        </div>
      )}
      <ConfirmAction
        open={discarding}
        onOpenChange={setDiscarding}
        title="Discard this offer?"
        what={`The saved offer is declined and nothing is set up in your store.${paid ? " Your Peaks for this offer are not returned." : ""}`}
        confirmLabel="Discard offer"
        destructive
        pending={dismiss.isPending}
        onConfirm={() => rowId && dismiss.mutate({ id: rowId }, { onSuccess: () => { setDiscarding(false); toast.success(paid ? "Offer discarded. Your Peaks for it are not returned." : "Offer discarded."); onClosed(); }, onError: (e) => { setDiscarding(false); setError(e instanceof ApiError && !!e.code && e.code !== "PARSE_ERROR" && e.status >= 400 && e.status < 500 ? "This offer could not be discarded, and nothing was changed." : "We couldn't confirm the discard. Check Ideas waiting."); } })}
      />
      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title="Approve this offer?"
        what={`${said.what}${said.cap ? ` ${said.cap}` : ""} It goes to your store as a discount once it is set up.`}
        where="On your Shopify store"
        stops={preview.window.read ?? "It ends on its own date, or when you stop it in Running."}
        cost={priced ? (maybeSaved && price.peaks! > 0 ? `${priceLabel(price.peaks!).replace("· ", "")} ${EARLIER_PRESS}` : price.peaks!) : undefined}
        confirmLabel="Approve and start"
        onConfirm={go}
        pending={pending}
        onCloseFocus={focusBack}
      />
    </article>
  );
}

/** SO6: "What this offer covers": products, customers, how it applies, when, and what it costs you, in the api's own sentences. Nothing when the api sent no terms. */
function OfferCovers({ preview }: { preview: ComposePreview }) {
  const rows = termsRows(preview);
  if (!rows) return null;
  return (
    <section data-slot="composer-covers" aria-label="What this offer covers" className="rounded-md bg-muted/40 px-3 py-2 text-sm">
      <dl className="mt-1 grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1">
        {rows.map((r) => (
          <div key={r.key} className="contents">
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd>{r.lines.map((l, i) => <p key={`${r.key}-${i}`}>{l}</p>)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
