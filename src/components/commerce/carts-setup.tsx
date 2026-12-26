"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { DryRunCard, LastTestUnread, StaleBanner, TestSender, lastTestWords } from "@/components/commerce/carts-ac-parts";
import { CartMessagePreview } from "@/components/commerce/carts-list";
import { useQueryClient } from "@tanstack/react-query";
import { recheckDryRun, useSaveWaSettings, useWaOverview } from "@/hooks/use-wa-marketing";
import { useLocale } from "@/hooks/use-locale";
import { buttonPointable, testFeeLine, stepNumber, consentFieldWarning, CONSENT_STEP_WORDS, consentStepState, setupBannerSentence, setupSteps, setupSummary, shopifyLinks, type SetupStep } from "@/lib/carts-ac";
import type { WaOverview } from "@/lib/wa-marketing";
import { cn } from "@/lib/utils";

/**
 * Commerce › Abandoned carts › Set up (owner approved 2026-12-23, after the Table Story test: a checkout left in Shopify showed nothing in Peakhour and nothing said why).
 * The four conditions in one place. Steps 1, 2 and 4 are read from Peakhour; step 3 (Shopify's WhatsApp checkout box) cannot be read through Shopify's API, so it turns done the first time a shopper's
 * consent arrives (`shopifyOptIn.seen`). ★ "Could not check" when that read failed: never "Not seen yet" for a read that did not happen.
 * Decided 2026-12-23: the Send switch is NOT locked behind step 3, a store whose returning shoppers already agreed can send from day one.
 */
export function CartsSetupPage() {
  return (
    <CommerceGate name="Abandoned carts">
      <StoreRequired what="Set up cart reminders"><SetupBody /></StoreRequired>
    </CommerceGate>
  );
}

function SetupBody() {
  const q = useWaOverview();
  const qc = useQueryClient();
  // ★ the button says "Checking…" only for its own press (review 2026-12-26), never for the 5 s status poll after a test send, which would grey it out and announce it again and again
  const [rechecking, setRechecking] = useState(false);
  const recheck = () => {
    setRechecking(true);
    void Promise.allSettled([q.refetch(), recheckDryRun(qc)]).then(() => setRechecking(false));
  };
  if (q.isPending) return <LoadingState shape="list" label="Checking your setup" />;
  // ★ error only when there is nothing to show (round 5): a failed background read keeps the page and what was typed
  if (!q.data) return <ErrorState what="your setup" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  if (!q.data.supported) return <p className="text-sm text-muted-foreground">Cart reminders work with Shopify stores. Connect a Shopify store to use them.</p>;
  // ★ Check again reads the dry run too: every blocker and the stop show in its card (review 2026-12-25)
  return (
    <>
      {q.isError && <StaleBanner onRetry={() => void q.refetch()} />}
      <SetupView data={q.data} checkedAt={q.dataUpdatedAt} onRecheck={recheck} rechecking={rechecking} />
    </>
  );
}

const PATH = ["Shopify admin", "Settings", "Checkout", "Marketing opt-in", "WhatsApp", "Checkout only", "Save"];

export function SetupView({ data, checkedAt, onRecheck, rechecking }: { data: WaOverview; checkedAt?: number; onRecheck: () => void; rechecking?: boolean }) {
  const r = data.recovery;
  const steps = setupSteps({ ready: r.ready, shopifyOptIn: r.shopifyOptIn, test: r.test, failed: r.failed });
  const sum = setupSummary(steps);
  const links = shopifyLinks(r.shopHandle);
  const { formatDateTime, formatRelativeTime } = useLocale();
  const stateOf = (k: SetupStep["key"]) => steps.find((s) => s.key === k)?.state;
  const sentence = setupBannerSentence(steps, r.shopifyConsentField);
  return (
    <div className="flex flex-col gap-4" data-setup="ready">
      <div role="status" data-setup-banner className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-4 text-sm">
        <span><b>{sum.complete ? `All ${sum.total} done.` : `${sum.done} of ${sum.total} done.`}</b> {sum.complete ? "" : sentence}</span>
        {checkedAt ? (
          <span className="flex items-center gap-2 text-micro text-muted-foreground">
            Steps checked {formatRelativeTime(new Date(checkedAt))}
            <Button type="button" variant="outline" size="sm" disabled={rechecking} onClick={onRecheck}>{rechecking ? "Checking…" : "Check again"}</Button>
          </span>
        ) : null}
      </div>
      {consentFieldWarning(r.shopifyConsentField) && (
        <p role="alert" data-consent-refused data-consent-field={r.shopifyConsentField} className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">{consentFieldWarning(r.shopifyConsentField)}</p>
      )}
      <section className="rounded-lg border bg-card px-4 py-1">
        <ol className="m-0 list-none p-0">
          <Row n={stepNumber(steps, "whatsapp") ?? 1} state={stateOf("whatsapp")} title="Connect WhatsApp" body={r.whatsappNumber ? `Reminders go from your own number: ${r.whatsappNumber}.` : "Reminders go from your own WhatsApp number."} />
          <Row n={stepNumber(steps, "template") ?? 2} state={stateOf("template")} title="Reminder message approved by Meta" body={`${stateOf("template") === "done" ? "Approved. " : ""}Peakhour wrote it; Meta must approve it before anything is sent.`} />
          {r.shopifyOptIn !== undefined && (
            <Row
              n={stepNumber(steps, "consent") ?? 3}
              state={consentStepState(r.shopifyOptIn) ?? "todo"}
              title="Ask shoppers for WhatsApp consent at checkout"
              body={'Shopify shows a "Send me offers on WhatsApp" box at checkout only when you turn it on. Peakhour can\'t change or read this setting, so we mark this step done when the first shopper agrees.'}
              right={<StatusPill tone={r.shopifyOptIn === null ? "med" : r.shopifyOptIn.seen ? "ok" : "high"}>{CONSENT_STEP_WORDS[consentStepState(r.shopifyOptIn) ?? "todo"]}</StatusPill>}
            >
              <ol className="my-2 flex list-none flex-wrap items-center gap-1 p-0 text-[0.8125rem]" aria-label="Where to find it in Shopify">
                {PATH.map((p, i) => (
                  <li key={p} className="flex items-center gap-1">
                    {i > 0 && <span aria-hidden className="text-muted-foreground">›</span>}
                    <span className="rounded-md bg-muted px-1.5 py-0.5">{p}</span>
                  </li>
                ))}
              </ol>
              {links ? <a className="text-sm underline" href={links.checkout} target="_blank" rel="noreferrer">Open checkout settings in Shopify ↗</a> : null}
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer font-semibold">The box still doesn&apos;t show at checkout?</summary>
                <ol className="mt-1.5 grid list-decimal gap-1 pl-5">
                  <li>Customer contact method is &ldquo;Phone number or email&rdquo; (same page, Customer contact). With &ldquo;Email&rdquo; only, shoppers are not asked for a phone up front.</li>
                  <li>Regions. If SMS opt-in is also on, &ldquo;Show WhatsApp instead of SMS&rdquo; decides where WhatsApp appears. Make sure your country is in the WhatsApp column.</li>
                  <li>Policies. Shopify asks for a terms of service and a privacy policy (Settings › Policies) before it collects phone consent.</li>
                  <li>The box appears after the shopper types a phone number, not before.</li>
                </ol>
                <p className="mt-1 text-micro text-muted-foreground">Shopify does not list every condition. These are the ones we know of.</p>
              </details>
              {r.shopifyOptIn?.seen && r.shopifyOptIn.lastAt ? <p className="mt-1 text-micro text-muted-foreground">Last seen {formatDateTime(r.shopifyOptIn.lastAt)}.</p> : null}
            </Row>
          )}
          {r.test !== undefined && (
            <Row
              n={stepNumber(steps, "test") ?? 4}
              state={stateOf("test")}
              title="Send yourself a test"
              body={r.failed?.test ? <LastTestUnread onRetry={onRecheck} /> : r.test ? lastTestWords(r.test, formatDateTime) : "Sends the reminder to the number in your own profile, so a test can never message a shopper."}
            >
              <div className="mt-2"><TestSender extras={r} onRetry={onRecheck} label={r.test && !r.failed?.test ? "Send again" : "Send a test to my number"} /></div>
            </Row>
          )}
        </ol>
      </section>
      <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
        <h2 className="font-display text-[0.9375rem] font-semibold">Who can get a reminder</h2>
        <ul className="m-0 grid list-none gap-2 p-0 text-sm">
          <li className="flex gap-2.5"><b className="w-4 flex-none text-center text-success-on-tint" aria-label="Yes">✓</b><span>Shoppers who ticked WhatsApp at an earlier checkout and placed that order. Shopify keeps their choice, and Peakhour reads it.</span></li>
          {buttonPointable(r.cartButton) && <li className="flex gap-2.5"><b className="w-4 flex-none text-center text-success-on-tint" aria-label="Yes">✓</b><span>Shoppers who tapped &ldquo;Get my cart on WhatsApp&rdquo; in your store, if you turn that button on. <Link className="underline" href="/dashboard/commerce/carts/button">Set it up</Link></span></li>}
          <li className="flex gap-2.5"><b className="w-4 flex-none text-center text-success-on-tint" aria-label="Yes">✓</b><span>Shoppers who messaged you START on WhatsApp.</span></li>
          <li className="flex gap-2.5"><b className="w-4 flex-none text-center text-destructive-on-tint" aria-label="No">✕</b><span>First-time shoppers who leave before paying. Shopify saves the WhatsApp box only when the shopper pays, and WhatsApp does not allow a reminder without consent. Shopify&apos;s own abandoned checkout email can still reach them: Shopify admin › Marketing › Automations.</span></li>
        </ul>
      </section>
      <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
        <h2 className="font-display text-[0.9375rem] font-semibold">The test message as the shopper sees it</h2>
        <CartMessagePreview />
        {r.test !== undefined && <p className="text-micro text-muted-foreground">{testFeeLine()}</p>}
      </section>
      <DryRunCard />
      <SendSwitch data={data} />
    </div>
  );
}

function Row({ n, state, title, body, right, children }: { n: number; state: SetupStep["state"] | undefined; title: string; body: React.ReactNode; right?: React.ReactNode; children?: React.ReactNode }) {
  const done = state === "done";
  return (
    <li className="grid grid-cols-[28px_minmax(0,1fr)_auto] gap-x-3 border-t py-3.5 first:border-t-0 max-sm:grid-cols-[28px_minmax(0,1fr)]" data-step={n} data-state={state}>
      <span className={cn("grid size-6 place-items-center rounded-full text-xs font-bold text-white", done ? "bg-success" : "bg-warning")} aria-hidden>{done ? "✓" : n}</span>
      <div className="min-w-0">
        <b className="block">{title}</b>
        <span className="block text-sm text-muted-foreground">{body}</span>
        {children}
      </div>
      <div className="max-sm:col-start-2">{right ?? (done ? <StatusPill tone="ok">Done</StatusPill> : state === "unknown" ? <StatusPill tone="med">Could not check</StatusPill> : <StatusPill tone="high">To do</StatusPill>)}</div>
    </li>
  );
}

/** "Send cart reminders": the same switch as on Abandoned carts, not locked behind step 3. Turning it off asks first (it stops messages already waiting). */
function SendSwitch({ data }: { data: WaOverview }) {
  const save = useSaveWaSettings();
  const [confirmOff, setConfirmOff] = useState(false);
  const on = data.settings.cartRecovery.enabled;
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex items-center gap-3">
        <Switch id="cs-enabled" checked={on} disabled={save.isPending} onCheckedChange={(v) => (v ? save.mutate({ cartRecovery: { enabled: true } }) : setConfirmOff(true))} />
        <Label htmlFor="cs-enabled" className="flex flex-col items-start gap-px">
          <span className="font-semibold">Send cart reminders</span>
          <span className="text-micro font-normal text-muted-foreground">You can switch this on before step 3 is done. Until shoppers start agreeing at checkout, most carts will show &ldquo;No WhatsApp consent&rdquo; on the Abandoned carts page.</span>
        </Label>
      </div>
      {save.isError && <p role="alert" className="text-sm text-destructive">{save.error instanceof Error ? save.error.message : "We could not save that."} Nothing was changed.</p>}
      <ConfirmAction
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title="Turn off cart reminders?"
        what="Peakhour stops sending cart reminders to shoppers who left a cart. Reminders already sent are not taken back."
        where="WhatsApp, on your store's number"
        stops="They stay off until you turn them on again."
        cost="No Peaks are used"
        confirmLabel="Turn off reminders"
        destructive
        pending={save.isPending}
        onConfirm={() => save.mutate({ cartRecovery: { enabled: false } }, { onSuccess: () => setConfirmOff(false) })}
      />
    </section>
  );
}
