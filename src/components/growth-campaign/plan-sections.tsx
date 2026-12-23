"use client";

import * as React from "react";
import { mayBeLive, startRunning } from "@/lib/plan-started";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, CircleHelp, X } from "lucide-react";
import { ChannelLogo, ChannelLogoStack } from "@/components/console/channel-logo";
import { EmptyState, ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input as SdkInput } from "@ui-sdk/react/input";
import { growthApi } from "@/lib/api/growth";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import { useAuth } from "@/providers/auth-provider";
import { useAudienceSets } from "@/hooks/use-audience-library";
import { audienceLibraryApi } from "@/lib/api/audiences";
import { isChoosable } from "@/lib/campaign-audience-preset";
import { cn } from "@/lib/utils";
import {
  PLAN_APPS, PLAN_GOALS, activeApps, dailySpend, goalByKey, planDays, profitGuardReason, sharePercents, splitBudget, toggleApp, withoutStrandedBoostPost,
  type CampaignPlan, type ConnectionMap, type PlanAppKey, type PlanCoverAnswer, type PlanFactsAnswer, type PreflightCheck, type ProfitGuardAnswer,
} from "@/lib/api/campaign-plan";
import { useCreativeInsights } from "@/hooks/use-creative-insights";
import { CUT_BACK_LINE, appName, audienceLine, metaAppsWords, recentBuyersNote, coverLine, landingStock, runsPastShipBy, stockTrouble, limitNotes, limitWords, listWords, productNames, shipByLine } from "@/lib/plan-facts";
import { channelName } from "@/lib/channel-catalogue";
import { settingsChannelForApp } from "@/lib/channel-settings-spec";
import { PlanCard, PlanRow } from "./ui-bits";
import { MetaPostRow } from "./meta-post-row";
import type { PickedValue } from "@/lib/channel-settings-spec";
import { MoreVersionsRow } from "./more-versions";
import { ActionButton, AmountField, DayField, PillButton, SwitchControl } from "./sdk-controls";
import { OfferFields } from "./plan-pickers";
import { ChoiceSelect, INPUT_CLS } from "./setting-editors/parts";

/**
 * Picks the LinkedIn post to put money behind from the posts LinkedIn Content already reads (`GET /v1/linkedin/content/boost-candidates`, newest and best
 * first). Where that read fails or returns nothing, an id can still be typed.
 */
export function LinkedInPostRow({ urn, onChange }: { urn?: string; onChange: (urn: string | undefined) => void }) {
  const { business } = useAuth();
  const [typedUrn, setTypedUrn] = React.useState(urn ?? "");
  const posts = useQuery({ queryKey: ["growth-plan-linkedin-boost-candidates", business?._id], enabled: !!business?._id, queryFn: () => linkedInContentApi.boostCandidates({ limit: 10 }), staleTime: 60_000 });
  const list = posts.data?.candidates ?? [];
  const typed = posts.isError || (posts.isSuccess && list.length === 0);
  const items = list.map((c) => ({ value: c.linkedInPostUrn, label: c.hookExcerpt.length > 70 ? `${c.hookExcerpt.slice(0, 70)}...` : c.hookExcerpt || c.linkedInPostUrn }));
  const known = !urn || items.some((i) => i.value === urn);
  const typedBad = typedUrn.trim() !== "" && !LINKEDIN_POST.test(typedUrn.trim());
  const bad = typedBad || (!!urn && !LINKEDIN_POST.test(urn));
  return (
    <PlanRow
      title="The LinkedIn post to put money behind"
      note={<span className="block space-y-1">
        {posts.isPending ? <span className="block h-9 w-72 animate-pulse rounded-md bg-muted" aria-hidden /> : typed ? (
          <SdkInput aria-label="LinkedIn post" value={typedUrn} placeholder="urn:li:share:1234567890" aria-invalid={typedBad} onValueChange={(v) => { setTypedUrn(v); const t = v.trim(); if (!t) onChange(undefined); else if (LINKEDIN_POST.test(t)) onChange(t); }} />
        ) : (
          <ChoiceSelect label="LinkedIn post" items={known ? items : [...items, { value: urn!, label: urn! }]} value={urn ?? null} placeholder="Choose a post" onChange={(v) => onChange(v || undefined)} />
        )}
        <span className="block">{bad ? "That is not a LinkedIn post id. It looks like urn:li:share: followed by numbers." : typed ? "We could not list your posts, so type the post id." : "LinkedIn needs one of your posts to boost. Without one, this plan cannot start on LinkedIn."}</span>
      </span>}
    />
  );
}

/** A LinkedIn post id the api accepts (`urn:li:share:` or `urn:li:ugcPost:` and digits). */
export const LINKEDIN_POST = /^urn:li:(share|ugcPost):\d+$/;

interface SectionProps {
  plan: CampaignPlan;
  update: (patch: Partial<CampaignPlan>) => void;
  money: (n: number) => string;
}

export { appName };

/** The plan's products and their stock (`GET /v1/growth/plans/:id/cover`), as the plan page reads it. `hasProducts` is false when the plan names none, so nothing was asked. */
export interface CoverRead {
  data: PlanCoverAnswer | undefined;
  isPending: boolean;
  isError: boolean;
  hasProducts: boolean;
  /** What is shown is the previous product list's answer kept while the new one loads: it is not this plan's stock. */
  isPlaceholderData?: boolean;
  refetch: () => void;
}

/** The occasion's ship-by day and each audience's size (`GET /v1/growth/plans/:id/facts`). Each part can fail alone (`shipByFailed`, `audiencesFailed`). */
export interface FactsRead {
  data: PlanFactsAnswer | undefined;
  isPending: boolean;
  isError: boolean;
  /** A read is running, or what is shown is the previous answer kept while the next loads. */
  isFetching?: boolean;
  isPlaceholderData?: boolean;
  refetch: () => void;
}

const MARK: Record<PreflightCheck["state"], { Icon: typeof Check; cls: string; word: string }> = {
  ok: { Icon: Check, cls: "text-success", word: "Clear" },
  warn: { Icon: AlertTriangle, cls: "text-warning", word: "Check" },
  fail: { Icon: X, cls: "text-destructive", word: "Fix first" },
  unknown: { Icon: CircleHelp, cls: "text-muted-foreground", word: "Not checked" },
};

/** A pre-flight line in a plan card: the mark, the api's sentence and its detail. The same words the Pre-flight check shows, so the card and the rail cannot disagree. */
function CheckRow({ check, stale = false }: { check: PreflightCheck; /** The card's own field has an edit that is not saved yet: the check read the SAVED plan, so it is dimmed and says so. */ stale?: boolean }) {
  const { Icon, cls, word } = MARK[check.state];
  return (
    <div className={cn(stale && "opacity-60")} data-stale={stale ? "" : undefined}>
      <PlanRow lead={<Icon className={cn("size-4", cls)} aria-hidden />} title={<><span className="sr-only">{word}: </span>{check.text}</>} note={stale ? `${check.detail ?? ""} Checked at the last save.`.trim() : check.detail} />
    </div>
  );
}

export interface GuardRead {
  data: ProfitGuardAnswer | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

export { metaAppsWords };

/**
 * 1. Goal. The aim and the most to pay per order are the profit guard's numbers (CA-4), worked out from the store's own margin; with nothing to work them from it says so, never a made-up figure.
 * The goal line names the plan's products when the api could read them. For a plan whose result is an order, the weekly check cuts a channel back when an order on it costs more than the limit (api plan-guards/cost-cut), and the page says so.
 */
export function GoalCard({ plan, update, guard, money, cover }: Pick<SectionProps, "plan" | "update"> & { guard: GuardRead; money: (n: number) => string; cover?: CoverRead }) {
  // A Fix link to #plan-goal opens the picker, so the person lands on the goals and not on a closed card.
  const [open, setOpen] = React.useState(() => typeof window !== "undefined" && window.location.hash === "#plan-goal");
  const goal = goalByKey(plan.brief.goal);
  // ★THE PRODUCTS' NAMES ONLY FROM THIS PLAN'S OWN READ (as the stock rows do): none chosen, a read that failed, or the previous list's answer kept while the new one loads names nothing.
  // ★A KEPT ANSWER IS SHOWN, DIMMED AND MARKED, WHILE A RE-READ RUNS (as the ship-by row does): it is never blanked on every save. The names are the last read's until this plan's own arrives.
  const staleCover = !!cover?.isPlaceholderData;
  const names = cover?.hasProducts && !cover.isError ? productNames(cover.data) : [];
  const words = limitWords(guard.data, money);
  // ★PRODUCT NAMES ONLY FOR AN ORDER GOAL: for any other goal the line is the brief the merchant wrote ("More visits: ..."), not a list of products it has no bearing on.
  const orderGoal = plan.brief.goal === "orders" || plan.brief.goal === "win_back";
  return (
    <PlanCard id="plan-goal" num={1} title="Goal and the most you will pay" right={<ActionButton size="sm" variant="ghost" aria-label="Change the goal" data-agent-free="" onClick={() => setOpen((v) => !v)} aria-expanded={open}>Change</ActionButton>}>
      <div className={cn(staleCover && "opacity-60")} data-stale={staleCover ? "" : undefined}><PlanRow lead={<Check className="size-4 text-success" aria-hidden />} title={`More ${goal.result}${orderGoal && names.length > 0 ? ` of ${listWords(names)}` : plan.brief.text ? `: ${plan.brief.text}` : ""}`} note={staleCover ? "Counted from your connected accounts (updating the products)" : "Counted from your connected accounts"} /></div>
      {open && (
        <div role="group" aria-label="Goal" className="flex flex-wrap gap-2 px-4 py-3">
          {PLAN_GOALS.map((g) => (
            <PillButton key={g.key} aria-label={`Goal: ${g.label}`} pressed={g.key === plan.brief.goal} onPressedChange={() => { const next = withoutStrandedBoostPost({ ...plan, brief: { ...plan.brief, goal: g.key } }); update({ brief: next.brief, channelSettings: next.channelSettings }); }}>{g.label}</PillButton>
          ))}
        </div>
      )}
      <div className="px-4 py-3">
        {guard.isPending ? <LoadingState shape="list" label="Working out the most you can pay per order" /> : guard.isError ? <ErrorState what="the most you will pay per order" onRetry={guard.refetch} /> : !words ? (
          <NotAvailableYet what={profitGuardReason(guard.data?.reason)} title="The most you will pay per order" />
        ) : (
          <div className="space-y-0.5 text-sm">
            <p>{words.aim && <b className="text-base">{words.aim} </b>}<span className="text-muted-foreground">{words.most}</span></p>
            {(plan.brief.goal === "orders" || plan.brief.goal === "win_back") && <p className="text-micro text-muted-foreground">{CUT_BACK_LINE}</p>}
            {/* ★WHAT IS AND IS NOT TAKEN OFF IS SAID WHENEVER A LIMIT IS SHOWN, not only when the basis figures came with it */}
            <p className="text-micro text-muted-foreground">{limitNotes(guard.data)}</p>
            {guard.data?.basis && <p className="text-micro text-muted-foreground">Your average margin per order over the last {guard.data.basis.windowDays} days, from {guard.data.basis.orders} {guard.data.basis.orders === 1 ? "order" : "orders"}. {guard.data.basis.uncostedShare > 0 ? ` ${Math.round(guard.data.basis.uncostedShare * 100)}% of those sales had no product cost recorded, so the real limit may be higher.` : ""}</p>}
          </div>
        )}
      </div>
    </PlanCard>
  );
}

/** The stock lines under "Pause it if products run low": each product's days of stock today, an honest line when it could not be read, and what the guard cannot do with no products. */
function StockRows({ plan, cover }: { plan: CampaignPlan; cover?: CoverRead }) {
  if (!cover) return null;
  if (!cover.hasProducts) {
    return plan.stockGuard ? <PlanRow note="No products are chosen for this plan, so there is no stock to watch. Add them with + Product when you describe the campaign." /> : null;
  }
  if (cover.isPending) return <PlanRow note="Reading your stock" />;
  if (cover.isError) return <div className="px-4 py-3"><ErrorState what="your stock" onRetry={cover.refetch} /></div>;
  const line = coverLine(cover.data);
  // ★A WARNING WHEN ANY PRODUCT IS OUT OF STOCK, NOT COUNTED, OR GONE FROM THE CATALOG: a green tick would say the stock is fine when the line says it is not.
  const trouble = stockTrouble(cover.data);
  // ★WHILE THE STOCK IS READ AGAIN (a save) the kept answer stays, dimmed and marked: it is never blanked to "Reading".
  const stale = !!cover.isPlaceholderData;
  return line ? <div className={cn(stale && "opacity-60")} data-stale={stale ? "" : undefined}><PlanRow lead={trouble ? <AlertTriangle className="size-4 text-warning" aria-hidden /> : <Check className="size-4 text-success" aria-hidden />} note={stale ? `${line} (reading again)` : line} /></div> : null;
}

/** The occasion line under the dates: the day orders must be in by, or what is missing to say it. Nothing when the plan is near no occasion. */
function ShipByRow({ plan, facts, stale = false }: { plan: CampaignPlan; facts?: FactsRead; /** The end day has an edit that is not saved: the cut-off was read for the SAVED plan. */ stale?: boolean }) {
  if (!facts) return null;
  if (facts.isPending) return <PlanRow note="Reading the delivery cut-off" />;
  // ANY FAILED READ says the cut-off could not be read: a whole-answer failure hides the occasion too, so a plan near one must not look clear. (With audiences it is also said under their sizes.)
  if (facts.data?.shipByFailed || facts.isError) return <div className="px-4 py-3"><ErrorState what="the delivery cut-off" onRetry={facts.refetch} /></div>;
  const line = shipByLine(facts.data?.shipBy, plan.endDate);
  if (!line) return null;
  const late = runsPastShipBy(facts.data?.shipBy, plan.endDate);
  return <div className={cn(stale && "opacity-60")} data-stale={stale ? "" : undefined}><PlanRow lead={late ? <AlertTriangle className="size-4 text-warning" aria-hidden /> : <Check className="size-4 text-success" aria-hidden />} note={stale ? `${line} (after save)` : line} /></div>;
}

/** 2. Budget and dates. */
export function BudgetCard({ plan, update, money, cover, facts, shipByStale = false }: SectionProps & { cover?: CoverRead; facts?: FactsRead; shipByStale?: boolean }) {
  const days = planDays(plan.startDate, plan.endDate);
  const daily = dailySpend(plan.budget, plan.startDate, plan.endDate);
  return (
    <PlanCard id="plan-budget" num={2} title="Budget and dates">
      <div className="grid gap-3 px-4 py-3 sm:grid-cols-3">
        <AmountField label={`Total budget (${plan.currency})`} value={plan.budget || null} min={0} placeholder="For the whole campaign" onChange={(v) => update({ budget: Math.max(0, Math.round(v ?? 0)) })} />
        <DayField label="Starts" value={plan.startDate} onChange={(v) => update({ startDate: v })} />
        <DayField label="Ends" value={plan.endDate} min={plan.startDate} onChange={(v) => update({ endDate: v })} />
      </div>
      <PlanRow
        title={plan.budget > 0 && days > 0 ? `${money(plan.budget)} over ${days} ${days === 1 ? "day" : "days"}` : "Set a budget and dates"}
        note={daily > 0 ? `About ${money(daily)} a day to start. Ad spend is billed by each channel in its own ad account.` : "A budget above zero and an end date after the start are needed to start."}
      />
      <PlanRow
        title="Pause it if products run low on stock"
        note={plan.stockGuard ? `Peakhour checks stock every day and pauses this campaign when a product has fewer than ${plan.stockGuardDays ?? 5} days of stock left. It pauses; it does not end the campaign, and you can undo it.` : "Off: the campaign keeps running even when a product sells out."}
        action={<SwitchControl label="Pause it if products run low on stock" checked={plan.stockGuard} onChange={(v) => update({ stockGuard: v })} />}
      />
      <StockRows plan={plan} cover={cover} />
      <ShipByRow plan={plan} facts={facts} stale={shipByStale} />
      {plan.stockGuard && (
        <div className="px-4 py-2">
          <AmountField label="Pause at this many days of stock" value={plan.stockGuardDays ?? 5} min={1} max={60} step={1} onChange={(v) => update({ stockGuardDays: v === null ? undefined : Math.min(60, Math.max(1, Math.round(v))) })} />
        </div>
      )}
    </PlanCard>
  );
}

/** 3. Where it runs: one switch per app, the logo, and the budget share. Turning one on or off moves shares; the total never changes. */
export function WhereCard({ plan, update, money, connections }: SectionProps & { connections: ConnectionMap | null }) {
  const on = activeApps(plan);
  const parts = splitBudget(plan.budget, on, plan.channelShares);
  const pct = sharePercents(plan.budget, on, plan.channelShares);
  const mix = on.map((k) => `${appName(k)} ${pct[k] ?? 0} percent`).join(", ");
  // ★EVERY ACTIVE META APP shares the one Meta budget (Instagram, Facebook, Messenger, Threads, WhatsApp Status), not only the first two.
  const metaApps = on.filter((k) => settingsChannelForApp(k) === "meta");
  const set = (k: PlanAppKey, v: boolean) => update({ apps: toggleApp(plan, k, v).apps });
  const main = PLAN_APPS.filter((a) => !a.minor && !a.unavailable);
  const minor = PLAN_APPS.filter((a) => a.minor);
  return (
    <PlanCard id="plan-apps" num={3} title="Where it runs" right="recommended by Peakhour · turn any channel on or off">
      {on.length > 0 && plan.budget > 0 && (
        <div className="space-y-2 px-4 py-3">
          <div role="img" aria-label={`Budget split: ${mix}`} className="flex h-2.5 overflow-hidden rounded-full bg-muted">
            {on.map((k, i) => <i key={k} style={{ width: `${pct[k] ?? 0}%` }} className={cn("block h-full", ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"][i % 5])} />)}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-micro">
            {on.map((k) => <span key={k} className="inline-flex items-center gap-1"><ChannelLogo channel={k} size={14} />{appName(k)} {pct[k] ?? 0}%</span>)}
          </div>
        </div>
      )}
      {main.map((a) => {
        const conn = connections?.[a.channel] ?? "absent";
        const def = plan.apps[a.key];
        return (
          <PlanRow key={a.key}
            lead={<ChannelLogo channel={a.key} showName={false} size={20} />}
            title={`${appName(a.key)}${def.on ? ` · about ${money(parts[a.key] ?? 0)}` : " · off"}`}
            note={<>{def.note}{conn === "absent" && <> · <Link className="underline" href="/dashboard/integrations">Connected accounts</Link></>}{conn === "needs_reauth" && <> · needs reconnecting in <Link className="underline" href="/dashboard/integrations">Connected accounts</Link></>}</>}
            action={<SwitchControl label={`Run on ${appName(a.key)}`} checked={def.on} onChange={(v) => set(a.key, v)} />}
          />
        );
      })}
      <PlanRow
        lead={<ChannelLogoStack channels={["messenger", "threads", "whatsapp_status"]} size={14} />}
        title="Messenger, Threads, WhatsApp Status and partner apps"
        note={<>
          <span className="block">Off unless you add one. Tap to add it.</span>
          <span className="mt-1.5 flex flex-wrap gap-1.5">
            {minor.map((a) => (
              <PillButton key={a.key} aria-label={`Add ${appName(a.key)}`} pressed={plan.apps[a.key].on} onPressedChange={(on) => set(a.key, on)}>
                <ChannelLogo channel={a.key} showName={false} size={14} />{appName(a.key)}
              </PillButton>
            ))}
          </span>
        </>}
      />
      {plan.apps.linkedin?.on && <LinkedInPostRow urn={plan.boostPostUrn} onChange={(urn) => update({ boostPostUrn: urn })} />}
      {plan.brief.goal === "boost_post" && (plan.apps.facebook?.on || plan.apps.instagram?.on) && (
        <MetaPostRow
          value={plan.channelSettings.meta?.boost_post as PickedValue | undefined}
          facebook={!!plan.apps.facebook?.on}
          instagram={!!plan.apps.instagram?.on}
          onChange={(v) => {
            const rest = Object.fromEntries(Object.entries(plan.channelSettings.meta ?? {}).filter(([k]) => k !== "boost_post"));
            update({ channelSettings: { ...plan.channelSettings, meta: v ? { ...rest, boost_post: v } : rest } });
          }}
        />
      )}
      {metaApps.length >= 2 && (
        <PlanRow note={`${listWords(metaApps.map((k) => appName(k)))} share one ${money(metaApps.reduce((sum, k) => sum + (parts[k] ?? 0), 0))} budget in your Meta ad account. Meta moves it between them each day, so the split is an estimate; turn any of them off to run on fewer.`} />
      )}
      <PlanRow title="Move money between channels each week, toward the cheapest results" note="Saved with the plan, within your limits. Raises are at most 20% a step; cuts happen at once." action={<SwitchControl label="Move money between channels each week" checked={plan.rebalance} onChange={(v) => update({ rebalance: v })} />} />
      <PlanRow note={`Turning a channel off moves its share to the others; turning one on takes a share from them. The total stays ${money(plan.budget)}.`} />
    </PlanCard>
  );
}

/** One line about who a set is, in its own words: the description the person gave it, else the engine's explanation. Cut at 140 characters; nothing when it has neither. */
export function describeSet(set: { description?: string; explanation?: string } | undefined): string | null {
  const t = (set?.description?.trim() || set?.explanation?.trim() || "").replace(/\s+/g, " ");
  if (!t) return null;
  return t.length > 140 ? `${t.slice(0, 139).trimEnd()}…` : t;
}

/** The most pills Who sees it opens with (a chosen set is never left off, so it can grow past this). */
const WHO_SHOWN = 12;

/** ★A NEW PLAN LEAVES RECENT BUYERS OUT: a plan with no value yet (the field is sent only once there is one) reads ON, as the api creates it; a saved plan always carries its own boolean. */
export const recentBuyersOn = (plan: Pick<CampaignPlan, "excludeRecentBuyers">): boolean => plan.excludeRecentBuyers ?? true;

/** Whether any Meta app is on in the plan (by the channel the app belongs to): the exclusion is an ad-set targeting field, so it applies to every Meta placement. */
function metaIsOn(plan: CampaignPlan): boolean {
  return !plan.apps || activeApps(plan).some((k) => settingsChannelForApp(k) === "meta");
}

/** The channels of the plan, by name, that cannot take a customer list yet (everything that is not Meta, by the same channel rule). */
function recentBuyerOthers(plan: CampaignPlan): string[] {
  if (!plan.apps) return [];
  return [...new Set(activeApps(plan).map((k) => settingsChannelForApp(k)).filter((c): c is NonNullable<typeof c> => c !== null && c !== "meta").map((c) => channelName(c)))];
}

/**
 * 4. Who sees it: the audience sets the library already holds. The ones already on the plan are always shown as chosen, wherever they sit in the library.
 * The pills a person sees when the card opens stay (in that order) until it closes, so un-choosing one never makes it vanish.
 */
export function WhoCard({ plan, update, facts }: Pick<SectionProps, "plan" | "update"> & { facts?: FactsRead }) {
  const { business } = useAuth();
  const sets = useAudienceSets({});
  const chosen = new Set(plan.audienceIds);
  // The recent-buyers choice is applied once, at Start: after that the switch only shows what was chosen.
  // Locked while a start is under way or done, or after a failed start that left a campaign that may be live (the api's mayBeLive rule); a start that made nothing can be edited and started again.
  const startedAlready = plan.status === "started" || startRunning(plan) || (plan.status === "start_failed" && mayBeLive(plan));
  const flip = (id: string) => update({ audienceIds: chosen.has(id) ? plan.audienceIds.filter((x) => x !== id) : [...plan.audienceIds, id] });
  const listed = sets.data?.sets ?? [];
  const choosable = listed.filter(isChoosable);
  // What opens first: the chosen sets (even a discarded one, so it can be taken off), then the usable ones, up to the cap. Discarded and replaced sets are left out BEFORE the cap.
  const initial = sets.data
    ? [...plan.audienceIds, ...choosable.map((s) => s.id).filter((id) => !chosen.has(id))].slice(0, Math.max(WHO_SHOWN, plan.audienceIds.length))
    : [];
  const onAppKeys = PLAN_APPS.filter((a) => plan.apps[a.key]?.on).map((a) => a.key as string);
  const [frozen, setFrozen] = React.useState<string[] | null>(null);
  const initialKey = initial.join(",");
  React.useEffect(() => { if (frozen === null && sets.data) setFrozen(initialKey ? initialKey.split(",") : []); }, [frozen, sets.data, initialKey]);
  const base = frozen ?? initial;
  // A set chosen after the card opened (the assistant, another tab) joins at the end.
  const ids = [...base, ...plan.audienceIds.filter((id) => !base.includes(id))];
  // A shown set the list did not return (another page, or since discarded) is read by its id, so it is still shown, and stays when taken off.
  const missing = sets.data ? ids.filter((id) => !listed.some((s) => s.id === id)) : [];
  const extra = useQueries({ queries: missing.map((id) => ({ queryKey: ["audience-set", business?._id ?? "none", id], queryFn: () => audienceLibraryApi.getSet(id), retry: false, staleTime: 60_000 })) });
  const nameOf = (id: string): string => listed.find((s) => s.id === id)?.name ?? extra[missing.indexOf(id)]?.data?.set.name ?? "An audience";
  // "N more" is exact only when the library came back whole: then it is the usable sets not on screen. Otherwise no number is claimed.
  const whole = !!sets.data && sets.data.total <= listed.length;
  const hidden = choosable.filter((s) => !ids.includes(s.id)).length;
  const moreLine = ids.length > 0 && (whole ? (hidden > 0 ? `${hidden} more in Audiences.` : null) : "More in Audiences.");
  return (
    <PlanCard num={4} title="Who sees it" right={<Link className="underline" href="/dashboard/growth/campaigns/audiences">Audiences</Link>}>
      <div className="space-y-2 px-4 py-3">
        {sets.isError ? <ErrorState what="your audiences" onRetry={() => void sets.refetch()} /> : !sets.data ? <p className="text-sm text-muted-foreground">Loading your audiences</p> : sets.data.total === 0 ? (
          <EmptyState title="No audiences yet" text="Peakhour describes who sees the ads from your business profile. Add one in Audiences, or start without one." action={<Button asChild size="sm" variant="outline"><Link href="/dashboard/growth/campaigns/audiences">Open Audiences</Link></Button>} />
        ) : ids.length === 0 ? (
          <EmptyState title="No audience you can use" text="Your audiences are all discarded or replaced. Add a new one in Audiences, or start without one." action={<Button asChild size="sm" variant="outline"><Link href="/dashboard/growth/campaigns/audiences">Open Audiences</Link></Button>} />
        ) : (
          <div role="group" aria-label="Audiences" className="flex flex-wrap gap-2">
            {ids.map((id) => (
              <PillButton key={id} aria-label={`Audience: ${nameOf(id)}`} pressed={chosen.has(id)} onPressedChange={() => flip(id)}>{nameOf(id)}</PillButton>
            ))}
          </div>
        )}
        {plan.audienceIds.length > 0 && (
          <ul aria-label="Who the chosen audiences are" className="space-y-0.5 text-sm">
            {plan.audienceIds.map((id) => {
              const said = describeSet(listed.find((x) => x.id === id) ?? extra[missing.indexOf(id)]?.data?.set);
              return said ? <li key={id}><b className="font-medium">{nameOf(id)}</b> <span className="text-muted-foreground">{said}</span></li> : null;
            })}
          </ul>
        )}
        {plan.audienceIds.length > 0 && facts?.isPending && <p className="text-sm text-muted-foreground">Reading the audience sizes</p>}
        {plan.audienceIds.length > 0 && facts && !facts.isPending && (facts.isError || facts.data?.audiencesFailed ? <ErrorState what="the audience sizes" onRetry={facts.refetch} /> : (
          <ul aria-label="How big the chosen audiences are" className="space-y-0.5 text-sm text-muted-foreground">
            {(facts.data?.audiences ?? []).filter((a) => plan.audienceIds.includes(a.id)).map((a) => <li key={a.id}>{a.state === "not_found" ? `${listed.some((x) => x.id === a.id) ? nameOf(a.id) : a.name} is no longer in your audiences.` : audienceLine(a, onAppKeys)}</li>)}
            {/* a set chosen a moment ago has no entry until the plan is saved and read again: while that read runs it says so ("reading"), after it, its size is said to come, never left out */}
            {plan.audienceIds.filter((id) => !(facts.data?.audiences ?? []).some((a) => a.id === id)).map((id) => <li key={id}>{nameOf(id)}: {facts.isFetching || facts.isPlaceholderData ? "reading its size." : "size known after save."}</li>)}
          </ul>
        ))}
        {moreLine && <p className="text-micro text-muted-foreground">{moreLine}</p>}
        <PlanRow title="Leave out people who bought in the last 30 days" note={recentBuyersNote(recentBuyersOn(plan), recentBuyerOthers(plan), metaIsOn(plan))} action={<SwitchControl label="Leave out recent buyers" checked={recentBuyersOn(plan)} disabled={startedAlready} onChange={(v) => update({ excludeRecentBuyers: v })} />} />
        {startedAlready && <p className="text-micro text-muted-foreground">Start has already run for this plan.</p>}
        <p className="text-sm text-muted-foreground">One description, turned into each channel&rsquo;s own audience. Customer lists are used only for customers who agreed to marketing, and are scrambled before they leave Peakhour.</p>
      </div>
    </PlanCard>
  );
}

/** The ad row's platform name, for every platform an approved ad can carry. */
const AD_PLATFORM_NAMES: Record<string, string> = { google_ads: "Google", linkedin: "LinkedIn", x: "X", tiktok: "TikTok" };
/** An ad's platform in words: an unknown key is "Other ad platform", never the raw key (round 10). */
export const adPlatformName = (platform: string): string => AD_PLATFORM_NAMES[platform] ?? "Other ad platform";

/** What a creative shows in, in words: "Feed 1:1, Stories 9:16". Cut at the first four places. */
export function placesWords(places: ReadonlyArray<{ label: string; shape: string | null }>): string {
  const shown = places.slice(0, 4).map((p) => (p.shape ? `${p.label} ${p.shape}` : p.label));
  const more = places.length - shown.length;
  return `${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

/**
 * 5. The ads: the approved creatives for the channels in the plan, each with the places it shows in and whether it fits every one (the placement previews Ad creatives reads).
 * Review and approval live in Ad creatives.
 */
export function AdsCard({ plan }: Pick<SectionProps, "plan">) {
  const q = useQuery({ queryKey: ["growth-creatives", "approved-by-channel"], queryFn: () => growthApi.listCreatives({ status: ["approved", "deployed"], limit: 100 }), staleTime: 60_000, retry: false });
  const channels = new Set(PLAN_APPS.filter((a) => plan.apps[a.key]?.on).map((a) => settingsChannelForApp(a.key)));
  const shown = (q.data?.creatives ?? []).filter((c) => c.approvalState === "approved" && channels.has(c.platform === "google_ads" ? "google" : (c.platform as never))).slice(0, 5);
  const insights = useCreativeInsights(shown.map((c) => c.id));
  const onKeys = PLAN_APPS.filter((a) => plan.apps[a.key]?.on).map((a) => a.key as string);
  return (
    <PlanCard id="plan-ads" num={5} title="The ads" right={<Link className="underline" href="/dashboard/growth/campaigns/creatives">Ad creatives</Link>}>
      {q.isError ? <div className="px-4 py-3"><ErrorState what="your ads" onRetry={() => void q.refetch()} /></div> : !q.data ? <PlanRow note="Loading your ads" /> : shown.length === 0 ? (
        <PlanRow title="No approved ad for these channels yet" note="Approve one in Ad creatives, or make one in Studio. A plan can be drafted without them, but it cannot start." action={<Button asChild size="sm" variant="outline"><Link href="/dashboard/growth/campaigns/creatives">Review ads</Link></Button>} />
      ) : shown.map((c) => {
        // ★ONLY THE PLACES OF THE APPS THAT ARE ON (the api's sizes check says the same): a Facebook-only plan is not told an ad does not fit Instagram Stories.
        // ★THE API SAYS WHICH APPS EACH PLACE BELONGS TO: a place with none (or none that is on) is dropped, so Messenger and Threads places never show on a Facebook-only plan.
        const places = insights.items[c.id]?.placements?.filter((p) => p.apps === undefined || p.apps.some((a) => onKeys.includes(a)));
        const bad = (places ?? []).filter((p) => !p.fits);
        const app = c.platform === "meta" ? metaAppsWords(onKeys) : adPlatformName(c.platform);
        return (
          <PlanRow
            key={c.id}
            title={c.headlines[0] ?? c.bodyTexts[0] ?? "Ad"}
            note={<>
              <span className="block">{app}{places && places.length > 0 ? ` · ${placesWords(places)}` : ""}</span>
              {c.preflight && c.preflight.decision !== "allow" && <span className="block">Policy check: {c.preflight.summary || (c.preflight.decision === "block" ? "This ad cannot run as written." : "Some wording needs a look before this ad runs.")}</span>}
              {c.preflight?.decision === "allow" && <span className="block">Passed the policy check.</span>}
              {(c.policyChanges ?? []).map((p, i) => <span key={`${p.field}:${p.before}:${p.after}:${i}`} className="block">{p.sentence}</span>)}
              {bad.length > 0 && <span className="block">Does not fit: {bad.slice(0, 2).map((p) => `${p.label}, ${(p.issues[0] ?? "does not fit").toLowerCase()}`).join("; ")}.</span>}
            </>}
            action={c.preflight?.decision === "block" ? <StatusPill tone="crit">Blocked</StatusPill> : c.preflight && c.preflight.decision !== "allow" ? <StatusPill tone="high">Check</StatusPill> : bad.length > 0 ? <StatusPill tone="med">Check</StatusPill> : !insights.items[c.id] && insights.isError ? <StatusPill tone="med">Not checked</StatusPill> : insights.isPending ? undefined : <StatusPill tone="ok">Approved</StatusPill>}
          />
        );
      })}
      {insights.isError && shown.length > 0 && <div className="px-4 py-3"><ErrorState what="ad sizes" reason="They could not be checked just now, so no ad is marked as fitting." onRetry={() => insights.refetch()} /></div>}
      <MoreVersionsRow plan={plan} />
      <PlanRow note="Every ad has a version for each place it shows. Copy is checked against each channel's rules and your blocked words when Peakhour writes it." />
    </PlanCard>
  );
}

/** 6. Offer (optional). */
export function OfferCard({ plan, update, offerCheck, checkStale = false }: Pick<SectionProps, "plan" | "update"> & { offerCheck?: PreflightCheck; checkStale?: boolean }) {
  return (
    <PlanCard num={6} title="Offer" right="optional">
      {offerCheck && <CheckRow check={offerCheck} stale={checkStale} />}
      <div className="space-y-2 px-4 py-3 text-sm">
        <OfferFields offer={plan.offer} text={plan.brief.offer ?? ""} currency={plan.currency} onChange={({ offer, text }) => update({ ...(offer && offer.kind !== "none" ? { offer } : { offer: undefined }), brief: { ...plan.brief, offer: text } })} />
        <p className="text-muted-foreground">An offer is checked against your product margin before it starts.</p>
      </div>
    </PlanCard>
  );
}

/** 7. Where people land. */
export function LandCard({ plan, update, cover, landingCheck, checkStale = false }: Pick<SectionProps, "plan" | "update"> & { cover?: CoverRead; landingCheck?: PreflightCheck; checkStale?: boolean }) {
  const ok = /^https:\/\/[^\s/]+\.[^\s]+$/i.test(plan.landingUrl.trim());
  const stock = cover?.hasProducts && !cover.isPending && !cover.isError ? landingStock(cover.data) : null;
  // ★A KEPT ANSWER FROM BEFORE THE SAVE IS DIMMED AND MARKED, never shown at full strength while the stock is read again
  const stockStale = !!cover?.isPlaceholderData;
  return (
    <PlanCard id="plan-landing" num={7} title="Where people land">
      {landingCheck && <CheckRow check={landingCheck} stale={checkStale} />}
      <PlanRow lead={<Check className="size-4 text-success" aria-hidden />} note="Every ad link is tagged with where it came from (the channel and the ad), so an order can be traced back to the ad that brought it. A tag already on your page address is kept." />
      {stock && <div className={cn(stockStale && "opacity-60")} data-stale={stockStale ? "" : undefined}><PlanRow lead={stock.state === "ok" ? <Check className="size-4 text-success" aria-hidden /> : <AlertTriangle className={cn("size-4", stock.state === "out" ? "text-destructive" : "text-warning")} aria-hidden />} title={stockStale ? `${stock.text} (reading again)` : stock.text} note={stock.state === "ok" ? "Every product in this plan is counted and in stock." : stock.state === "out" ? "An ad for it would send shoppers to a product they cannot buy." : "Peakhour cannot say these products are in stock."} /></div>}
      <div className="space-y-1 px-4 py-3 text-sm">
        <Field className="block space-y-1">
          <FieldLabel className="font-medium">Page address</FieldLabel>
          <SdkInput inputMode="url" value={plan.landingUrl} onValueChange={(v) => update({ landingUrl: v })} placeholder="https://" aria-invalid={plan.landingUrl.trim() !== "" && !ok} className={INPUT_CLS} />
        </Field>
        {plan.landingUrl.trim() !== "" && !ok ? <p className="text-destructive-on-tint">Use a full address that starts with https://.</p> : <p className="text-muted-foreground">The page every ad sends people to. Start checks that the page opens. How fast it loads on a phone is not measured.</p>}
      </div>
    </PlanCard>
  );
}

/** 8. How it is measured. */
/**
 * ★The held-back region is the business's own running geo holdout, picked by Start (`ensureHoldoutRegion`), never a place typed here: a typed place was ignored by Meta and Google and
 * refused by X. This row says what the pre-flight check says about it (`holdoutCheck`), so the page and Start agree.
 */
export function MeasuredCard({ plan, update, holdoutCheck }: Pick<SectionProps, "plan" | "update"> & { holdoutCheck?: PreflightCheck }) {
  const result = goalByKey(plan.brief.goal).result;
  return (
    <PlanCard num={8} title="How it is measured" right={<Link className="underline" href="/dashboard/growth/campaigns/tracking">Tracking</Link>}>
      <PlanRow lead={<Check className="size-4 text-success" aria-hidden />} title={`Results are counted as ${result}`} note="Each order has one owner: a paid click, then a tagged link from a post or email, then the store." />
      <PlanRow title="Hold out a region for the whole campaign" note="Comparing it with similar places shows how many orders the ads caused, not just touched. Saved with the plan." action={<SwitchControl label="Hold out a region" checked={plan.holdout} onChange={(v) => update({ holdout: v })} />} />
      {plan.holdout && (
        <PlanRow
          title={holdoutCheck?.text ?? plan.holdoutRegion?.label ?? "The region is chosen when you start"}
          note={holdoutCheck?.detail ?? "Peakhour uses the region your business already holds back, so the comparison is the same one Home shows. Nothing is typed here."}
        />
      )}
    </PlanCard>
  );
}

