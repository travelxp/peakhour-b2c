"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { CHANNEL_WORDS, PLAN_GOALS, applyWords, connectedChannels, draftPlan, focusChannelFrom, planUnclearQuestion, withFocusChannel, type PlanGoalKey } from "@/lib/api/campaign-plan";
import { PEAKS_ACTIONS } from "@/lib/api/peaks";
import { usePeaksQuote, quoteTokenFor } from "@/hooks/use-peaks-quote";
import { useAuth } from "@/providers/auth-provider";
import { driveAbilities } from "@/lib/drive/files-state";
import { TOKEN_LABEL, parseBrief, type BriefTokenKey } from "@/lib/campaign-brief";
import { usePlanContext } from "./use-plan-context";
import { useCreatePlan, usePlanDrafts, usePlanWords } from "./use-plan-drafts";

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

/** What a refused or failed draft says to the merchant; the sentence's own question is shown by the caller. */
export function draftErrorLine(err: unknown): string {
  const code = err instanceof ApiError ? err.code : undefined;
  switch (code) {
    case "CREDITS_EXHAUSTED": return "You don't have enough Peaks for this. Nothing was drafted and nothing was charged.";
    case "FORBIDDEN": return "Drafting from your own words uses Peaks, so it takes an editor role. Ask an owner or admin to change your role.";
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
  const focus = focusChannelFrom(useSearchParams()?.get("channel"));
  const { drafts: allDrafts, ready: draftsReady, isError: draftsError, refetch: refetchDrafts } = usePlanDrafts();
  const planCtx = usePlanContext(null);
  const create = useCreatePlan();
  const words = usePlanWords();
  const queryClient = useQueryClient();
  const { org, orgs } = useAuth();
  const canWords = driveAbilities(orgs?.find((o) => o._id === org?._id)?.role).canEdit;
  const [goal, setGoal] = React.useState<PlanGoalKey>(focus === "linkedin" ? "boost_post" : "orders");
  const [question, setQuestion] = React.useState<string | null>(null);
  const [failure, setFailure] = React.useState<string | null>(null);
  const [text, setText] = React.useState("");
  const [budgetOpen, setBudgetOpen] = React.useState(false);
  const [budget, setBudget] = React.useState("");
  const [offerOpen, setOfferOpen] = React.useState(false);
  const [offer, setOffer] = React.useState("");
  const drafts = allDrafts;

  const tokens = React.useMemo(() => parseBrief(text), [text]);
  const sentence = text.trim();
  // A sentence is read by the api and priced; the goal alone is drafted here and is free. The price is the api's own quote, never a literal.
  const useWords = sentence.length >= WORDS_MIN && canWords;
  const price = usePeaksQuote(PEAKS_ACTIONS.planInWords, useWords);
  const busy = words.isPending || create.isPending;

  async function draft() {
    if (!planCtx.connections || !planCtx.currency || busy) return;
    setQuestion(null);
    setFailure(null);
    const now = new Date();
    const n = Number(budget);
    const brief = { goal, text, budget: budgetOpen && Number.isFinite(n) && n > 0 ? n : undefined, offer: offerOpen && offer.trim() ? offer.trim() : undefined };
    let read = false;
    try {
      let plan = draftPlan(brief, { id: "new", now, currency: planCtx.currency, connections: planCtx.connections });
      if (useWords) {
        const r = await words.mutateAsync({ text: sentence, currency: planCtx.currency, connectedChannels: connectedChannels(planCtx.connections), ...quoteTokenFor(price) });
        // The goal the sentence gave decides which apps are recommended, so the draft is made again from it.
        read = true;
        plan = applyWords(draftPlan({ ...brief, goal: r.fields.goal ?? goal, budget: r.fields.budget ?? brief.budget, offer: r.fields.offer ?? brief.offer }, { id: "new", now, currency: planCtx.currency, connections: planCtx.connections }), r.fields);
      }
      plan = withFocusChannel(plan, focus, planCtx.connections);
      const saved = await create.mutateAsync(plan);
      router.push(`/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(saved.id)}`);
    } catch (err) {
      const q = planUnclearQuestion(err);
      if (q) setQuestion(q);
      else if (read) {
        // The sentence was read (and charged once) but the plan could not be saved: say so, rather than the line for a refused read.
        setFailure(`Your sentence was read, but the plan could not be saved${err instanceof ApiError && err.code === "TOO_MANY_PLANS" ? `: ${err.message}` : ". Try again in a moment"}. The reading was charged once, and it shows on your Peaks page.`);
      } else {
        setFailure(draftErrorLine(err));
        if (err instanceof ApiError && err.code === "QUOTE_NOT_HONOURED") void queryClient.resetQueries({ queryKey: ["peaks-quote"] });
      }
    }
  }

  function fillFrom(s: (typeof STARTERS)[number]) {
    setGoal(s.goal);
    setText(s.text);
    toast.message("Added to the box. Nothing is spent until you start the campaign.");
  }

  return (
    <>
      <section aria-labelledby="prompt-q" className="space-y-4 rounded-lg border bg-card p-4">
        <h2 id="prompt-q" className="font-display text-base font-semibold">What do you want more of?</h2>
        {focus && <p className="text-sm text-muted-foreground">Starting from {CHANNEL_WORDS[focus]}. Pick a post to put money behind on the next step.</p>}
        <div role="group" aria-label="Goal" className="flex flex-wrap gap-2">
          {PLAN_GOALS.map((g) => (
            <button key={g.key} type="button" aria-pressed={goal === g.key} onClick={() => setGoal(g.key)} className={cn("rounded-full border px-3 py-1 text-sm focus-visible:outline-2 focus-visible:outline-ring", goal === g.key ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted")}>
              {g.label}
            </button>
          ))}
        </div>
        <label className="block space-y-1.5">
          <span className="sr-only">Describe the campaign</span>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={600} rows={3} placeholder="For example: Sell Christmas hampers to companies in Kochi and Bengaluru before 20 Dec" />
        </label>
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
          <button type="button" aria-pressed={budgetOpen} onClick={() => setBudgetOpen((v) => !v)} className="rounded-full border border-dashed px-2.5 py-0.5 text-sm hover:bg-muted">+ Budget</button>
          <button type="button" aria-pressed={offerOpen} onClick={() => setOfferOpen((v) => !v)} className="rounded-full border border-dashed px-2.5 py-0.5 text-sm hover:bg-muted">+ Offer</button>
          <span className="text-sm text-muted-foreground">· anything left empty, Peakhour suggests</span>
        </div>
        {(budgetOpen || offerOpen) && (
          <div className="grid gap-3 sm:grid-cols-2">
            {budgetOpen && (
              <label className="space-y-1 text-sm">
                <span className="font-medium">Total budget{planCtx.currency ? ` (${planCtx.currency})` : ""}</span>
                <Input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="For the whole campaign" />
              </label>
            )}
            {offerOpen && (
              <label className="space-y-1 text-sm">
                <span className="font-medium">Offer</span>
                <Input value={offer} onChange={(e) => setOffer(e.target.value)} placeholder="For example: free delivery over a set amount" />
              </label>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t pt-3">
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">Peakhour recommends the channels and ads. You choose on the next step.</p>
          <PriceButton price={useWords ? price.quote?.peaks : 0} onClick={() => void draft()} disabled={!planCtx.connections || !planCtx.currency || busy || (useWords && price.quote === undefined)}>{busy ? "Drafting" : "Draft the plan"}</PriceButton>
        </div>
        {useWords && price.quote === undefined && !price.loading && price.unavailable && <p role="status" className="text-sm text-muted-foreground">The price could not be read just now, so nothing can be drafted from your words. Clear the box to draft from the goal alone, or try again in a moment.</p>}
        {question && <p role="status" className="rounded-lg border p-3 text-sm">{question} <span className="text-muted-foreground">You were not charged. Add to your sentence and try again.</span></p>}
        {failure && <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 p-3 text-sm text-destructive-on-tint">{failure}</p>}
        {planCtx.connectionsLoading && <LoadingState shape="form" label="Checking your connected accounts" className="sr-only" />}
        {planCtx.connectionsError && <ErrorState what="your connected accounts" reason="Peakhour needs them to recommend channels." onRetry={() => void planCtx.refetchConnections()} />}
      </section>

      {draftsError && <ErrorState what="your saved plans" onRetry={refetchDrafts} />}
      {draftsReady && drafts.length > 0 && (
        <section aria-label="Plans you have drafted" className="space-y-2">
          {drafts.slice(0, 3).map((p) => (
            <Link key={p.id} href={`/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(p.id)}`} className="flex items-center gap-3 rounded-lg border bg-card p-3 text-sm hover:bg-muted/50">
              <span className="rounded-full bg-brand-soft px-2 py-0.5 text-micro font-semibold text-brand-ink">{p.status === "saved_paused" ? "Saved paused" : "Draft"}</span>
              <span className="min-w-0 flex-1"><b className="block truncate">{p.name}</b><span className="text-muted-foreground">Saved · free to open</span></span>
              <span className="font-medium">Open ›</span>
            </Link>
          ))}
        </section>
      )}

      <section aria-labelledby="starters-h" className="space-y-2">
        <div className="flex items-baseline gap-2">
          <h2 id="starters-h" className="font-display text-base font-semibold">Not sure what to write?</h2>
          <span className="text-micro text-muted-foreground">tap one to put it in the box</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {STARTERS.map((s) => (
            <button key={s.text} type="button" onClick={() => fillFrom(s)} className="rounded-lg border bg-card p-3 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring">
              <b className="block">{s.text}</b>
              <span className="text-muted-foreground">{s.why}</span>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
