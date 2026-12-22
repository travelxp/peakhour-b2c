"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { ItemGone } from "@/components/console/item-gone";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { useApproveOffer, useDismissOfferIdea, useOfferIdeaCheck } from "@/hooks/use-commerce-offers";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { Input } from "@/components/ui/input";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useLocale } from "@/hooks/use-locale";
import { useActiveStore } from "@/providers/active-store-provider";
import { approvalToast, SAFETY_REASON, DECIDER_REASON } from "@/lib/commerce-decide";
import {
  CODE_CHANNELS,
  codeOffReason,
  durationWords,
  ideaCostWords,
  listWords,
  marginWords,
  offerApproveFailure,
  otherDiscounts,
  runDaysWords,
  type OfferReach,
  type WaitingOfferIdea,
} from "@/lib/api/commerce-offers";

/** The two places a shopper can get an offer, and the first code places a merchant is offered (the design starts with WhatsApp and Email). */
const DEFAULT_CHANNELS = ["whatsapp", "email"];

export const NO_IDEAS_TITLE = "No offer ideas waiting";
export const NO_IDEAS_TEXT = "Peakhour looks for slow products every morning. When none is worth an offer it writes nothing and charges nothing.";
export const READ_ONLY_LINE = "Only an owner or admin can approve offers, stop them or add codes. Everyone sees every idea, what it cost and its codes, and can copy a code.";

/** "15% off for 7 days" with whatever is not known left out, never invented. */
export function ideaFacts(idea: Pick<WaitingOfferIdea, "depthPercent" | "durationHours" | "productCount">): string {
  const parts: string[] = [];
  parts.push(idea.depthPercent === null ? "Discount not set" : `${idea.depthPercent}% off`);
  const d = durationWords(idea.durationHours);
  if (d) parts.push(`for ${d}`);
  if (idea.productCount > 0) parts.push(`on ${idea.productCount} ${idea.productCount === 1 ? "product" : "products"}`);
  return parts.join(" ");
}

/** A value that follows `value` only after it has stopped changing for `ms`: a run of radio and checkbox presses asks the api once. */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** The api's own sentences end "Nothing was saved."; the screen says that once, in its own words. */
const plain = (s: string | null | undefined): string | null => (s ? s.replace(/\s*Nothing was saved\.?\s*$/, "") : null);

/** How long a reach or place press waits before the check is asked again. */
export const REACH_DEBOUNCE_MS = 600;

/** The offers waiting on a yes (T2): the list on the left, the decision on the right. */
export function WaitingIdeas({ ideas, codeWriting, canDecide, timezone = null }: { ideas: WaitingOfferIdea[]; codeWriting: "on" | "stage"; canDecide: boolean; timezone?: string | null }) {
  const { formatNumber, formatRelativeTime } = useLocale();
  if (ideas.length === 0) return <EmptyState title={NO_IDEAS_TITLE} text={NO_IDEAS_TEXT} />;
  return (
    <div className="flex flex-col gap-3">
      {!canDecide && <p role="note" data-slot="role-notice" className="text-sm text-muted-foreground">{READ_ONLY_LINE}</p>}
      <QueueSplit
        items={ideas}
        itemKey={(i) => i.id}
        strict
        renderUnlisted={() => <ItemGone what="offer idea" />}
        listLabel="Offer ideas waiting"
        renderItem={(i) => (
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 font-semibold">{i.title}</span>
              {i.createdAt && <span className="flex-none text-micro text-muted-foreground">{formatRelativeTime(i.createdAt)}</span>}
            </span>
            {i.reason && <span className="text-micro text-muted-foreground">{i.reason}</span>}
            <span className="text-micro text-muted-foreground">Written by Peakhour · {ideaCostWords(i, (n) => formatNumber(n, { maximumFractionDigits: 2 }))}</span>
          </span>
        )}
        // a fresh detail per idea: the picked reach, channels and any open confirm never carry to the next idea
        renderDetail={(i) => <IdeaDetail key={i.id} idea={i} codeWriting={codeWriting} canDecide={canDecide} timezone={timezone} />}
      />
    </div>
  );
}

function IdeaDetail({ idea, codeWriting, canDecide, timezone }: { idea: WaitingOfferIdea; codeWriting: "on" | "stage"; canDecide: boolean; timezone: string | null }) {
  const { formatNumber, formatDateTime, locale } = useLocale();
  const { canAct } = useCommerceAccess();
  const store = useActiveStore();
  const approve = useApproveOffer();
  const dismiss = useDismissOfferIdea();
  const [reach, setReach] = useState<OfferReach>("automatic");
  const [channels, setChannels] = useState<string[]>(DEFAULT_CHANNELS);
  const [confirming, setConfirming] = useState(false);
  // the discount being tried: the idea's own until the merchant applies another, which is checked again (margin, other discounts) before Approve is allowed
  const [depth, setDepth] = useState<number | null>(idea.depthPercent);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [now] = useState(() => new Date());
  // the run dates start at the idea's planned start while that is still ahead; otherwise it starts when it is approved, which is now
  const planned = idea.startsAt ? new Date(idea.startsAt) : null;
  const start = planned && !Number.isNaN(planned.getTime()) && planned.getTime() > now.getTime() ? planned : now;
  const changed = depth !== null && depth !== idea.depthPercent;
  const withdrawn = idea.withdrawn !== null;
  // a withdrawn idea is never checked: it cannot be approved, so there is nothing to ask the store
  // the reach and places are asked about once the merchant has stopped pressing (the api answers from its kept read of the store's discounts, so only the arithmetic is redone)
  const reachKey = `${reach}|${[...channels].sort().join(",")}`;
  const askedKey = useDebounced(reachKey, REACH_DEBOUNCE_MS);
  const settling = askedKey !== reachKey;
  const askedReach = (askedKey.split("|")[0] ?? "automatic") as OfferReach;
  const askedChannels = (askedKey.split("|")[1] ?? "").split(",").filter(Boolean);
  const check = useOfferIdeaCheck(idea.id, changed ? depth : undefined, !withdrawn, askedReach, askedChannels);
  const money = useCommerceMoney();
  const others = otherDiscounts(check);

  const codeOff = codeOffReason(idea, codeWriting);
  const needsChannel = reach === "code" && channels.length === 0;
  const busy = approve.isPending || dismiss.isPending;
  const duration = durationWords(idea.durationHours);
  const placeNames = listWords(CODE_CHANNELS.filter((c) => channels.includes(c.key)).map((c) => c.label));
  const where = store.store?.shopDomain ? `On ${store.store.shopDomain}` : "On your store";
  const discount = depth === null ? "The discount" : `${depth}% off`;
  // the most the margin and the store allow; null when the idea records no allowance (then only 1 to 50 is asked)
  const maxDepth = Math.min(50, idea.plan?.maxDepthPercent ?? 50);
  const maxKnown = idea.plan?.maxDepthPercent != null;
  // nothing from 1 up fits the margin: there is no discount to try
  const noLower = idea.plan?.noDepthFits === true || (maxKnown && maxDepth < 1);
  const draftNum = draft.trim() === "" ? null : Number(draft);
  const draftBad = draftNum === null || !Number.isInteger(draftNum) || draftNum < 1 || draftNum > maxDepth;
  const days = runDaysWords(start, idea.durationHours, timezone, locale);
  // the money: the fresh check when it has one, else the idea as it was proposed (only while the discount is unchanged)
  const fresh = check.data?.money ?? null;
  const plan = idea.plan;
  const priceLine = fresh
    ? { full: fresh.priceMinor, offer: fresh.offerPriceMinor, currency: fresh.currency }
    : !changed && plan?.price
      ? { full: plan.price.fullMinor, offer: plan.price.offerMinor, currency: plan.currency }
      : null;
  const marginLine = fresh ? marginWords(fresh, plan?.beforePaymentFees ?? false) : !changed && plan?.margin ? marginWords({ marginPct: plan.margin.leftPct, floorPct: plan.margin.floorPct }, plan.beforePaymentFees) : null;
  // the fresh figures keep the proposal's caveat: when the plan took no payment fee out, so has the check
  const spend = check.data?.spendLimitMinor ?? plan?.spendLimitMinor ?? null;
  const spendCurrency = fresh?.currency ?? plan?.currency ?? null;
  const detailLine = [marginLine, spend !== null && spendCurrency ? `discounts stop at ${money(spend, spendCurrency)} in all` : null].filter(Boolean).join(" · ");
  const headline = priceLine && priceLine.currency
    ? `${money(priceLine.full, priceLine.currency)} → ${money(priceLine.offer, priceLine.currency)}${duration ? ` for ${duration}` : ""}${days ? `, ${days}` : ""}`
    : ideaFacts({ ...idea, depthPercent: depth });
  const wouldRefuse = plain(check.data?.wouldRefuse);
  // a changed discount is held until its own check has answered in full: pending, failed or unread is "not yet", never "fine"
  // (no money with no refusal is an answer too: nothing to hold on). A changed discount also waits for the store read; a code offer waits for the codes to be judged.
  const checkRunning = check.isPending || check.isFetching;
  const checkFailed = check.isError && !check.isFetching;
  const storeUnread = check.data?.conflicts === null || check.data?.conflicts?.state === "not_checked";
  const checkUnsettled = settling || ((changed || reach === "code") && (checkRunning || checkFailed)) || (changed && !checkRunning && storeUnread);
  const unappliedDraft = editing && draft.trim() !== (depth === null ? "" : String(depth));
  const cannotApprove = idea.cannotApprove ?? null;
  const wontPass = fresh?.belowFloor === true || check.data?.blocked != null || wouldRefuse !== null || cannotApprove !== null;
  const held = wontPass || checkUnsettled || unappliedDraft;
  const heldWhy = cannotApprove ?? wouldRefuse ?? (check.data?.blocked ? "Change the discount or stop the other one first." : checkFailed ? "The check did not finish. Use Check again." : unappliedDraft ? "Check the discount you typed, or cancel, first." : settling ? "Waiting a moment while you choose." : checkUnsettled ? (checkRunning ? "Checking this offer. Approve opens when it is done." : "Wait for the new discount to be checked.") : fresh?.belowFloor ? "Change the discount first." : undefined);
  const applyDepth = () => {
    if (draftBad || draftNum === null) return;
    setDepth(draftNum);
    setEditing(false);
  };

  const run = () =>
    approve.mutate(
      { id: idea.id, reach, codeChannels: reach === "code" ? channels : undefined, ...(changed && depth !== null ? { editedDiscount: depth } : {}) },
      {
        onSuccess: (answer) => {
          const t = approvalToast(answer);
          if (t.tone === "success") toast.success(t.title, { description: t.description });
          else toast.info(t.title, { description: t.description });
        },
        onError: (e) => toast.error("Couldn't approve that.", { description: offerApproveFailure(e) }),
      },
    );

  const toggle = (key: string, on: boolean) => setChannels((cur) => (on ? [...cur.filter((k) => k !== key), key] : cur.filter((k) => k !== key)));

  return (
    <section data-slot="offer-idea" aria-label={idea.title} className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="min-w-0 font-display text-base font-semibold">{idea.title}</h2>
        {withdrawn ? <StatusPill tone="med">Withdrawn</StatusPill> : <StatusPill tone="gold">Waiting on you</StatusPill>}
      </div>
      <Row label={headline} text={[idea.subtitle, detailLine].filter(Boolean).join(" · ") || null} />
      {idea.reason && <Row label="Why" text={idea.reason} />}
      {!withdrawn && (
        <div data-slot="other-discounts" className="flex items-start justify-between gap-2 text-sm">
          <div className="flex min-w-0 flex-col gap-0.5">
            <b>Other discounts</b>
            <span className="text-micro text-muted-foreground" role={others.state === "checking" ? "status" : undefined}>{others.text}</span>
            {(others.state === "failed" || others.state === "not_checked") && (
              <span><Button size="sm" variant="outline" disabled={check.isFetching} onClick={() => void check.refetch()}>{check.isFetching ? "Checking…" : "Check again"}</Button></span>
            )}
          </div>
          {others.pill && others.tone && <StatusPill tone={others.tone}>{others.pill}</StatusPill>}
        </div>
      )}
      {idea.criticLine && <Row label="A reviewer's note" text={idea.criticLine} />}
      {!withdrawn && (cannotApprove ?? wouldRefuse) && (cannotApprove ?? wouldRefuse) !== plain(check.data?.blocked) && (
        <p role="status" data-slot="cannot-approve" className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
          This can&apos;t be approved as it stands. {cannotApprove ?? wouldRefuse}{" "}
          {!cannotApprove && <Button size="sm" variant="outline" disabled={check.isFetching} onClick={() => void check.refetch()}>{check.isFetching ? "Checking…" : "Check again"}</Button>}
        </p>
      )}
      {withdrawn && (
        <p role="status" className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
          This idea was withdrawn, so it can&apos;t be approved. {idea.withdrawn}
        </p>
      )}
      <div className="flex flex-col gap-0.5 text-sm">
        <span className="text-micro text-muted-foreground">What this idea cost</span>
        <b>{ideaCostWords(idea, (n) => formatNumber(n, { maximumFractionDigits: 2 }))}</b>
        <span className="text-micro text-muted-foreground">
          {idea.createdAt ? `Charged when Peakhour wrote it, ${formatDateTime(idea.createdAt)}.` : "Charged when Peakhour wrote it."} Approving or saying Not now is free.
        </span>
      </div>

      {!withdrawn && (
        <>
          <fieldset className="flex flex-col gap-2" disabled={!canDecide || busy}>
            <legend className="mb-1 text-sm font-semibold">How shoppers get it</legend>
            <RadioGroup value={reach} onValueChange={(v) => setReach(v as OfferReach)} aria-label="How shoppers get it" className="gap-2.5">
              <div className="flex items-start gap-2">
                <RadioGroupItem value="automatic" id={`reach-auto-${idea.id}`} className="mt-0.5" />
                <Label htmlFor={`reach-auto-${idea.id}`} className="flex flex-col items-start gap-0 font-normal">
                  <b className="font-semibold">Automatic</b>
                  <span className="text-micro text-muted-foreground">The discount applies at checkout. Nobody types a code.</span>
                </Label>
              </div>
              <div className="flex items-start gap-2">
                <RadioGroupItem value="code" id={`reach-code-${idea.id}`} disabled={codeOff !== null} aria-describedby={codeOff ? `reach-code-why-${idea.id}` : undefined} className="mt-0.5" />
                <Label htmlFor={`reach-code-${idea.id}`} className="flex flex-col items-start gap-0 font-normal">
                  <b className="font-semibold">With a code</b>
                  <span className="text-micro text-muted-foreground">Shoppers type a code. Give each place its own code to see where orders came from.</span>
                  {codeOff && <span id={`reach-code-why-${idea.id}`} className="text-micro text-muted-foreground">{codeOff}</span>}
                </Label>
              </div>
            </RadioGroup>
          </fieldset>

          {reach === "code" && codeOff === null && (
            <fieldset className="flex flex-col gap-2" disabled={!canDecide || busy}>
              <legend className="mb-1 text-sm font-semibold">Where each code is used</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {CODE_CHANNELS.map((c) => (
                  <div key={c.key} className="flex items-center gap-2">
                    <Checkbox id={`ch-${idea.id}-${c.key}`} checked={channels.includes(c.key)} onCheckedChange={(v) => toggle(c.key, v === true)} />
                    <Label htmlFor={`ch-${idea.id}-${c.key}`} className="text-sm font-normal">{c.label}</Label>
                  </div>
                ))}
              </div>
              <span className="text-micro text-muted-foreground">Peakhour makes one code for each place. The offer&apos;s spend limit is shared by all its codes, so it never gives away more. You can add your own code from Running.</span>
              {needsChannel && <span role="alert" className="text-micro text-destructive-on-tint">Pick at least one place for a code.</span>}
            </fieldset>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <PriceButton size="sm" price={0} disabled={!canDecide || busy || needsChannel || held} title={canDecide ? heldWhy : DECIDER_REASON} onClick={() => setConfirming(true)}>
              {approve.isPending ? "Approving…" : "Approve"}
            </PriceButton>
            <Button size="sm" variant="outline" disabled={!canAct || busy} title={canAct ? undefined : SAFETY_REASON} onClick={() => dismiss.mutate({ id: idea.id }, { onSuccess: () => toast.success("Not now. It won't be suggested again."), onError: () => toast.error("Couldn't update that.", { description: "Nothing was changed. Try again." }) })}>
              Not now
            </Button>
            {noLower ? (
              <span role="note" className="text-micro text-muted-foreground">No lower discount fits your margin</span>
            ) : (
            <Button size="sm" variant="ghost" aria-expanded={editing} disabled={!canDecide || busy} title={canDecide ? undefined : DECIDER_REASON} onClick={() => { setDraft(depth === null ? "" : String(depth)); setEditing((v) => !v); }}>
              Change the discount
            </Button>
            )}
          </div>
          {editing && (
            <div data-slot="change-discount" className="flex flex-col gap-1.5 rounded-md border bg-muted/30 px-3 py-2.5">
              <Label htmlFor={`depth-${idea.id}`} className="text-sm font-normal">Discount, percent off</Label>
              <div className="flex flex-wrap items-center gap-1.5">
                <Input id={`depth-${idea.id}`} className="w-24" inputMode="numeric" value={draft} aria-invalid={(draft !== "" && draftBad) || undefined} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyDepth(); } }} />
                <Button size="sm" disabled={draftBad} onClick={applyDepth}>Check this discount</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              </div>
              <span className={draft !== "" && draftBad ? "text-micro text-destructive-on-tint" : "text-micro text-muted-foreground"}>
                A whole number from 1 to {maxDepth}. {maxKnown ? `Your margin allows up to ${maxDepth}%. ` : ""}Peakhour works out the margin and checks your store&apos;s other discounts again before you can approve.
              </span>
            </div>
          )}
          {changed && !editing && (
            <p role="status" data-slot="depth-changed" className="text-micro text-muted-foreground">
              You changed the discount from {idea.depthPercent === null ? "the idea's own" : `${idea.depthPercent}%`} to {depth}%.{" "}
              <button type="button" className="underline underline-offset-2" onClick={() => setDepth(idea.depthPercent)}>Go back to {idea.depthPercent === null ? "the idea's own" : `${idea.depthPercent}%`}</button>
            </p>
          )}
          {!canDecide && <p data-slot="role-notice" className="text-micro text-muted-foreground">{DECIDER_REASON}</p>}
        </>
      )}
      {withdrawn && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" disabled={!canAct || busy} title={canAct ? undefined : SAFETY_REASON} onClick={() => dismiss.mutate({ id: idea.id }, { onSuccess: () => toast.success("Taken off your list."), onError: () => toast.error("Couldn't update that.", { description: "Nothing was changed. Try again." }) })}>
            Not now
          </Button>
        </div>
      )}

      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title={reach === "code" ? `Start this offer with ${channels.length} ${channels.length === 1 ? "code" : "codes"}?` : "Start this offer?"}
        what={
          reach === "code"
            ? `${idea.title}: ${discount} for shoppers who use a code from ${placeNames}${days ? `, ${days}` : ""}. Nobody gets the discount without a code.`
            : `${idea.title}: ${discount} at checkout${days ? `, ${days}` : ""}, automatically. Nobody types a code.`
        }
        where={where}
        stops={duration ? `Runs for ${duration} from when it starts, or until you stop it from Running.` : "Runs until its end date, or until you stop it from Running."}
        cost="No Peaks are used"
        confirmLabel="Start offer"
        onConfirm={run}
        pending={approve.isPending}
      />
    </section>
  );
}

function Row({ label, text }: { label: string; text?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5 text-sm">
      <b>{label}</b>
      {text ? <span className="text-micro text-muted-foreground">{text}</span> : null}
    </div>
  );
}
