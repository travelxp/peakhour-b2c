"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PLAN_GOALS, draftPlan, newPlanId, type PlanGoalKey } from "@/lib/api/campaign-plan";
import { TOKEN_LABEL, parseBrief, type BriefTokenKey } from "@/lib/campaign-brief";
import { usePlanContext } from "./use-plan-context";
import { usePlanDrafts } from "./use-plan-drafts";

/** Starters that fill the box and spend nothing. They are phrasings, not facts: a data-backed suggestion needs the plan-draft api (CA-1). */
export const STARTERS: ReadonlyArray<{ goal: PlanGoalKey; text: string; why: string }> = [
  { goal: "orders", text: "Sell my best-selling product", why: "Starts from what already sells in your store." },
  { goal: "leads", text: "Get companies to order for their teams", why: "Reaches people by job and company, and counts leads." },
  { goal: "win_back", text: "Bring back customers who have not ordered in a while", why: "Shows ads to people who bought before." },
  { goal: "boost_post", text: "Boost my best-performing post", why: "Puts money behind a post that is already working." },
];

const DETAIL_KEYS: BriefTokenKey[] = ["product", "who", "where", "when"];

/** The body of New campaign (the page supplies the frame, title and steps): the box is the only action; nothing spends until the plan is started. */
export function NewCampaignScreen() {
  const router = useRouter();
  const { store, drafts: allDrafts } = usePlanDrafts();
  const planCtx = usePlanContext(null);
  const [goal, setGoal] = React.useState<PlanGoalKey>("orders");
  const [text, setText] = React.useState("");
  const [budgetOpen, setBudgetOpen] = React.useState(false);
  const [budget, setBudget] = React.useState("");
  const [offerOpen, setOfferOpen] = React.useState(false);
  const [offer, setOffer] = React.useState("");
  const drafts = allDrafts;

  const tokens = React.useMemo(() => parseBrief(text), [text]);

  function draft() {
    if (!store || !planCtx.connections || !planCtx.currency) return;
    const now = new Date();
    const n = Number(budget);
    const plan = draftPlan(
      { goal, text, budget: budgetOpen && Number.isFinite(n) && n > 0 ? n : undefined, offer: offerOpen && offer.trim() ? offer.trim() : undefined },
      { id: newPlanId(now), now, currency: planCtx.currency, connections: planCtx.connections },
    );
    store.save(plan);
    router.push(`/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(plan.id)}`);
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
        <div role="group" aria-label="Goal" className="flex flex-wrap gap-2">
          {PLAN_GOALS.map((g) => (
            <button key={g.key} type="button" aria-pressed={goal === g.key} onClick={() => setGoal(g.key)} className={cn("rounded-full border px-3 py-1 text-sm focus-visible:outline-2 focus-visible:outline-ring", goal === g.key ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted")}>
              {g.label}
            </button>
          ))}
        </div>
        <label className="block space-y-1.5">
          <span className="sr-only">Describe the campaign</span>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="For example: Sell Christmas hampers to companies in Kochi and Bengaluru before 20 Dec" />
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
          <PriceButton price={0} onClick={draft} disabled={!store || !planCtx.connections || !planCtx.currency}>Draft the plan</PriceButton>
        </div>
        {planCtx.connectionsLoading && <LoadingState shape="form" label="Checking your connected accounts" className="sr-only" />}
        {planCtx.connectionsError && <ErrorState what="your connected accounts" reason="Peakhour needs them to recommend channels." onRetry={() => void planCtx.refetchConnections()} />}
      </section>

      {drafts.length > 0 && (
        <section aria-label="Plans you have drafted" className="space-y-2">
          {drafts.slice(0, 3).map((p) => (
            <Link key={p.id} href={`/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(p.id)}`} className="flex items-center gap-3 rounded-lg border bg-card p-3 text-sm hover:bg-muted/50">
              <span className="rounded-full bg-brand-soft px-2 py-0.5 text-micro font-semibold text-brand-ink">{p.status === "saved_paused" ? "Saved paused" : "Draft"}</span>
              <span className="min-w-0 flex-1"><b className="block truncate">{p.name}</b><span className="text-muted-foreground">Saved on this device · free to open</span></span>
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
