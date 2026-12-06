"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { ChannelLogo, ChannelLogoStack } from "@/components/console/channel-logo";
import { EmptyState, ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { channelName } from "@/lib/channel-catalogue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Input as SdkInput } from "@ui-sdk/react/input";
import { growthApi } from "@/lib/api/growth";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import { useAuth } from "@/providers/auth-provider";
import { useAudienceSets } from "@/hooks/use-audience-library";
import { cn } from "@/lib/utils";
import {
  PLAN_APPS, PLAN_GOALS, activeApps, dailySpend, goalByKey, planDays, profitGuardReason, sharePercents, splitBudget, toggleApp,
  type CampaignPlan, type ConnectionMap, type PlanHoldoutRegion, type PlanAppKey, type ProfitGuardAnswer,
} from "@/lib/api/campaign-plan";
import { settingsChannelForApp } from "@/lib/channel-settings-spec";
import { PlanCard, PlanRow } from "./ui-bits";
import { AmountField, DayField, PillButton, SwitchControl } from "./sdk-controls";
import { OfferFields } from "./plan-pickers";
import { ChoiceSelect, EditorField, INPUT_CLS } from "./setting-editors/parts";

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

const APP_NAME: Record<PlanAppKey, string> = {
  instagram: "Instagram", facebook: "Facebook", messenger: "Messenger", threads: "Threads", whatsapp_status: "WhatsApp Status",
  google_search: "Google Search", google_shopping: "Google Shopping", youtube: "YouTube", linkedin: "LinkedIn", x: "X", tiktok: "TikTok",
};
export function appName(k: PlanAppKey): string {
  return channelName(k) || APP_NAME[k];
}

export interface GuardRead {
  data: ProfitGuardAnswer | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

/** 1. Goal. The most you will pay per order is the profit guard's number (CA-4), worked out from the store's own margin; with nothing to work it from it says so, never a made-up figure. */
export function GoalCard({ plan, update, guard, money }: Pick<SectionProps, "plan" | "update"> & { guard: GuardRead; money: (n: number) => string }) {
  const [open, setOpen] = React.useState(false);
  const goal = goalByKey(plan.brief.goal);
  return (
    <PlanCard num={1} title="Goal and the most you will pay" right={<Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>Change</Button>}>
      <PlanRow lead={<Check className="size-4 text-success" aria-hidden />} title={`More ${goal.result}${plan.brief.text ? `: ${plan.brief.text}` : ""}`} note="Counted from your connected accounts" />
      {open && (
        <div role="group" aria-label="Goal" className="flex flex-wrap gap-2 px-4 py-3">
          {PLAN_GOALS.map((g) => (
            <button key={g.key} type="button" aria-pressed={g.key === plan.brief.goal} onClick={() => update({ brief: { ...plan.brief, goal: g.key } })} className={cn("rounded-full border px-3 py-1 text-sm", g.key === plan.brief.goal ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{g.label}</button>
          ))}
        </div>
      )}
      <div className="px-4 py-3">
        {guard.isPending ? <LoadingState shape="list" label="Working out the most you can pay per order" /> : guard.isError ? <ErrorState what="the most you will pay per order" onRetry={guard.refetch} /> : guard.data?.limitPerOrder == null ? (
          <NotAvailableYet what={profitGuardReason(guard.data?.reason)} title="The most you will pay per order" />
        ) : (
          <div className="space-y-0.5 text-sm">
            <p><b className="text-base">{money(guard.data.limitPerOrder)}</b> <span className="text-muted-foreground">is the most you can pay to win one order and still keep a margin.</span></p>
            {guard.data.basis && <p className="text-micro text-muted-foreground">Your average margin per order over the last {guard.data.basis.windowDays} days, from {guard.data.basis.orders} {guard.data.basis.orders === 1 ? "order" : "orders"}.{guard.data.basis.uncostedShare > 0 ? ` ${Math.round(guard.data.basis.uncostedShare * 100)}% of those sales had no product cost recorded, so the real limit may be higher.` : ""}</p>}
          </div>
        )}
      </div>
    </PlanCard>
  );
}

/** 2. Budget and dates. */
export function BudgetCard({ plan, update, money }: SectionProps) {
  const days = planDays(plan.startDate, plan.endDate);
  const daily = dailySpend(plan.budget, plan.startDate, plan.endDate);
  return (
    <PlanCard num={2} title="Budget and dates">
      <div className="grid gap-3 px-4 py-3 sm:grid-cols-3">
        <AmountField label={`Total budget (${plan.currency})`} value={plan.budget || null} min={0} placeholder="For the whole campaign" onChange={(v) => update({ budget: Math.max(0, Math.round(v ?? 0)) })} />
        <DayField label="Starts" value={plan.startDate} onChange={(v) => update({ startDate: v })} />
        <DayField label="Ends" value={plan.endDate} min={plan.startDate} onChange={(v) => update({ endDate: v })} />
      </div>
      <PlanRow
        title={plan.budget > 0 && days > 0 ? `${money(plan.budget)} over ${days} ${days === 1 ? "day" : "days"}` : "Set a budget and dates"}
        note={daily > 0 ? `About ${money(daily)} a day to start. Ad spend is billed by each channel in its own ad account.` : "A budget above zero and an end date after the start are needed to start."}
      />
      <PlanRow title="End early if products run low on stock" note="Saved with the plan. Peakhour cannot read stock levels for this plan yet." action={<SwitchControl label="End early if products run low on stock" checked={plan.stockGuard} onChange={(v) => update({ stockGuard: v })} />} />
    </PlanCard>
  );
}

/** 3. Where it runs: one switch per app, the logo, and the budget share. Turning one on or off moves shares; the total never changes. */
export function WhereCard({ plan, update, money, connections }: SectionProps & { connections: ConnectionMap | null }) {
  const on = activeApps(plan);
  const parts = splitBudget(plan.budget, on);
  const pct = sharePercents(plan.budget, on);
  const mix = on.map((k) => `${appName(k)} ${pct[k] ?? 0} percent`).join(", ");
  const set = (k: PlanAppKey, v: boolean) => update({ apps: toggleApp(plan, k, v).apps });
  const main = PLAN_APPS.filter((a) => !a.minor && !a.unavailable);
  const minor = PLAN_APPS.filter((a) => a.minor);
  const tiktok = PLAN_APPS.find((a) => a.unavailable);
  return (
    <PlanCard num={3} title="Where it runs" right="recommended by Peakhour · turn any channel on or off">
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
      <PlanRow note="Instagram and Facebook share one budget in your Meta ad account. Meta moves it between the two each day, so the split is an estimate; turn either one off to run on just the other." />
      {tiktok && (
        <PlanRow lead={<span className="opacity-40"><ChannelLogo channel="tiktok" showName={false} size={20} /></span>} title={<span className="text-muted-foreground">TikTok</span>} note="Not available yet" action={<StatusPill tone="med">Not available</StatusPill>} />
      )}
      <PlanRow title="Move money between channels each week, toward the cheapest results" note="Saved with the plan, within your limits. Raises are at most 20% a step; cuts happen at once." action={<SwitchControl label="Move money between channels each week" checked={plan.rebalance} onChange={(v) => update({ rebalance: v })} />} />
      <PlanRow note={`Turning a channel off moves its share to the others; turning one on takes a share from them. The total stays ${money(plan.budget)}.`} />
    </PlanCard>
  );
}

/** 4. Who sees it: the audience sets the library already holds. */
export function WhoCard({ plan, update }: Pick<SectionProps, "plan" | "update">) {
  const sets = useAudienceSets({});
  const chosen = new Set(plan.audienceIds);
  const flip = (id: string) => update({ audienceIds: chosen.has(id) ? plan.audienceIds.filter((x) => x !== id) : [...plan.audienceIds, id] });
  return (
    <PlanCard num={4} title="Who sees it" right={<Link className="underline" href="/dashboard/growth/campaigns/audiences">Audiences</Link>}>
      <div className="space-y-2 px-4 py-3">
        {sets.isError ? <ErrorState what="your audiences" onRetry={() => void sets.refetch()} /> : !sets.data ? <p className="text-sm text-muted-foreground">Loading your audiences</p> : sets.data.sets.length === 0 ? (
          <EmptyState title="No audiences yet" text="Peakhour describes who sees the ads from your business profile. Add one in Audiences, or start without one." action={<Button asChild size="sm" variant="outline"><Link href="/dashboard/growth/campaigns/audiences">Open Audiences</Link></Button>} />
        ) : (
          <div role="group" aria-label="Audiences" className="flex flex-wrap gap-2">
            {sets.data.sets.slice(0, 12).map((s) => (
              <button key={s.id} type="button" aria-pressed={chosen.has(s.id)} onClick={() => flip(s.id)} className={cn("rounded-full border px-3 py-1 text-sm", chosen.has(s.id) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{s.name}</button>
            ))}
          </div>
        )}
        <p className="text-sm text-muted-foreground">One description, turned into each channel&rsquo;s own audience. Customer lists are used only for customers who agreed to marketing, and are scrambled before they leave Peakhour.</p>
      </div>
    </PlanCard>
  );
}

/** 5. The ads: the approved creatives for the channels in the plan. Review and approval live in Ad creatives. */
export function AdsCard({ plan }: Pick<SectionProps, "plan">) {
  const q = useQuery({ queryKey: ["growth-creatives", "approved-by-channel"], queryFn: () => growthApi.listCreatives({ status: ["approved", "deployed"], limit: 100 }), staleTime: 60_000, retry: false });
  const channels = new Set(PLAN_APPS.filter((a) => plan.apps[a.key]?.on).map((a) => settingsChannelForApp(a.key)));
  const shown = (q.data?.creatives ?? []).filter((c) => c.approvalState === "approved" && channels.has(c.platform === "google_ads" ? "google" : (c.platform as never))).slice(0, 5);
  return (
    <PlanCard num={5} title="The ads" right={<Link className="underline" href="/dashboard/growth/campaigns/creatives">Ad creatives</Link>}>
      {q.isError ? <div className="px-4 py-3"><ErrorState what="your ads" onRetry={() => void q.refetch()} /></div> : !q.data ? <PlanRow note="Loading your ads" /> : shown.length === 0 ? (
        <PlanRow title="No approved ad for these channels yet" note="Approve one in Ad creatives, or make one in Studio. A plan can be drafted without them, but it cannot start." action={<Button asChild size="sm" variant="outline"><Link href="/dashboard/growth/campaigns/creatives">Review ads</Link></Button>} />
      ) : shown.map((c) => <PlanRow key={c.id} title={c.headlines[0] ?? c.bodyTexts[0] ?? "Ad"} note={`${c.platform === "meta" ? "Instagram and Facebook" : c.platform === "google_ads" ? "Google" : c.platform === "linkedin" ? "LinkedIn" : "X"}`} action={<StatusPill tone="ok">Approved</StatusPill>} />)}
      <PlanRow note="Every ad has a version for each place it shows. Copy is checked against each channel's rules." />
    </PlanCard>
  );
}

/** 6. Offer (optional). */
export function OfferCard({ plan, update }: Pick<SectionProps, "plan" | "update">) {
  return (
    <PlanCard num={6} title="Offer" right="optional">
      <div className="space-y-2 px-4 py-3 text-sm">
        <OfferFields offer={plan.offer} text={plan.brief.offer ?? ""} currency={plan.currency} onChange={({ offer, text }) => update({ ...(offer && offer.kind !== "none" ? { offer } : { offer: undefined }), brief: { ...plan.brief, offer: text } })} />
        <p className="text-muted-foreground">An offer is checked against your product margin before it starts.</p>
      </div>
    </PlanCard>
  );
}

/** 7. Where people land. */
export function LandCard({ plan, update }: Pick<SectionProps, "plan" | "update">) {
  const ok = /^https:\/\/[^\s/]+\.[^\s]+$/i.test(plan.landingUrl.trim());
  return (
    <PlanCard num={7} title="Where people land">
      <div className="space-y-1 px-4 py-3 text-sm">
        <label className="block space-y-1"><span className="font-medium">Page address</span>
          <Input inputMode="url" value={plan.landingUrl} onChange={(e) => update({ landingUrl: e.target.value })} placeholder="https://" aria-invalid={plan.landingUrl.trim() !== "" && !ok} />
        </label>
        {plan.landingUrl.trim() !== "" && !ok ? <p className="text-destructive-on-tint">Use a full address that starts with https://.</p> : <p className="text-muted-foreground">The page every ad sends people to. Whether it is in stock and how fast it loads is not checked yet.</p>}
      </div>
    </PlanCard>
  );
}

/** 8. How it is measured. */
const HOLDOUT_LABEL_MAX = 200;

/** A key for a place name in any script: its letters and digits, lower case, joined by dashes. A name with none (only symbols) gets a short hash, so the key is never empty. At most 80 characters, as the api takes. */
export function holdoutRegionKey(label: string): string {
  const words = label.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const key = words.join("-").slice(0, 80);
  if (key) return key;
  let h = 5381;
  for (const ch of label) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0;
  return `region-${h.toString(36)}`;
}

/** The region held out. There is no region search to read, so a country code and the place's name are typed; the key is the name in lower case with dashes. */
export function HoldoutRegionPicker({ region, onChange }: { region?: PlanHoldoutRegion; onChange: (r: PlanHoldoutRegion | undefined) => void }) {
  const [label, setLabel] = React.useState(region?.label ?? "");
  const [country, setCountry] = React.useState(region?.country ?? "");
  const push = (l: string, c: string) => {
    const name = l.trim().slice(0, HOLDOUT_LABEL_MAX);
    const code = c.trim().toUpperCase();
    if (name && /^[A-Z]{2}$/.test(code)) onChange({ country: code, regionKey: holdoutRegionKey(name), label: name });
    else if (!name && !code) onChange(undefined);
  };
  return (
    <div className="flex flex-wrap items-start gap-3 py-2">
      <EditorField label="Hold out region" hint="The place to leave out, for example Thrissur.">
        <SdkInput value={label} maxLength={HOLDOUT_LABEL_MAX} placeholder="Thrissur" className={INPUT_CLS} onValueChange={(v) => { setLabel(v); push(v, country); }} />
      </EditorField>
      <EditorField label="Hold out country" hint="Two letters, for example IN.">
        <SdkInput value={country} maxLength={2} placeholder="IN" className={INPUT_CLS} onValueChange={(v) => { setCountry(v); push(label, v); }} />
      </EditorField>
    </div>
  );
}

export function MeasuredCard({ plan, update }: Pick<SectionProps, "plan" | "update">) {
  const result = goalByKey(plan.brief.goal).result;
  return (
    <PlanCard num={8} title="How it is measured" right={<Link className="underline" href="/dashboard/growth/campaigns/tracking">Tracking</Link>}>
      <PlanRow lead={<Check className="size-4 text-success" aria-hidden />} title={`Results are counted as ${result}`} note="Each order has one owner: a paid click, then a tagged link from a post or email, then the store." />
      <PlanRow title="Hold out a region for the whole campaign" note="Comparing it with similar places shows how many orders the ads caused, not just touched. Saved with the plan." action={<SwitchControl label="Hold out a region" checked={plan.holdout} onChange={(v) => update({ holdout: v })} />} />
      {plan.holdout && <HoldoutRegionPicker region={plan.holdoutRegion} onChange={(r) => update({ holdoutRegion: r })} />}
    </PlanCard>
  );
}

