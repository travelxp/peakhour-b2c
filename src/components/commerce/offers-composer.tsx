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
import { useComposeAbandon, useComposeApprove, useComposeBlockers, useComposeRefine, useComposeRequote, useComposeTurn, useCurrentBusinessId, useDismissOfferIdea, useOffers, useOffersWhileSettingUp } from "@/hooks/use-commerce-offers";
import { useOfferDate } from "@/components/commerce/offers-running";
import { useOffersEngine } from "@/hooks/use-offers-engine";
import { ApiError, api, newActionKey, whileKeepalive } from "@/lib/api";
import { offerPaths } from "@/lib/api/commerce-offers";
import { useActiveStore } from "@/providers/active-store-provider";
import { useAuth } from "@/providers/auth-provider";
import { DECIDER_REASON } from "@/lib/commerce-decide";
import { scopeEpoch } from "@/lib/plan-stash";
import { NOT_SET_UP_HEAD, alreadyPaid, blockersFailure, consoleSentence, lostReply, possiblySaved, savedRow, composeFailure, conflictLine, offerSentences, previewFromError, quoteLapsed, startedPending, termsRows, quoteNotHonoured, quoteNotHonouredSentence, seenConflictIds, type ComposeAnswer, type ComposeApproved, type ComposePreview, type ComposeRefine } from "@/lib/api/commerce-offers-compose";

export const COMPOSER_INTRO = "Say what to discount, by how much and for how long. For example: 20% off winter coats this weekend, keep a 25% margin.";
export const COMPOSER_FREE_LINE = "Showing you the offer is free. You pay only when you approve it, and the price is shown first.";

/** Offers › Describe your own: type an offer, see it checked against your margin and your store's other discounts, then approve it. */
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

export function OfferComposer() {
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
  return <ComposerBody key={`${business?._id ?? "none"}:${store.merchantId ?? "none"}`} business={business?._id ?? null} />;
}

function ComposerBody({ business }: { business: string | null }) {
  // the business the page is on now, read from the auth cache when asked (the layout may have unmounted this card on a loading screen, so no effect of a parent can be relied on)
  const currentBusiness = useCurrentBusinessId();
  // a scope change (a business switch) moves the cookie before ["me"] refreshes: one that began since this card mounted also forbids the close
  const [mountEpoch] = useState(() => scopeEpoch());
  const turn = useComposeTurn();
  const refine = useComposeRefine();
  const requote = useComposeRequote();
  const abandon = useComposeAbandon();
  const access = useCommerceAccess();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<ComposeAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  // an approved session is never offered "Start again" and is never abandoned
  const [sessionSaved, setSessionSaved] = useState(false);
  // a requote or a refine was answered SESSION_CLOSED: the lost press had approved the session, so the card moves to its saved state
  const [closed, setClosed] = useState<{ sid: string; n: number; rec: string | null; mode: "row" | "repair" | "unknown" | "terminal" }>({ sid: "", n: 0, rec: null, mode: "row" });
  const [cardPending, setCardPending] = useState(false);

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
  // known-saved is forgotten on any preview answer for this session, whether a requote (with or without reopen) or a refine: a preview means no saved row exists; never before one
  const forgetKnownSaved = () => {
    knownSavedRef.current = false;
  };
  const reopenSession = (sid: string) => {
    // reached after QUOTE_REQUIRED, QUOTE_EXPIRED or PRICE_UNAVAILABLE on a retry: no row exists, so nothing is possibly saved any more
    maybeSavedRef.current = false;
    openId.current = sid;
    setSessionSaved(false);
  };
  const open = (a: ComposeAnswer | null) => {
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
    setClosed((c) => ({ sid, n: c.n + 1, rec, mode }));
    setError(null);
    return true;
  };
  useEffect(() => {
    mounted.current = true;
    const path = abandonPath;
    // leaving the page: the browser is asked to finish the close even as the tab goes (keepalive)
    const onHide = () => {
      if (openId.current && !holdsSession() && currentBusiness() === business && scopeEpoch() === mountEpoch) void whileKeepalive(() => api.post(path, { sessionId: openId.current })).catch(() => undefined);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      mounted.current = false;
      // after a business switch the close would go to the other business: left to the stale sweep
      if (openId.current && !holdsSession() && currentBusiness() === business && scopeEpoch() === mountEpoch) abandonRef.current({ sessionId: openId.current });
    };
  }, [abandonPath, business, currentBusiness, mountEpoch]);

  const engineCard = useOffersEngine().data !== undefined;
  const busyAny = turn.isPending || refine.isPending || requote.isPending || cardPending;
  const locked = !access.canAct;
  const run = (input: { sessionId?: string; text?: string; pick?: string }) => {
    setError(null);
    const sid = input.sessionId;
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
        open(a);
        if (a.kind === "ask") setText("");
      },
      (e) => {
        if (!mounted.current) return;
        // a follow-up turn on a session that was closed: only an open preview card can show the saved states
        if (sid !== undefined && answer?.kind === "preview" && sessionClosedFor(sid, e)) return;
        setError(composeFailure(e));
      },
    );
  };
  // every sentence (and answer to a question) that fed the offer on screen: closing clears the box only while it still holds one of them, never a new one typed since
  const fedTexts = useRef<Set<string>>(new Set());
  const clearIfSame = () => setText((t) => (fedTexts.current.has(t.trim()) ? "" : t));
  const start = () => {
    // a saved (approved) session is never abandoned: the merchant closes its card first
    if (text.trim() === "" || sessionSaved) return;
    // a fresh offer starts its own list; an answer to a question adds to the open one
    if (!(answer && answer.kind === "ask")) fedTexts.current = new Set();
    fedTexts.current.add(text.trim());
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
  const reset = () => {
    if (answer && !holdsSession()) abandon.mutate({ sessionId: answer.sessionId });
    open(null);
    setText("");
    setError(null);
  };

  return (
    <section data-slot="composer" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="offer-sentence" className="text-sm font-semibold">{answer?.kind === "ask" ? answer.ask : "Describe your own offer"}</label>
        <Textarea id="offer-sentence" value={text} rows={3} maxLength={600} disabled={locked || turn.isPending} placeholder={COMPOSER_INTRO} onChange={(e) => setText(e.target.value)} />
        <p className="text-micro text-muted-foreground">{locked ? "Only an editor, admin or owner can describe an offer." : COMPOSER_FREE_LINE}</p>
        <div className="flex flex-wrap gap-1.5">
          <PriceButton price={0} disabled={locked || text.trim() === "" || busyAny || sessionSaved} onClick={start}>{turn.isPending ? "Reading…" : answer?.kind === "ask" ? "Send" : "Show me the offer"}</PriceButton>
          {answer && !sessionSaved && <Button variant="ghost" onClick={reset} disabled={busyAny}>Start again</Button>}
        </div>
        {sessionSaved && <p className="text-micro text-muted-foreground" data-slot="composer-close-hint">Close the offer card below to describe a new one.</p>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive-on-tint">{error}</p>}
      {answer?.kind === "choose" && (
        <div role="group" aria-label={answer.message} className="flex flex-col gap-1.5 text-sm">
          <b>{answer.message}</b>
          <div className="flex flex-wrap gap-1.5">
            {answer.choose.map((o) => (
              <Button key={o.id} variant="outline" title={o.detail} disabled={turn.isPending} onClick={() => run({ sessionId: answer.sessionId, pick: o.id })}>{o.label}</Button>
            ))}
          </div>
        </div>
      )}
      {answer?.kind === "refused" && (
        <div role="status" data-slot="composer-refused" className="flex flex-col gap-1 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
          <p>{answer.message}</p>
          {answer.canSetOwnBudget && (answer.canEditOwnBudget === false
            ? <p>Ask the store owner or an admin to set an offer budget.</p>
            : engineCard ? <p><a href="#offers-engine" className="underline underline-offset-2">Set your own offer budget</a></p> : null)}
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
          onRequote={(done, reopen) => {
            setError(null);
            const sid = answer.sessionId;
            // a retry that was refused for want of a price saved and charged nothing: the session opens again as a priced preview
            if (reopen) {
              reopenSession(sid);
            }
            requote.mutate({ sessionId: sid }, {
              onSuccess: (a) => {
                if (openId.current !== sid) return;
                // any preview answer for this session proves it is not a saved row
                if (a.kind === "preview") forgetKnownSaved();
                open(a.kind === "preview" && answer.notes ? { ...a, notes: answer.notes } : a);
                done?.(a.kind === "preview");
              },
              onError: (e) => {
                done?.(false);
                if (!sessionClosedFor(sid, e)) setError(composeFailure(e));
              },
            });
          }}
          onRefine={(input) => {
            setError(null);
            const sid = answer.sessionId;
            refine.mutate({ sessionId: sid, ...input }, { onSuccess: (a) => { if (openId.current === sid) { if (a.kind === "preview") forgetKnownSaved(); open(a); } }, onError: (e) => { if (!sessionClosedFor(sid, e)) setError(composeFailure(e)); } });
          }}
          onChanged={(p, r) => open({ kind: "preview", sessionId: p.sessionId, preview: p, refine: r, ...(answer.notes ? { notes: answer.notes } : {}) })}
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

function PreviewCard({ preview, refine, notes, busy, requoting, onRequote, onRefine, onChanged, onDone, onClosed, onSaved, onPending, onMaybeSaved, sessionClosed, closedRowId, closedMode }: { preview: ComposePreview; refine: ComposeRefine; notes?: string[] | undefined; busy: boolean; requoting: boolean; onRequote: (done?: (ok: boolean) => void, reopen?: boolean) => void; onRefine: (i: { depthPercent?: number; durationHours?: number; excludeProductIds?: string[]; restoreProductIds?: string[] }) => void; onChanged: (p: ComposePreview, r: ComposeRefine) => void; onDone: () => void; onClosed: () => void; onSaved: () => void; onPending: (b: boolean) => void; onMaybeSaved: (m: boolean) => void; sessionClosed: number; closedRowId?: string | null; closedMode?: "row" | "repair" | "unknown" | "terminal" }) {
  const money = useCommerceMoney();
  const access = useCommerceAccess();
  const approve = useComposeApprove();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // SO6: where the one press left the offer. `retry`: a saved row that did not start (a retry never charges). `setup`: started, Shopify still creating it. `failed`: Shopify could not set it up. `held`: nothing more to do here, the api's words and Close.
  const [phase, setPhase] = useState<null | "retry" | "setup" | "failed" | "held">(null);
  const [retryingByApi, setRetrying] = useState(false);
  // the held card's reason: a status line, not an error
  const [heldNote, setHeldNote] = useState<string | null>(null);
  // the polled failed offer's own reason, and whether we are closing it
  const [failedNote, setFailedNote] = useState<{ text: string | null; ended: boolean }>({ text: null, ended: true });
  // after a free retry was refused for want of a price and the session was priced again, the merchant is told the earlier press saved nothing
  const [earlier, setEarlier] = useState(false);
  // the session was closed with no row (composed and repairable): Approve sends no price and the api finishes the offer at the price the merchant confirmed
  const [repair, setRepair] = useState(false);
  // the session was closed but its row could not be read: saved, where it stands is unknown
  const [unknown, setUnknown] = useState(false);
  // a repair whose numbers changed: nothing was charged and the session stays closed, so only a new description is offered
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
  const price = preview.price;
  // the api marks an unpriceable preview `available: false`; a 503 PRICE_UNAVAILABLE on approve marks the card the same way until the offer changes
  const [priceDown, setPriceDown] = useState<string | null>(null);
  useEffect(() => {
    setPriceDown(null);
  }, [preview]);
  const priced = price.available !== false && priceDown === null && typeof price.peaks === "number";
  const floor = preview.limits?.lowestMarginPct;
  const conflicts = preview.shopifyConflicts;
  const said = offerSentences(preview);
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
  // a press in flight: a second click in the same tick must not send a second request
  const inFlight = useRef(false);
  const go = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setEarlier(false);
    setError(null);
    // What is sent: a retry of a row we KNOW exists (rowId or paid) sends the shown token (the api ignores it for a saved row, which is resumed WITHOUT runChargedTask and can never charge) and ignores `lapsed`.
    // A retry with no known row sends NO token: if the session has no row the api answers QUOTE_REQUIRED, the card is priced again and the merchant sees the priced Approve before anything is charged, so "Trying again costs no Peaks." stays true.
    const retrying = phase === "retry";
    if (!pressKey.current) pressKey.current = newActionKey();
    const key = pressKey.current;
    approve.mutate(
      { sessionId: preview.sessionId, quoteToken: retrying && (repair || !(rowId || paid)) ? null : price.token, quotedPeaks: retrying ? undefined : (price.peaks ?? undefined), seenConflictIds: seenConflictIds(conflicts), actionKey: key },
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
          if (e instanceof ApiError && e.code === "PRICE_UNAVAILABLE" && retrying) {
            // nothing was saved: back to the priced preview and price it again; if that is unpriced too, the unpriced card with Get a fresh price shows
            setPhase(null);
            setRowId(null);
            setRowStatus(null);
            setPaid(false);
            setStarting(false);
            setHeldNote(null);
            setRetrying(false);
            // priced down like the first press: if the fresh price cannot be had either, Approve stays off with the unpriced line
            setPriceDown(e.message || PRICE_DOWN);
            setError(null);
            onRequote((ok) => { if (ok) { setPriceDown(null); setEarlier(true); } }, true);
            return;
          }
          if (e instanceof ApiError && e.code === "PRICE_UNAVAILABLE") {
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
            if (quoteNotHonoured(e) || ["QUOTE_REQUIRED", "QUOTE_EXPIRED"].includes(e instanceof ApiError ? e.code : "")) {
              // an api quote error means no row was written and nothing was charged: back to the priced preview with a fresh quote
              setPhase(null);
              setRowId(null);
              setRowStatus(null);
              setPaid(false);
              setStarting(false);
              setHeldNote(null);
              setRetrying(false);
              setError("The price needs refreshing.");
              onRequote((ok) => { if (ok) { setError(null); setEarlier(true); } }, true);
              return;
            }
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
          // the numbers or the clashes changed: show the new preview, nothing was saved or charged
          const changed = previewFromError(e);
          if (changed) onChanged(changed.preview, changed.refine);
          setError(composeFailure(e));
        },
      },
    );
  };

  return (
    <article data-slot="composer-preview" className="flex flex-col gap-3 rounded-lg border px-4 py-3">
      <header>
        <h3 className="font-display text-[0.9375rem] font-semibold">{preview.title}</h3>
        <p className="text-sm text-muted-foreground">{preview.subtitle}</p>
        <p className="text-sm" data-slot="composer-what">{said.what}</p>
        {/* the window and the cap are said once: in the terms block when there is one */}
        {!preview.terms?.whenSentence && said.window && <p className="text-sm text-muted-foreground">{said.window}</p>}
        {/* the cap is said once: by the terms block when it has a sentence for it. The header adds only what that sentence lacks: where a derived cap came from (never the amount again), and "no cash limit" */}
        {termsRows(preview) && preview.terms?.discount?.capSentence && preview.capSource === "derived" && <p className="text-sm text-muted-foreground">I set the cash limit from your offer budget.</p>}
        {(!termsRows(preview) || !preview.terms?.discount?.capSentence || preview.capSource === "none") && said.cap && <p className="text-sm text-muted-foreground">{said.cap}</p>}
      </header>

      <OfferCovers preview={preview} />

      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-slot="composer-margins">
          <caption className="sr-only">Margin after the discount, for each product</caption>
          <thead>
            <tr className="text-left text-micro text-muted-foreground">
              <th className="py-1 pr-3 font-normal">Product</th>
              <th className="py-1 pr-3 font-normal">Price</th>
              <th className="py-1 pr-3 font-normal">You give away</th>
              <th className="py-1 font-normal">Margin after</th>
            </tr>
          </thead>
          <tbody>
            {preview.products.map((p) => (
              <tr key={p.id} className="border-t">
                <td className="py-1 pr-3">{p.title}</td>
                <td className="py-1 pr-3 tabular-nums">{money(p.priceMinor, p.currency, { decimals: true })}</td>
                <td className="py-1 pr-3 tabular-nums">{money(p.perUnitGivenAwayMinor, p.currency, { decimals: true })} each</td>
                <td className="py-1 tabular-nums">{p.marginAfterPct}%{typeof floor === "number" ? <span className="text-micro text-muted-foreground"> (your minimum {floor}%)</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {preview.dropped.length > 0 && (
        <details className="text-sm">
          <summary>{preview.dropped.length} {preview.dropped.length === 1 ? "product was" : "products were"} left out</summary>
          <ul className="list-disc pl-5">{preview.dropped.map((d) => <li key={d.id}><b>{d.title}</b>: {d.detail}</li>)}</ul>
        </details>
      )}
      {preview.conditions && preview.conditions.length > 0 && <ul className="list-disc pl-5 text-sm">{preview.conditions.map((c) => <li key={c}>{c}</li>)}</ul>}
      {notes && notes.length > 0 && <ul className="list-disc pl-5 text-sm">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}

      <div data-slot="composer-clashes" className="text-sm">
        <b>Your other discounts</b>
        {conflicts?.state === "checked" && conflicts.items.length === 0 && <p className="text-muted-foreground">None of your store&apos;s discounts overlap this offer.</p>}
        {conflicts?.state === "checked" && conflicts.items.length > 0 && (
          <ul className="list-disc pl-5">
            {conflicts.items.map((i) => <li key={i.id}>{conflictLine(i, endsOn)}</li>)}
            {conflicts.more ? <li>And {conflicts.more} more.</li> : null}
          </ul>
        )}
        {(!conflicts || conflicts.state === "not_checked") && <p className="text-muted-foreground">We could not read your store&apos;s discounts just now, so overlaps are not checked.</p>}
      </div>

      {said.where.length > 0 && (
        <details className="text-sm" data-slot="composer-where">
          <summary>Where shoppers see it</summary>
          <ul className="list-disc pl-5">{said.where.map((w) => <li key={w}>{w}</li>)}</ul>
        </details>
      )}

      <RefineControls refine={refine} preview={preview} busy={busy || pending || phase !== null} onRefine={(i) => { setError(null); onRefine(i); }} />

      {error && <p role="alert" className="text-sm text-destructive-on-tint">{error}</p>}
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
        </p>
      )}
      {earlier && shownPhase === null && price.available !== false && priceDown === null && <p role="status" data-slot="composer-earlier" className="text-sm">Your earlier press did not save this offer. Nothing was charged. Approve it at the price shown.</p>}
      {shownPhase !== "setup" && shownPhase !== "failed" && shownPhase !== "held" && shownPhase !== "retry" && (price.available === false || priceDown !== null) && <p role="status" data-slot="composer-unpriced" className="flex flex-wrap items-center gap-2 text-sm"><span>{priceDown ?? PRICE_DOWN}</span><Button size="sm" variant="outline" disabled={requoting || busy || pending} onClick={() => { setError(null); onRequote((ok) => { if (ok) setPriceDown(null); }); }}>{requoting ? "Updating…" : "Get a fresh price"}</Button></p>}
      {shownPhase !== "setup" && shownPhase !== "failed" && shownPhase !== "held" && (
        <div className="flex flex-wrap items-center gap-2">
          {shownPhase === "retry" ? (
            <>
              <Button disabled={!access.canDecide || pending || busy || cool || dismiss.isPending} onClick={go}>{pending ? (repair ? "Approving…" : "Trying…") : repair ? "Approve to finish" : "Try again"}</Button>
              <Button variant="outline" onClick={onClosed} disabled={pending || dismiss.isPending}>Close</Button>
              <Link href="/dashboard/commerce/offers?tab=waiting" className="text-sm underline underline-offset-2">Ideas waiting</Link>
              <span data-slot="composer-paid" className="text-sm text-muted-foreground">{repair ? `Your earlier press didn't finish. Approve to finish it at the price you confirmed. ${paid || maybeSaved ? "It costs no extra Peaks." : "The confirmed price is charged once."}` : paid ? "No extra Peaks — you already paid for this offer." : "Trying again costs no Peaks."}</span>
            </>
          ) : (
            maybeSaved && priced ? (
              <Button disabled={!access.canDecide || pending || busy || cool} onClick={() => setConfirming(true)}>
                {pending ? "Approving…" : "Approve offer"}
                {!pending && <span className="font-normal opacity-75" data-slot="price">{priceLabel(price.peaks!)}{price.peaks! > 0 && ` ${EARLIER_PRESS}`}</span>}
              </Button>
            ) : (
                        <PriceButton price={priced ? price.peaks! : undefined} disabled={!access.canDecide || !priced || (lapsed && !maybeSaved) || pending || busy || cool} title={!access.canDecide ? DECIDER_REASON : !priced ? "There is no price for this just now, so it can't be approved." : undefined} onClick={() => setConfirming(true)}>
                {pending ? "Approving…" : "Approve offer"}
              </PriceButton>
            )
          )}
          {!access.canDecide && <span className="text-micro text-muted-foreground">{DECIDER_REASON}</span>}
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
        confirmLabel="Approve offer"
        onConfirm={go}
        pending={pending}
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
      <b>What this offer covers</b>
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

/** Free edits: the discount, the length, and which products are in. Each is a fresh check, never a charge. */
function RefineControls({ refine, preview, busy, onRefine }: { refine: ComposeRefine; preview: ComposePreview; busy: boolean; onRefine: (i: { depthPercent?: number; durationHours?: number; excludeProductIds?: string[]; restoreProductIds?: string[] }) => void }) {
  const left = refine.editsLeft;
  return (
    <details data-slot="composer-refine" className="text-sm">
      <summary>Change this offer (free){left <= 3 ? ` · ${left} ${left === 1 ? "change" : "changes"} left` : ""}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Discount">
          <span>Discount</span>
          {refine.depth.options.map((d) => (
            <Button key={d} size="sm" variant={d === refine.depth.current ? "default" : "outline"} aria-pressed={d === refine.depth.current} disabled={busy || left <= 0} onClick={() => onRefine({ depthPercent: d })}>{d}%</Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Length">
          <span>Length</span>
          {refine.window.options.map((w) => (
            <Button key={w.hours} size="sm" variant={w.hours === preview.window.durationHours ? "default" : "outline"} aria-pressed={w.hours === preview.window.durationHours} disabled={busy || left <= 0} onClick={() => onRefine({ durationHours: w.hours })}>{w.label}</Button>
          ))}
        </div>
        <ul aria-label="Products" className="flex flex-col gap-1">
          {refine.products.map((p) => (
            <li key={p.id} className="flex items-center gap-2">
              <span className={p.included ? "" : "text-muted-foreground line-through"}>{p.title}</span>
              <Button size="sm" variant="ghost" disabled={busy || left <= 0} onClick={() => onRefine(p.included ? { excludeProductIds: [p.id] } : { restoreProductIds: [p.id] })}>{p.included ? "Take out" : "Put back"}</Button>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
