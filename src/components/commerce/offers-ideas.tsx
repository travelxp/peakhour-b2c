"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { useApproveOffer, useDismissOfferIdea } from "@/hooks/use-commerce-offers";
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
  offerApproveFailure,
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

/** The offers waiting on a yes (T2): the list on the left, the decision on the right. */
export function WaitingIdeas({ ideas, codeWriting, canDecide }: { ideas: WaitingOfferIdea[]; codeWriting: "on" | "stage"; canDecide: boolean }) {
  const { formatNumber, formatRelativeTime } = useLocale();
  if (ideas.length === 0) return <EmptyState title={NO_IDEAS_TITLE} text={NO_IDEAS_TEXT} />;
  return (
    <div className="flex flex-col gap-3">
      {!canDecide && <p role="note" data-slot="role-notice" className="text-sm text-muted-foreground">{READ_ONLY_LINE}</p>}
      <QueueSplit
        items={ideas}
        itemKey={(i) => i.id}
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
        renderDetail={(i) => <IdeaDetail key={i.id} idea={i} codeWriting={codeWriting} canDecide={canDecide} />}
      />
    </div>
  );
}

function IdeaDetail({ idea, codeWriting, canDecide }: { idea: WaitingOfferIdea; codeWriting: "on" | "stage"; canDecide: boolean }) {
  const { formatNumber, formatDateTime } = useLocale();
  const { canAct } = useCommerceAccess();
  const store = useActiveStore();
  const approve = useApproveOffer();
  const dismiss = useDismissOfferIdea();
  const [reach, setReach] = useState<OfferReach>("automatic");
  const [channels, setChannels] = useState<string[]>(DEFAULT_CHANNELS);
  const [confirming, setConfirming] = useState(false);

  const codeOff = codeOffReason(idea, codeWriting);
  const withdrawn = idea.withdrawn !== null;
  const needsChannel = reach === "code" && channels.length === 0;
  const busy = approve.isPending || dismiss.isPending;
  const duration = durationWords(idea.durationHours);
  const placeNames = listWords(CODE_CHANNELS.filter((c) => channels.includes(c.key)).map((c) => c.label));
  const where = store.store?.shopDomain ? `On ${store.store.shopDomain}` : "On your store";
  const discount = idea.depthPercent === null ? "The discount" : `${idea.depthPercent}% off`;

  const run = () =>
    approve.mutate(
      { id: idea.id, reach, codeChannels: reach === "code" ? channels : undefined },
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
      <Row label={ideaFacts(idea)} text={idea.subtitle} />
      {idea.reason && <Row label="Why" text={idea.reason} />}
      {idea.criticLine && <Row label="A reviewer's note" text={idea.criticLine} />}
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
            <PriceButton size="sm" price={0} disabled={!canDecide || busy || needsChannel} title={canDecide ? undefined : DECIDER_REASON} onClick={() => setConfirming(true)}>
              {approve.isPending ? "Approving…" : "Approve"}
            </PriceButton>
            <Button size="sm" variant="outline" disabled={!canAct || busy} title={canAct ? undefined : SAFETY_REASON} onClick={() => dismiss.mutate({ id: idea.id }, { onSuccess: () => toast.success("Not now. It won't be suggested again."), onError: () => toast.error("Couldn't update that.", { description: "Nothing was changed. Try again." }) })}>
              Not now
            </Button>
          </div>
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
            ? `${idea.title}: ${discount} for shoppers who use a code from ${placeNames}. Nobody gets the discount without a code.`
            : `${idea.title}: ${discount} at checkout, automatically. Nobody types a code.`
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
