"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOfferDate } from "@/components/commerce/offers-running";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useChangeOfferLimit, useOffers } from "@/hooks/use-commerce-offers";
import { useOwnOfferBudget, useSetOwnOfferBudget, type OfferBudgetShare, type OwnOfferBudgetView } from "@/hooks/use-own-offer-budget";
import { ApiError } from "@/lib/api";

/**
 * Commerce › Offers: the offer budget card (approved `offer-budget`, owner 2026-12-24): total, given, kept, free, each offer holding money, and Peakhour's suggestion or the merchant's own amount. It grew from the
 * "your own offer budget" row. Every figure is the api's; a figure that is not there is "Not known" or "couldn't be read" with a retry, never 0. Owner or admin changes; everyone else reads.
 */
export const BUDGET_TITLE = "Offer budget";
export const BUDGET_SUBTITLE = "the most your offers can give away in 30 days";
export const BUDGET_FOOT = "When an offer ends or you stop it, what it did not give away is free again. Ideas waiting for you keep nothing.";
export const OWN_BUDGET_OWNER_ONLY = "Only an owner or admin can change this. Ask an owner or admin.";
export const OWN_BUDGET_BAD_AMOUNT = "Enter an amount of at least 1.";
export const OWN_BUDGET_NO_CURRENCY = "Your store's currency isn't known yet, so a budget can't be set.";
export const OWN_BUDGET_SAVE_ERROR = "Couldn't save that. Try again in a moment.";
export const BUDGET_UNREADABLE = "Your offer budget couldn't be read.";

const MAX_MINOR = 2_147_483_647;

/** The typed major-unit amount to whole minor units; `null` = empty, `"bad"` = not an acceptable amount. `decimals` is the api's. */
export function parseBudgetInput(text: string, decimals: number): number | null | "bad" {
  const t = text.trim();
  if (t === "") return null;
  // a comma is only a thousands separator, in groups of three; "12,50" is refused, never read as 1250
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(t)) return "bad";
  const [whole, frac = ""] = t.replace(/,/g, "").split(".");
  if (frac.length > decimals) return "bad";
  const minor = Number(whole) * 10 ** decimals + Number(frac.padEnd(decimals, "0") || "0");
  if (!Number.isSafeInteger(minor) || minor < 10 ** decimals || minor > MAX_MINOR) return "bad";
  return minor;
}

function toInput(minor: number, decimals: number): string {
  return (minor / 10 ** decimals).toFixed(decimals);
}

/** The api's sentence for a refused save (it carries the figure), else a plain one. */
function saveFailure(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return OWN_BUDGET_OWNER_ONLY;
    if (e.status < 500 || e.code === "UNREADABLE") return e.message || OWN_BUDGET_SAVE_ERROR;
  }
  return OWN_BUDGET_SAVE_ERROR;
}

export function OfferBudgetCard() {
  const q = useOwnOfferBudget();
  const view = q.data;
  if (!view) {
    const status = (q.error as { status?: number } | null)?.status;
    // no store connected: the page says that itself
    if (status === 404 || status === 501) return null;
    return (
      <Frame>
        {q.isError ? <Unread onRetry={() => void q.refetch()} busy={q.isFetching} /> : <p role="status" className="text-sm text-muted-foreground">Reading your offer budget…</p>}
      </Frame>
    );
  }
  return (
    <Frame>
      {q.isError && (
        <p role="alert" data-slot="offer-budget-stale" className="flex flex-wrap items-center gap-2 text-sm">
          <span>This card couldn&apos;t be refreshed, so some figures may be old.</span>
          <Button type="button" size="sm" variant="outline" disabled={q.isFetching} onClick={() => void q.refetch()}>Try again</Button>
        </p>
      )}
      <Body view={view} onRetry={() => void q.refetch()} busy={q.isFetching} />
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <section id="offer-budget" aria-labelledby="offer-budget-title" data-slot="offer-budget" className="mb-4 flex scroll-mt-24 flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="offer-budget-title" className="font-display text-base font-semibold">{BUDGET_TITLE}</h2>
        <span className="text-micro text-muted-foreground">{BUDGET_SUBTITLE}</span>
      </div>
      {children}
    </section>
  );
}

function Unread({ onRetry, busy }: { onRetry: () => void; busy: boolean }) {
  return (
    <p role="alert" className="flex flex-wrap items-center gap-2 text-sm">
      <span>{BUDGET_UNREADABLE}</span>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onRetry}>Try again</Button>
    </p>
  );
}

function Body({ view, onRetry, busy }: { view: OwnOfferBudgetView; onRetry: () => void; busy: boolean }) {
  const money = useCommerceMoney();
  const access = useCommerceAccess();
  const endsOn = useOfferDate(useOffers().data?.timezone ?? null);
  const code = view.storeCurrency;
  const card = view.budget;
  const canEdit = access.canDecide && view.canEdit !== false;
  if (code === null || card?.unreadable === "no_currency") return <p className="text-sm text-muted-foreground">{OWN_BUDGET_NO_CURRENCY}</p>;
  if (!card || card.unreadable !== null) return <Unread onRetry={onRetry} busy={busy} />;
  const m = (v: number) => money(v, code, { decimals: true });
  const figure = (v: number | null, none: string) => (v === null ? none : m(v));
  const { totalMinor: total, givenMinor: given, keptMinor: kept, freeMinor: free } = card;
  const drawn = total !== null && total > 0 && given !== null && kept !== null && free !== null;
  const share = (v: number) => `${Math.min(100, (v / (total ?? 1)) * 100)}%`;
  return (
    <>
      {drawn && (
        <div role="img" aria-label={`Of ${m(total)}: ${m(given)} given, ${m(kept)} kept for running offers, ${m(free)} free`} className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-muted">
          <i className="block h-full bg-warning" style={{ width: share(given) }} />
          <i className="block h-full bg-warning/40" style={{ width: share(kept) }} />
        </div>
      )}
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <li className="flex items-center gap-1.5"><i aria-hidden className="size-2.5 rounded-sm bg-warning" />Given so far <b>{figure(given, "couldn't be read")}</b></li>
        <li className="flex items-center gap-1.5"><i aria-hidden className="size-2.5 rounded-sm bg-warning/40" />Kept for running offers <b>{figure(kept, "couldn't be read")}</b></li>
        <li className="flex items-center gap-1.5"><i aria-hidden className="size-2.5 rounded-sm border bg-muted" />Free for new offers <b>{figure(free, "Not known")}</b></li>
        <li className="flex items-center gap-1.5 sm:ml-auto">Total <b>{figure(total, "Not known")}</b></li>
      </ul>
      {given === null && <Button type="button" size="sm" variant="outline" className="w-fit" disabled={busy} onClick={onRetry}>Try again</Button>}
      {card.offers.map((o) => <OfferRow key={o.campaignId ?? o.recommendationId ?? o.title} offer={o} money={m} date={endsOn} decimals={view.storeDecimals} canEdit={canEdit} />)}
      <p className="text-micro text-muted-foreground">{BUDGET_FOOT}</p>
      <ChangeBudget view={view} money={m} canEdit={canEdit} />
    </>
  );
}

function OfferRow({ offer, money, date, decimals, canEdit }: { offer: OfferBudgetShare; money: (v: number) => string; date: (iso: string | null) => string | null; decimals: number | null; canEdit: boolean }) {
  const change = useChangeOfferLimit();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  const ends = date(offer.endsAt);
  const held = offer.holds === "running" ? `${money(offer.keptMinor)} kept ${ends ? `until it ends on ${ends}` : offer.endsAt ? "until it ends" : "until you stop it"}` : `${money(offer.keptMinor)} kept${date(offer.heldUntil) ? ` until ${date(offer.heldUntil)}` : ""}. ${offer.why}`;
  const given = offer.givenMinor === null ? "What it has given couldn't be read" : `${money(offer.givenMinor)} given`;
  const inputId = `offer-limit-${offer.campaignId}`;
  return (
    <div data-slot="offer-budget-offer" className="flex flex-col gap-2 border-t pt-3 text-sm">
      <div className="flex flex-wrap items-start gap-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="wrap-break-word">{offer.title}</b>
          <span className="text-micro text-muted-foreground">{given} · {held}</span>
        </span>
        <span className="tabular-nums">{offer.limitMinor === null ? "Not known" : money(offer.limitMinor)}</span>
        {canEdit && offer.holds === "running" && offer.campaignId && decimals !== null && (
          <Button type="button" size="sm" variant="outline" aria-expanded={open} aria-label={`Change the limit of ${offer.title}`} onClick={() => { setOpen((v) => !v); change.reset(); }}>Change limit</Button>
        )}
      </div>
      {open && canEdit && offer.campaignId && decimals !== null && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = parseBudgetInput(text, decimals);
            if (typeof v !== "number") { setBad(true); return; }
            setBad(false);
            change.mutate({ campaignId: offer.campaignId!, spendLimitMinor: v }, { onSuccess: () => { setOpen(false); setText(""); } });
          }}
        >
          <label htmlFor={inputId} className="text-muted-foreground">New limit</label>
          <Input id={inputId} inputMode="decimal" className="w-36" value={text} aria-invalid={bad || undefined} disabled={change.isPending} onChange={(e) => { setText(e.target.value); setBad(false); change.reset(); }} />
          <Button type="submit" size="sm" disabled={change.isPending}>Save</Button>
        </form>
      )}
      {bad && <p role="alert" className="text-destructive-on-tint">{OWN_BUDGET_BAD_AMOUNT}</p>}
      <p role="status" aria-live="polite" className="sr-only">{change.isSuccess ? "Limit changed." : ""}</p>
      {change.isError && <p role="alert" className="text-destructive-on-tint">{saveFailure(change.error)}</p>}
    </div>
  );
}

function ChangeBudget({ view, money, canEdit }: { view: OwnOfferBudgetView; money: (v: number) => string; canEdit: boolean }) {
  const save = useSetOwnOfferBudget();
  const card = view.budget!;
  const code = view.storeCurrency!;
  const decimals = view.storeDecimals;
  const saved = view.ownOfferBudget;
  const mismatch = saved !== null && saved.currency !== code;
  // which choice the store is on now
  // ★with no source from the api the suggestion is never preselected: saving it would delete the merchant's own amount
  const current: "own" | "suggested" | null = !mismatch && saved && (saved.always === true || card.source === "own" || card.source === null) ? "own" : card.source === null ? null : "suggested";
  const savedText = saved && !mismatch && decimals !== null ? toInput(saved.amountMinor, decimals) : "";
  const [choice, setChoice] = useState(current);
  const [text, setText] = useState(savedText);
  const [bad, setBad] = useState(false);
  // "Set my own amount" on the offer page lands here with the editor open
  const [startOpen] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("budget") === "edit");
  const editor = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (startOpen) editor.current?.scrollIntoView?.({ block: "center" });
  }, [startOpen]);
  // reset only when the SAVED budget changes (a refetch of the same answer must not wipe what is being typed); state adjusted during render, not in an effect
  const savedKey = `${saved?.amountMinor ?? ""}|${saved?.currency ?? ""}|${saved?.always ?? ""}|${card.source ?? ""}`;
  const [seenKey, setSeenKey] = useState(savedKey);
  if (seenKey !== savedKey) {
    setSeenKey(savedKey);
    setChoice(current);
    setText(savedText);
    setBad(false);
  }

  const onSave = () => {
    if (choice === "suggested") { setBad(false); save.mutate(null); return; }
    if (choice === null || decimals === null) return;
    const v = parseBudgetInput(text, decimals);
    if (typeof v !== "number") { setBad(true); return; }
    setBad(false);
    save.mutate(v);
  };
  const clear = () => { if (save.isError) save.reset(); };
  const suggestedLine = card.marginMinor === null || card.pct === null ? "Your margin for the last 30 days can't be worked out." : `${card.pct}% of the ${money(card.marginMinor)} margin you made in the last 30 days. It moves with your sales.`;
  const option = "flex cursor-pointer items-start gap-2.5 rounded-md border p-3 has-checked:border-foreground";
  return (
    <>
    {mismatch && <p role="status" className="text-sm text-warning-on-tint">{`Your own offer budget is in ${saved!.currency}, but your store sells in ${code}. Set it again in ${code}.`}</p>}
    <p role="status" aria-live="polite" className="sr-only">{save.isSuccess ? "Budget saved." : ""}</p>
    <details ref={editor} open={startOpen || undefined} className="rounded-lg border px-3 py-2 text-sm">
      <summary className="font-semibold">Change the budget</summary>
      <div className="mt-2 flex flex-col gap-2.5">
        <fieldset className="flex flex-col gap-2" disabled={!canEdit || save.isPending}>
          <legend className="sr-only">Offer budget</legend>
          <label className={option}>
            <input type="radio" name="offer-budget-choice" className="mt-1 accent-foreground" checked={choice === "suggested"} onChange={() => { setChoice("suggested"); setBad(false); clear(); }} />
            <span>
              <b>Peakhour&apos;s suggestion: {card.suggestedMinor === null ? "Not known" : money(card.suggestedMinor)}</b>
              <span className="block text-muted-foreground">{suggestedLine}</span>
            </span>
          </label>
          <label className={option}>
            <input type="radio" name="offer-budget-choice" className="mt-1 accent-foreground" checked={choice === "own"} onChange={() => { setChoice("own"); clear(); }} />
            <span>
              <b>My own amount</b>
              <span className="block text-muted-foreground">Any amount, and it stays until you change it. It can&apos;t be less than {typeof card.minimumOwnMinor === "number" ? `the ${money(card.minimumOwnMinor)}` : "what is"} already given or kept.</span>
            </span>
          </label>
        </fieldset>
        {choice === "own" && canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="own-offer-budget-input" className="text-muted-foreground">{code}</label>
            <Input id="own-offer-budget-input" inputMode="decimal" className="w-40" value={text} aria-invalid={bad || undefined} disabled={save.isPending} onChange={(e) => { setText(e.target.value); setBad(false); clear(); }} />
          </div>
        )}
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={save.isPending || choice === null} onClick={onSave}>Save budget</Button>
            <span className="text-micro text-muted-foreground">Free. Only an owner or admin can change it.</span>
          </div>
        ) : (
          <p className="text-muted-foreground">{OWN_BUDGET_OWNER_ONLY}</p>
        )}
        {bad && <p role="alert" className="text-destructive-on-tint">{OWN_BUDGET_BAD_AMOUNT}</p>}
        {save.isError && <p role="alert" className="text-destructive-on-tint">{saveFailure(save.error)}</p>}
      </div>
    </details>
    </>
  );
}
