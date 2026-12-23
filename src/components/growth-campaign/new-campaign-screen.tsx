"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { Button } from "@ui-sdk/react/button";
import { Textarea } from "@ui-sdk/react/textarea";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { CHANNEL_WORDS, PLAN_GOALS, activeApps, applyWords, channelSharesFor, connectedChannels, draftPlan, focusChannelFrom, planUnclearQuestion, withFocusChannel, withMetaBoostPost, type PlanDraftAnswer, type PlanGoalKey, type PlanSuggestion } from "@/lib/api/campaign-plan";
import { PEAKS_ACTIONS } from "@/lib/api/peaks";
import { usePeaksQuote, quoteTokenFor } from "@/hooks/use-peaks-quote";
import { useAuth } from "@/providers/auth-provider";
import { driveAbilities } from "@/lib/drive/files-state";
import { TOKEN_LABEL, parseBrief, type BriefTokenKey } from "@/lib/campaign-brief";
import { applyChips, NO_CHIPS, sentenceWithWhere, type DraftChips } from "@/lib/campaign-chips";
import { DetailChips } from "./plan-pickers";
import { ActionButton, PillButton } from "./sdk-controls";
import { usePlanContext } from "./use-plan-context";
import { localDay, useCreatePlan, usePlanDraftFromData, usePlanDrafts, usePlanSuggestions, usePlanWords } from "./use-plan-drafts";
import { storeDraftBasis } from "./draft-basis";
import { boostPostFromParams, metaPostKind } from "@/lib/boost-link";
import { useMetaPostChoices } from "./meta-post-row";
import { useCampaignAudience } from "./new-campaign-audience";

/** Starters that fill the box and spend nothing. They are phrasings, not facts. */
export const STARTERS: ReadonlyArray<{ goal: PlanGoalKey; text: string; why: string }> = [
  { goal: "orders", text: "Sell my best-selling product", why: "Starts from what already sells in your store." },
  { goal: "leads", text: "Get companies to order for their teams", why: "Reaches people by job and company, and counts leads." },
  { goal: "win_back", text: "Bring back customers who have not ordered in a while", why: "Shows ads to people who bought before." },
  { goal: "boost_post", text: "Boost my best-performing post", why: "Puts money behind a post that is already working." },
];

const DETAIL_KEYS: BriefTokenKey[] = ["product", "who", "where", "when"];

/** The least a sentence can be for the api to read it (`zPlanWordsRequest`). Shorter, the plan is drafted from the goal alone, free. */
export const WORDS_MIN = 3;

/** The line shown when the draft could not read the store's data and used the standard one. Nothing was charged: drafting from data is free. */
/** The line when the business has no time zone, so the api could not work out today for its store: the draft is the standard one, and the person is told what to set. */
export const TIME_ZONE_DRAFT_LINE = "Your business has no time zone set, so Peakhour could not read your store's data for this draft. It uses the standard channel split. Set the time zone in your business settings, then draft again. Nothing was charged.";

export const STANDARD_DRAFT_LINE = "Peakhour could not read your store's data just now, so this draft uses the standard channel split. Nothing was charged.";

/** What a refused or failed draft says to the merchant; the sentence's own question is shown by the caller. */
export function draftErrorLine(err: unknown, fromWords = true): string {
  const code = err instanceof ApiError ? err.code : undefined;
  switch (code) {
    case "CREDITS_EXHAUSTED": return "You don't have enough Peaks for this. Nothing was drafted and nothing was charged.";
    case "FORBIDDEN": return !fromWords ? "Your role cannot draft a plan. Ask an owner or admin to change your role. Nothing was drafted." : "Drafting from your own words uses Peaks, so it takes an editor role. Ask an owner or admin to change your role.";
    case "PRICE_UNAVAILABLE": return "This has no price set just now, so nothing was drafted. You were not charged.";
    case "QUOTE_NOT_HONOURED": return "The price changed while you were looking. Check the new price, then try again. You were not charged.";
    case "TOO_MANY_PLANS": return err instanceof ApiError ? err.message : "You have too many plans waiting.";
    case "PLAN_WORDS_NOT_RELEASED": return "Describing a campaign in your own words is not available yet. You were not charged. Clear the box to draft from the goal alone.";
    case "VALIDATION_ERROR": return "That could not be read as a plan. Check the budget, then try again. You were not charged.";
    default: return "We could not draft the plan just now. Try again in a moment. If you were charged, it shows on your Peaks page.";
  }
}

/** The body of New campaign (the page supplies the frame, title and steps): the box is the only action; nothing spends until the plan is started. */
export function NewCampaignScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const focus = focusChannelFrom(params?.get("channel"));
  /** "Open in Growth" from a Facebook or Instagram post: the Boost a post goal with that post chosen. Cleared by the chip below; never spends. */
  const linkedPost = React.useMemo(() => boostPostFromParams((k) => params?.get(k)), [params]);
  const linkedId = linkedPost?.id;
  const [boostPost, setBoostPost] = React.useState(linkedPost);
  const { drafts: allDrafts, ready: draftsReady, isError: draftsError, refetch: refetchDrafts } = usePlanDrafts();
  const planCtx = usePlanContext();
  /** "Use in a campaign" from an audience page: `?audience=<id>` puts that set in the plan's Who sees it. The api uses it per channel. */
  const audience = useCampaignAudience(params?.getAll("audience") ?? [], planCtx.connections ? connectedChannels(planCtx.connections) : undefined);
  const create = useCreatePlan();
  const words = usePlanWords();
  const fromData = usePlanDraftFromData();
  const queryClient = useQueryClient();
  const { org, orgs } = useAuth();
  const canWords = driveAbilities(orgs?.find((o) => o._id === org?._id)?.role).canEdit;
  const [goal, setGoalState] = React.useState<PlanGoalKey>(focus === "linkedin" || linkedPost ? "boost_post" : "orders");
  /** Every way the goal changes: a post to boost goes with the Boost a post goal alone, so any other goal drops it. */
  const setGoal = React.useCallback((g: PlanGoalKey) => { setGoalState(g); if (g !== "boost_post") setBoostPost(null); }, []);
  // The same page opened again from another post's link (the URL changes, the page does not remount): follow the URL.
  const linkSeen = React.useRef(linkedId);
  React.useEffect(() => {
    if (linkSeen.current === linkedId) return;
    linkSeen.current = linkedId;
    setBoostPost(linkedPost);
    if (linkedPost) setGoalState("boost_post");
  }, [linkedId, linkedPost]);
  const [question, setQuestion] = React.useState<string | null>(null);
  const [failure, setFailure] = React.useState<string | null>(null);
  const [text, setText] = React.useState("");
  const [chips, setChips] = React.useState<DraftChips>(NO_CHIPS);
  /** The suggestion the person tapped: its key goes to the api so the draft keeps its products and its occasion's end date. Cleared when the goal changes. */
  const [picked, setPicked] = React.useState<PlanSuggestion | null>(null);
  /** True from the click to the end of the whole draft: a double click makes one draft, whatever each mutation reports in between. */
  const [drafting, setDrafting] = React.useState(false);
  /** The same guard before React re-renders: two clicks in one tick still make one draft. */
  const inFlight = React.useRef(false);
  const suggestions = usePlanSuggestions(planCtx.currency);
  const drafts = allDrafts;
  const peakhourDrafts = drafts.filter((p) => p.draftedBy);
  const myDrafts = drafts.filter((p) => !p.draftedBy);

  // The post's own words, from the Page or Instagram account saved for this business. A link's `label` is only a placeholder until these arrive, and is never saved.
  const kind = boostPost ? metaPostKind(boostPost.id) : null;
  const postChoices = useMetaPostChoices({ facebook: kind === "facebook", instagram: kind === "instagram" });
  const fetchedLabel = boostPost ? postChoices.items.find((i) => i.value === boostPost.id)?.label : undefined;
  const postLabel = fetchedLabel ?? (postChoices.isPending ? boostPost?.label : undefined);

  const tokens = React.useMemo(() => parseBrief(text), [text]);
  const sentence = text.trim();
  // A sentence is read by the api and priced; the goal alone is drafted here and is free. The price is the api's own quote, never a literal.
  const useWords = sentence.length >= WORDS_MIN && canWords;
  const price = usePeaksQuote(PEAKS_ACTIONS.planInWords, useWords);
  const busy = words.isPending || create.isPending || fromData.isPending || drafting;

  async function draft() {
    if (!planCtx.connections || !planCtx.currency || busy || inFlight.current) return;
    inFlight.current = true;
    setDrafting(true);
    setQuestion(null);
    setFailure(null);
    const now = new Date();
    const sentenceText = sentenceWithWhere(text, chips.whereText, !!parseBrief(text).where);
    const brief = { goal, text: sentenceText, budget: chips.budget, offer: chips.offerText.trim() || undefined };
    let read = false;
    try {
      let fields: Awaited<ReturnType<typeof words.mutateAsync>>["fields"] | undefined;
      if (useWords) {
        const r = await words.mutateAsync({ text: sentenceText.trim(), currency: planCtx.currency, connectedChannels: connectedChannels(planCtx.connections), ...quoteTokenFor(price) });
        // The goal the sentence gave decides which apps are recommended, so the draft is made from it.
        read = true;
        fields = r.fields;
      }
      const drafted = await draftFromData({ ...brief, goal: fields?.goal ?? goal, budget: fields?.budget ?? brief.budget, offer: fields?.offer ?? brief.offer }, now);
      let plan = fields ? applyWords(drafted.plan, fields) : drafted.plan;
      plan = withMetaBoostPost(applyChips(withFocusChannel(plan, focus, planCtx.connections), chips), boostPost);
      if (audience.id) plan = { ...plan, audienceIds: [audience.id] };
      // A split that no longer fits the apps now on (a tapped chip or a sentence changed them) is dropped, and the sentence that described it with it: the page never says "split by cost per result" over a split Start would not use.
      let basis = drafted.basis;
      if (plan.channelShares && !channelSharesFor(plan.channelShares, activeApps(plan))) {
        const { channelShares: _stale, ...rest } = plan;
        plan = rest;
        basis = { ...basis, split: "" };
      }
      const saved = await create.mutateAsync(plan);
      storeDraftBasis(saved.id, basis, drafted.suggestion?.fact);
      router.push(`/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(saved.id)}`);
    } catch (err) {
      const q = planUnclearQuestion(err);
      if (q) setQuestion(q);
      else if (read) {
        // The sentence was read (and charged once) but the plan could not be saved: say so, rather than the line for a refused read.
        setFailure(`Your sentence was read, but the plan could not be saved${err instanceof ApiError && err.code === "TOO_MANY_PLANS" ? `: ${err.message}` : ". Try again in a moment"}. The reading was charged once, and it shows on your Peaks page.`);
      } else {
        setFailure(draftErrorLine(err, useWords));
        if (err instanceof ApiError && err.code === "QUOTE_NOT_HONOURED") void queryClient.resetQueries({ queryKey: ["peaks-quote"] });
      }
    } finally {
      inFlight.current = false;
      setDrafting(false);
    }
  }

  /**
   * The free draft from the store's own data (sales, ad results, posts and occasions). When the api cannot give it, the standard draft is made here and the page says so: drafting never waits on a failed read.
   */
  async function draftFromData(brief: { goal: PlanGoalKey; text: string; budget?: number; offer?: string }, now: Date): Promise<PlanDraftAnswer> {
    const currency = planCtx.currency!;
    try {
      return await fromData.mutateAsync({
        goal: brief.goal,
        text: brief.text,
        currency,
        today: localDay(now),
        ...(brief.budget !== undefined ? { budget: brief.budget } : {}),
        ...(brief.offer ? { offer: brief.offer } : {}),
        ...(picked ? { suggestionKey: picked.key } : {}),
        // What the tapped suggestion chose goes with its key, so the draft is about those products and ends on that day.
        ...(picked?.productIds?.length ? { productIds: picked.productIds.slice(0, 50) } : {}),
        ...(picked?.endDate ? { startDate: localDay(now), endDate: picked.endDate } : {}),
        ...(focus ? { focusChannel: focus } : picked?.focusChannel ? { focusChannel: picked.focusChannel } : {}),
      });
    } catch (err) {
      const noZone = err instanceof ApiError && err.code === "TIME_ZONE_MISSING";
      let local = draftPlan(brief, { id: "new", now, currency, connections: planCtx.connections! });
      // The tapped suggestion still gives the draft its products and its occasion's end date, as the api's draft would.
      if (picked?.productIds?.length) local = { ...local, productIds: picked.productIds.slice(0, 50) };
      if (picked?.endDate && picked.endDate >= local.startDate) local = { ...local, endDate: picked.endDate };
      return { plan: local, basis: { split: noZone ? TIME_ZONE_DRAFT_LINE : STANDARD_DRAFT_LINE, budget: "", gaps: [] } };
    }
  }

  function pickSuggestion(sg: PlanSuggestion) {
    setGoal(sg.goal);
    setText(sg.text);
    setPicked(sg);
    toast.message("Added to the box. Nothing is spent until you start the campaign.");
  }

  function fillFrom(s: (typeof STARTERS)[number]) {
    setPicked(null);
    setGoal(s.goal);
    setText(s.text);
    toast.message("Added to the box. Nothing is spent until you start the campaign.");
  }

  return (
    <>
      <section aria-labelledby="prompt-q" className="space-y-4 rounded-lg border bg-card p-4">
        <h2 id="prompt-q" className="font-display text-base font-semibold">What do you want more of?</h2>
        {boostPost && goal === "boost_post" && (
          <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="boost-post-chosen">
            <span className="text-muted-foreground">Boosting your {kind === "facebook" ? "Facebook" : "Instagram"} post</span>
            {postLabel && <span className="rounded-md bg-brand-soft px-2 py-0.5 text-brand-ink">{postLabel}</span>}
            <Button aria-label="Pick the post later" onClick={() => setBoostPost(null)} className="rounded-md border px-2 py-0.5 text-xs outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">Pick the post later</Button>
          </p>
        )}
        {audience.node}
        {focus && !boostPost && <p className="text-sm text-muted-foreground">Starting from {CHANNEL_WORDS[focus]}. Pick a post to put money behind on the next step.</p>}
        <div role="group" aria-label="Goal" className="flex flex-wrap gap-2">
          {PLAN_GOALS.map((g) => (
            <PillButton key={g.key} aria-label={`Goal: ${g.label}`} pressed={goal === g.key} onPressedChange={() => { setGoal(g.key); setPicked(null); }}>{g.label}</PillButton>
          ))}
        </div>
        <Textarea aria-label="Describe the campaign" value={text} onValueChange={(v: string) => { setText(v); if (picked && v !== picked.text) setPicked(null); }} maxLength={600} rows={3} placeholder="For example: Sell Christmas hampers to companies in Kochi and Bengaluru before 20 Dec" className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
        {DETAIL_KEYS.some((k) => tokens[k]) && (
          <p className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
            <span className="text-muted-foreground">Peakhour understood</span>
            {DETAIL_KEYS.filter((k) => tokens[k]).map((k) => (
              <span key={k} className="rounded-md bg-brand-soft px-2 py-0.5 text-brand-ink">
                {tokens[k]} <small className="text-micro">{TOKEN_LABEL[k].toLowerCase()}</small>
              </span>
            ))}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Details</span>
          {DETAIL_KEYS.map((k) => (
            <span key={k} className={cn("rounded-full border px-2.5 py-0.5 text-sm", tokens[k] ? "border-brand/40 bg-brand-soft text-brand-ink" : "text-muted-foreground")}>
              {tokens[k] ? `Got it: ${TOKEN_LABEL[k].toLowerCase()}` : `${TOKEN_LABEL[k]}: Peakhour suggests`}
            </span>
          ))}
          <DetailChips chips={chips} onChange={setChips} currency={planCtx.currency} />
          <span className="text-sm text-muted-foreground">· anything left empty, Peakhour suggests</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t pt-3">
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">Peakhour recommends the channels, budget and ads. You choose on the next step.</p>
          <ActionButton price={useWords ? price.quote?.peaks : 0} onClick={() => void draft()} disabled={!planCtx.connections || !planCtx.currency || busy || audience.pending || (useWords && price.quote === undefined)} data-agent-confirm={useWords ? (price.quote ? `Reads your sentence and drafts a plan. Costs ${price.quote.peaks} Peaks.` : "Reads your sentence and drafts a plan. Uses Peaks.") : "Drafts a plan from your store's data and saves it. Nothing is spent until you start it."}>{busy ? "Drafting" : "Draft the plan"}</ActionButton>
        </div>
        {useWords && price.quote === undefined && !price.loading && price.unavailable && <p role="status" className="text-sm text-muted-foreground">The price could not be read just now, so nothing can be drafted from your words. Clear the box to draft from the goal alone, or try again in a moment.</p>}
        {question && <p role="status" className="rounded-lg border p-3 text-sm">{question} <span className="text-muted-foreground">You were not charged. Add to your sentence and try again.</span></p>}
        {failure && <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 p-3 text-sm text-destructive-on-tint">{failure}</p>}
        {planCtx.connectionsLoading && <LoadingState shape="form" label="Checking your connected accounts" className="sr-only" />}
        {planCtx.connectionsError && <ErrorState what="your connected accounts" reason="Peakhour needs them to recommend channels." onRetry={() => void planCtx.refetchConnections()} />}
      </section>

      {!draftsReady && !draftsError && <LoadingState shape="list" label="Loading your saved plans" className="sr-only" />}
      {draftsError && <ErrorState what="your saved plans" onRetry={refetchDrafts} />}
      {draftsReady && peakhourDrafts.length > 0 && (
        <section aria-labelledby="drafted-h" className="space-y-2">
          <div className="flex items-baseline gap-2">
            <h2 id="drafted-h" className="font-display text-base font-semibold">Peakhour already drafted {Math.min(peakhourDrafts.length, 2)} {Math.min(peakhourDrafts.length, 2) === 1 ? "plan" : "plans"}</h2>
            <span className="text-micro text-muted-foreground">from your store&rsquo;s own data · free to open</span>
          </div>
          {peakhourDrafts.slice(0, 2).map((p) => (
            <Button key={p.id} render={<Link href={`/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(p.id)}`} />} data-agent-free="" className="flex items-center gap-3 rounded-lg border bg-card p-3 text-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
              <span className="rounded-full bg-brand-soft px-2 py-0.5 text-micro font-semibold text-brand-ink">Drafted by Peakhour</span>
              <span className="min-w-0 flex-1"><b className="block truncate">{p.name}</b><span className="text-muted-foreground">{p.apps && Object.values(p.apps).filter((a) => a.on).length > 0 ? "Nothing spends until you start it" : "Open to see the plan"}</span></span>
              <span className="font-medium">Open ›</span>
            </Button>
          ))}
        </section>
      )}
      {draftsReady && myDrafts.length > 0 && (
        <section aria-label="Plans you have drafted" className="space-y-2">
          {myDrafts.slice(0, 3).map((p) => (
            <Button key={p.id} render={<Link href={`/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(p.id)}`} />} data-agent-free="" className="flex items-center gap-3 rounded-lg border bg-card p-3 text-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
              <span className="rounded-full bg-brand-soft px-2 py-0.5 text-micro font-semibold text-brand-ink">{p.status === "saved_paused" ? "Saved paused" : "Draft"}</span>
              <span className="min-w-0 flex-1"><b className="block truncate">{p.name}</b><span className="text-muted-foreground">Saved · free to open</span></span>
              <span className="font-medium">Open ›</span>
            </Button>
          ))}
        </section>
      )}

      {suggestions.data && suggestions.data.suggestions.length > 0 && (
        <section aria-labelledby="suggest-h" className="space-y-2">
          <div className="flex items-baseline gap-2">
            <h2 id="suggest-h" className="font-display text-base font-semibold">Not sure what to write?</h2>
            <span className="text-micro text-muted-foreground">each one comes from your own data · tap one to put it in the box</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {suggestions.data.suggestions.map((sg) => (
              <Button key={sg.key} data-agent-free="" aria-labelledby={`sg-t-${sg.key}`} aria-describedby={`sg-${sg.key}`} aria-pressed={picked?.key === sg.key} onClick={() => pickSuggestion(sg)} className={cn("block w-full rounded-lg border bg-card p-3 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring", picked?.key === sg.key && "border-primary")}>
                <b id={`sg-t-${sg.key}`} className="block">{sg.title}</b>
                <span id={`sg-${sg.key}`}><span className="block text-muted-foreground">{sg.fact}</span>
                <span className="block text-micro text-muted-foreground">{sg.source.label}</span></span>
                <span aria-hidden className="mt-1 block text-sm font-medium">Use ›</span>
              </Button>
            ))}
          </div>
          {suggestions.data.gaps.length > 0 && <p className="text-micro text-muted-foreground">Not enough data for more: {suggestions.data.gaps.join(" ")}</p>}
        </section>
      )}

      {(suggestions.isError || (suggestions.data && suggestions.data.suggestions.length === 0)) && (
        <section aria-labelledby="starters-h" className="space-y-2">
          <div className="flex items-baseline gap-2">
            <h2 id="starters-h" className="font-display text-base font-semibold">Not sure what to write?</h2>
            <span className="text-micro text-muted-foreground">phrasings to start from, not suggestions from your data · tap one to put it in the box</span>
          </div>
          {suggestions.data && suggestions.data.gaps.length > 0 && <p className="text-micro text-muted-foreground">Peakhour has nothing to suggest from your store yet: {suggestions.data.gaps.join(" ")}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            {STARTERS.map((s) => (
              <Button key={s.text} data-agent-free="" onClick={() => fillFrom(s)} className="rounded-lg border bg-card p-3 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring">
                <b className="block">{s.text}</b>
                <span className="text-muted-foreground">{s.why}</span>
              </Button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
