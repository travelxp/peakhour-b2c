"use client";

import { useActiveProductIds } from "@/hooks/use-commerce-catalog";
import { lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseBudgetInput } from "@/components/commerce/own-offer-budget-row";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useOwnOfferBudget } from "@/hooks/use-own-offer-budget";
import { offerSentences, tickWords, warningKinds, type ComposeGroup, type ComposePreview, type ComposeRefine, type ComposeRefineInput, type OverBudget } from "@/lib/api/commerce-offers-compose";

/**
 * The parts of "Create an offer" (approved page `commerce-offer-new`, owner 2026-12-24), used by the one composer in offers-composer.tsx. ★EVERY FIGURE HERE IS THE api's: no margin, limit, budget or order
 * count is worked out on the client. A null figure reads "Not known" or "couldn't be read", never 0.
 */

// it lands with the budget editor open
export const BUDGET_PAGE_HREF = "/dashboard/commerce/offers?budget=edit#offer-budget";
export const ASK_OWNER_APPROVE = "Only an owner or admin can approve offers. Ask an owner or admin to open this one.";
// the Console's own store-product picker, loaded only when "Choose other products" is opened
const ProductPicker = lazy(async () => ({ default: (await import("@/components/growth-campaign/setting-editors/products-editor")).ProductPicker }));
/** A percent off the products: the only kind where "a full N%" is true of every order. */
export const plainPercent = (p: ComposePreview): boolean => p.offerKind === undefined || p.offerKind === "percent_off";
const DEPTH_PICKS = [5, 10, 20, 50];
const DAY_PICKS = [2, 5, 7, 14];

/** The run length as the screen says it: hours under two days, else days. */
export function lengthWords(hours: number): string {
  if (hours < 48 || hours % 24 !== 0) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  return `${hours / 24} days`;
}

/** A negative amount never breaks after its minus sign (a word joiner). */
export const unbroken = (amount: string) => amount.replace(/[-−]/, "$&\u2060");

function useStoreMoney(currency: string | null | undefined) {
  const money = useCommerceMoney();
  return (minor: number | null | undefined) => (minor === null || minor === undefined || !currency ? "Not known" : unbroken(money(minor, currency, { decimals: true })));
}

export const previewCurrency = (p: ComposePreview): string | undefined => p.terms?.currency ?? p.products[0]?.currency;

function Chip({ on, disabled, onClick, children }: { on: boolean; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    // ★aria-disabled, not `disabled`: a busy chip keeps the focus it was pressed with; the press is ignored
    <Button type="button" size="sm" variant={on ? "default" : "outline"} className="rounded-full px-2.5 aria-disabled:cursor-default aria-disabled:opacity-50" aria-pressed={on} aria-disabled={disabled || undefined} onClick={() => { if (!disabled) onClick(); }}>{children}</Button>
  );
}

/** The product group chips. A read that failed says so and offers a retry, never "none"; a store with no group (or an api without the route) shows nothing. */
export function GroupChips({ groups, maxProducts, failed, retrying, selected, disabled, onPick, onRetry }: { groups: ComposeGroup[]; maxProducts: number | undefined; failed: boolean; retrying: boolean; selected: string | null; disabled: boolean; onPick: (id: string) => void; onRetry: () => void }) {
  const reasonId = useId();
  if (failed) {
    return (
      <p role="status" data-slot="composer-groups-unread" className="flex flex-wrap items-center gap-2 text-sm">
        <span>Your product groups couldn&apos;t be read.</span>
        <Button type="button" size="sm" variant="outline" disabled={retrying} onClick={onRetry}>{retrying ? "Checking…" : "Try again"}</Button>
      </p>
    );
  }
  if (groups.length === 0) return null;
  // two groups can share a name (a type and a collection): only then is the kind said
  const shared = new Set(groups.filter((g, i) => groups.findIndex((o) => o.label === g.label) !== i).map((g) => g.label));
  const words = (g: ComposeGroup) => (
    <>
      {/* a name too large to pick is still read in full */}
      <span className={g.tooLarge ? "min-w-0 text-left wrap-break-word" : "max-w-48 truncate"}>{g.label}</span>
      {shared.has(g.label) && <span className="text-micro opacity-75">{g.kind === "collection" ? "collection" : "type"}</span>}
      <span className="text-micro opacity-75">{g.productCount}</span>
    </>
  );
  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label="Product groups" className="flex flex-wrap gap-1.5">
        {groups.map((g) =>
          g.tooLarge ? (
            // ★not the `disabled` attribute: the chip stays reachable by keyboard, so its count and reason can be read
            <Button key={g.id} type="button" size="sm" variant="outline" className="h-auto min-h-8 max-w-full cursor-not-allowed rounded-2xl border-dashed py-1 whitespace-normal text-muted-foreground" aria-disabled="true" aria-describedby={reasonId}>{words(g)}</Button>
          ) : (
            <Chip key={g.id} on={g.id === selected} disabled={disabled} onClick={() => onPick(g.id)}>{words(g)}</Chip>
          ),
        )}
      </div>
      {groups.some((g) => g.tooLarge) && (
        <p id={reasonId} className="text-micro text-muted-foreground">Too large to pick: {maxProducts === undefined ? "one offer can't take that many products" : `one offer takes up to ${maxProducts} products`}.</p>
      )}
    </div>
  );
}

type Adding = { open: boolean; ids: string[] };
// five calendar days across a clock change are 119 or 121 hours: still 5 days
const wholeDays = (w: ComposePreview["window"]) => {
  const d = w.startsAt && w.endsAt ? Math.round((Date.parse(w.endsAt) - Date.parse(w.startsAt)) / 86_400_000) : 0;
  return d > 0 ? d * 24 : w.durationHours;
};

/** "Choose other products": the Console's product picker, then one free refine that adds what was picked. */
function AddProducts({ max, disabled, state, onState, onAdd }: { max: number; disabled: boolean; state: Adding; onState: (s: Adding) => void; onAdd: (ids: string[]) => void }) {
  const { open, ids } = state;
  // only products an offer can take are listed: one draft or archived product refuses the whole add
  const active = useActiveProductIds(open);
  const allowed = active.data?.complete ? new Set(active.data.ids) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" className="w-fit text-micro underline underline-offset-2" aria-expanded={open} disabled={disabled} onClick={() => onState({ open: !open, ids })}>Choose other products</button>
      {open && active.isError && !active.data && (
        <p role="status" className="flex flex-wrap items-center gap-2 text-micro">Your products couldn&apos;t be read. <Button type="button" size="sm" variant="outline" disabled={active.isFetching} onClick={() => void active.refetch()}>Try again</Button></p>
      )}
      {open && !active.data && !active.isError && <p role="status" className="text-micro text-muted-foreground">Reading your products…</p>}
      {open && active.data && (
        <Suspense fallback={<p role="status" className="text-micro text-muted-foreground">Opening your products…</p>}>
          <ProductPicker label="Products to add to this offer" removeName={(n) => `Remove ${n}`} value={ids} onChange={(v) => onState({ open, ids: v })} disabled={disabled} max={max} {...(allowed ? { allow: (id: string) => allowed.has(id) } : {})} />
          <Button type="button" size="sm" variant="outline" className="w-fit" disabled={disabled || ids.length === 0} onClick={() => onAdd(ids)}>Add to this offer</Button>
        </Suspense>
      )}
    </div>
  );
}

/**
 * "or pick it": the products, the discount and the length. With an open offer each press is a free refine; before one, the presses are only remembered for "Show me the offer" (`canDate` off: a group
 * compose takes a length, not dates).
 */
export function OfferPicks({ depth, hours, refine, groups, beforeOffer = false, today, adding, onAdding, own: heldOwn, onOwn, startsOn = null, busy, onRefine }: { depth: number | null; hours: number | null; refine: ComposeRefine | null; groups: ReactNode; /** No offer yet: a press is only remembered for "Show me the offer", and dates cannot be sent. */ beforeOffer?: boolean; /** Today in the business's zone, "2027-01-05". */ today?: () => string | null; /** The product picker's state, held by the composer so a refusal does not lose the picks. */ adding?: Adding; onAdding?: (s: Adding) => void; /** Before an offer the typed discount is the composer's. */ own?: string; onOwn?: (v: string) => void; /** The offer's own later start, already worded. */ startsOn?: string | null; busy: boolean; onRefine: (i: Omit<ComposeRefineInput, "sessionId">) => void }) {
  const left = refine?.editsLeft ?? null;
  const off = busy || (left !== null && left <= 0);
  const [localOwn, setLocalOwn] = useState("");
  const own = heldOwn ?? localOwn;
  const setOwn = onOwn ?? setLocalOwn;
  const [dating, setDating] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // today in the business's zone, read when the form is opened; null when the zone is not known
  const [minDay, setMinDay] = useState<string | null>(null);
  const [badDates, setBadDates] = useState<string | null>(null);
  const depths = depth !== null && !DEPTH_PICKS.includes(depth) && (!beforeOffer || own.trim() === "") ? [...DEPTH_PICKS, depth].sort((a, b) => a - b) : DEPTH_PICKS;
  const days = DAY_PICKS;
  const ownValue = Number(own);
  const ownOk = /^\d{1,2}$/.test(own.trim()) && ownValue >= 1;
  return (
    <div data-slot="composer-picks" className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-micro text-muted-foreground before:flex-1 before:border-t before:border-border after:flex-1 after:border-t after:border-border">or pick it</div>
      <div className="grid gap-3 sm:grid-cols-3">
        {(groups || (refine && refine.products.length > 0)) && (
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm font-semibold">Products</span>
            {groups}
            {adding && onAdding && refine?.addProducts && <AddProducts max={refine.addProducts.max} disabled={off} state={adding} onState={onAdding} onAdd={(ids) => onRefine({ addProductIds: ids })} />}
            {refine && refine.products.length > 0 && (
              <details className="text-sm">
                <summary>{refine.products.filter((p) => p.included).length} of {refine.products.length} in this offer</summary>
                <ul aria-label="Products" className="mt-1 flex flex-col gap-1">
                  {refine.products.map((p) => (
                    <li key={p.id} className="flex items-center gap-2">
                      <span className={p.included ? "min-w-0 wrap-break-word" : "min-w-0 wrap-break-word text-muted-foreground line-through"}>{p.title}</span>
                      <Button type="button" size="sm" variant="ghost" disabled={off} aria-label={`${p.included ? "Take out" : "Put back"} ${p.title}`} onClick={() => onRefine(p.included ? { excludeProductIds: [p.id] } : { restoreProductIds: [p.id] })}>{p.included ? "Take out" : "Put back"}</Button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-sm font-semibold">Discount</span>
          <div role="group" aria-label="Discount" className="flex flex-wrap gap-1.5">
            {depths.map((d) => <Chip key={d} on={d === depth} disabled={off} onClick={() => { setOwn(""); onRefine({ depthPercent: d }); }}>{d}%</Chip>)}
          </div>
          <form className="flex items-center gap-1.5 text-micro text-muted-foreground" onSubmit={(e) => { e.preventDefault(); if (ownOk) onRefine({ depthPercent: ownValue }); }} noValidate>
            <label htmlFor="offer-own-depth">or type your own</label>
            <Input id="offer-own-depth" inputMode="numeric" className="h-7 w-16" value={own} disabled={off} onChange={(e) => setOwn(e.target.value)} />
            <span>%</span>
            {!beforeOffer && own.trim() !== "" && <Button type="submit" size="sm" variant="outline" disabled={off || !ownOk}>Use</Button>}
          </form>
          {own.trim() !== "" && !ownOk && <p role="alert" className="text-micro text-destructive-on-tint">Enter a whole number from 1 to 99.</p>}
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-sm font-semibold">Runs for</span>
          <div role="group" aria-label="Runs for" className="flex flex-wrap gap-1">
            {days.map((d) => <Chip key={d} on={hours === d * 24} disabled={off} onClick={() => onRefine({ durationHours: d * 24 })}>{d} days</Chip>)}
          </div>
          <p className="text-micro text-muted-foreground">
            {startsOn ? `starts ${startsOn}` : "starts when you approve"}{!beforeOffer && (
              <>
                , or{" "}
                <button type="button" className="underline underline-offset-2" aria-expanded={dating} disabled={off} onClick={() => { setMinDay(today?.() ?? null); setBadDates(null); setDating((v) => !v); }}>pick a date</button>
              </>
            )}
          </p>
          {dating && !beforeOffer && (
            <form
              noValidate
              className="flex flex-col gap-1.5 text-micro"
              onSubmit={(e) => {
                e.preventDefault();
                if (!from || !to) return;
                const bad = minDay !== null && from < minDay ? "Pick a date from today on." : to < from ? "The end date is before the start date." : null;
                setBadDates(bad);
                if (!bad) onRefine({ windowWords: `${from} to ${to}` });
              }}
            >
              <label className="flex items-center gap-1.5">From <Input type="date" className="h-7" min={minDay ?? undefined} value={from} onChange={(e) => { setFrom(e.target.value); setBadDates(null); }} /></label>
              <label className="flex items-center gap-1.5">To <Input type="date" className="h-7" min={from || (minDay ?? undefined)} value={to} onChange={(e) => { setTo(e.target.value); setBadDates(null); }} /></label>
              {badDates && <p role="alert" className="text-destructive-on-tint">{badDates}</p>}
              <Button type="submit" size="sm" variant="outline" className="w-fit" disabled={off || !from || !to}>Use these dates</Button>
            </form>
          )}
        </div>
      </div>
      {left !== null && left <= 3 && <p className="text-micro text-muted-foreground">{left} {left === 1 ? "change" : "changes"} left</p>}
    </div>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "bad" | "warn" }) {
  return (
    <div className="flex min-w-0 flex-col border-t px-3.5 py-3 first:border-t-0 sm:border-t-0 sm:border-l sm:first:border-l-0">
      <span className="text-micro text-muted-foreground">{label}</span>
      <b className={`font-display text-xl wrap-break-word ${tone === "bad" ? "text-destructive-on-tint" : tone === "warn" ? "text-warning-on-tint" : ""}`}>{value}</b>
      <span className="text-micro text-muted-foreground">{sub}</span>
    </div>
  );
}

/** The key figures. Absent when the api sent no `spend` (a spend goal, or an older api). */
export function KeyFigures({ preview, overBudget, later = false }: { preview: ComposePreview; overBudget: boolean; /** It starts on a picked date, so its length is counted from then. */ later?: boolean }) {
  const s = preview.spend;
  const m = useStoreMoney(previewCurrency(preview));
  if (!s) return null;
  const cap = preview.terms?.capMinor ?? null;
  const kinds = preview.marginWarning ? warningKinds(preview.marginWarning) : null;
  // the lowest of the api's margins (the warning's lines included: a whole-basket warning can name a product the table has not); a product with none is said, not counted as 0
  const known = [...preview.products.map((p) => p.marginAfterPct), ...(preview.marginWarning?.products.map((p) => p.marginPct) ?? [])].filter((x): x is number => x !== null);
  const someUnknown = preview.products.some((p) => p.marginAfterPct === null) || (preview.marginWarning?.products.some((p) => p.marginPct === null || p.costMissing) ?? false);
  // ★the lowest keep is a plain minimum of the api's figures. With every product's keep null (spend goal, buy one get one, an older api) the margin tile stands.
  const hasKeep = preview.products.some((p) => typeof p.keepMinor === "number");
  const keeps = [...preview.products.map((p) => p.keepMinor), ...(preview.marginWarning?.products.map((p) => p.keepMinor) ?? [])].filter((x): x is number => typeof x === "number");
  const lowest = known.length === 0 ? "Not known" : `${Math.min(...known)}%`;
  const fees = preview.beforePaymentFees === true;
  const keepUnknown = someUnknown || preview.products.some((p) => typeof p.keepMinor !== "number");
  const tone = kinds?.loss.length ? { tone: "bad" as const } : preview.marginWarning ? { tone: "warn" as const } : {};
  const { from, to } = { from: s.saverRange.fromMinor, to: s.saverRange.toMinor };
  return (
    <div data-slot="composer-figures" className="grid overflow-hidden rounded-lg border sm:grid-cols-3">
      <Tile label="Shoppers save" value={from === to ? m(from) : `${m(from)} to ${m(to)}`} sub={cap !== null ? `${preview.depthPercent}%, at most ${m(cap)} off one order` : plainPercent(preview) ? `a full ${preview.depthPercent}% on every order` : `${preview.depthPercent}% off, when the offer's conditions are met`} />
      {hasKeep ? (
        <Tile label="You keep at least" value={`${m(Math.min(...keeps))} on each`} sub={`lowest margin ${lowest}${fees ? ", before payment fees" : ""}${keepUnknown ? "; some costs are missing" : ""}`} {...tone} />
      ) : (
        <Tile label="Lowest margin" value={lowest} sub={[fees ? "before payment fees" : "across this offer", ...(someUnknown ? ["some costs are missing"] : [])].join("; ")} {...tone} />
      )}
      <Tile
        label="Stops by itself"
        value={overBudget ? "not set yet" : `after about ${s.ordersCovered} ${s.ordersCovered === 1 ? "order" : "orders"}`}
        sub={overBudget ? "the budget is too small, see below" : `${later ? `or ${lengthWords(wholeDays(preview.window))} after it starts` : `or in ${lengthWords(preview.window.durationHours)}`} · gives away up to about ${m(s.limitMinor)}`}
      />
    </div>
  );
}

/** Low margin, below cost, cost missing: warnings with ONE tick over everything warned. */
export function MarginWarnings({ preview, canApprove, ticked, disabled, onTick }: { preview: ComposePreview; canApprove: boolean; ticked: boolean; disabled: boolean; onTick: (v: boolean) => void }) {
  const w = preview.marginWarning;
  const m = useStoreMoney(previewCurrency(preview));
  if (!w || w.products.length === 0) return null;
  const k = warningKinds(w);
  const total = preview.products.length;
  const ids = new Set(preview.products.map((p) => p.id));
  // ★a warned product can be one the table has not (a spend goal, a gift): then no "of N" is claimed
  const ofAll = (list: typeof k.loss) => (total > 1 && list.every((p) => ids.has(p.productId)) ? (list.length === total ? "every product" : `${list.length} of ${total} products`) : `${list.length} ${list.length === 1 ? "product" : "products"}`);
  const worstLoss = [...k.loss].sort((a, b) => a.keepMinor! - b.keepMinor!)[0];
  const worstLow = [...k.low].sort((a, b) => a.marginPct! - b.marginPct!)[0];
  const missing = (p: { costMissing?: true }) => (p.costMissing ? " A cost is also missing, so the real figure may be lower." : "");
  const box = "flex flex-col gap-1.5 rounded-lg border px-3.5 py-3 text-sm";
  // one tick over everything warned, inside the last box as drawn
  const last = k.unknown.length > 0 ? "unknown" : worstLow ? "low" : "loss";
  const tick = canApprove ? (
        <label className="flex cursor-pointer items-start gap-2.5 text-sm font-semibold">
          <input type="checkbox" className="mt-0.5 size-4.5 shrink-0 accent-foreground" checked={ticked} disabled={disabled} onChange={(e) => onTick(e.target.checked)} />
          <span>
            {tickWords(w)}
            <span className="block text-micro font-normal text-muted-foreground">For this offer only. Your cost prices and usual minimum stay as they are.</span>
          </span>
        </label>
      ) : (
        <p className="text-micro text-muted-foreground">An owner or admin has to approve this.</p>
      );
  return (
    <div role="alert" data-slot="composer-warnings" className="flex flex-col gap-2">
      {worstLoss && (
        <div data-kind="loss" className={`${box} border-destructive bg-destructive/5`}>
          <span>
            <b>You would lose money on {ofAll(k.loss)}.</b>{" "}
            {typeof worstLoss.costMinor === "number" && worstLoss.offerPriceMinor !== undefined ? (
              <>The worst is {worstLoss.title}: it sells for {m(worstLoss.offerPriceMinor)} and costs you {m(worstLoss.costMinor)}, so each one loses {m(-worstLoss.keepMinor!)}.{missing(worstLoss)}</>
            ) : (
              // the api's own sentence already says what is missing
              worstLoss.detail
            )}
          </span>
          {last === "loss" && tick}
        </div>
      )}
      {worstLow && (
        <div data-kind="low" className={`${box} border-warning/50 bg-warning/10`}>
          <span>
            <b>This leaves less than your usual {w.floorPct}% margin{total > 1 ? ` on ${ofAll(k.low)}` : ""}.</b> {k.low.length > 1 ? "The lowest is " : ""}{worstLow.title}{k.low.length > 1 ? " at " : " is at "}{worstLow.marginPct}%{worstLow.keepMinor !== undefined ? `: you keep ${m(worstLow.keepMinor)} on each` : ""}.{missing(worstLow)}
          </span>
          {last === "low" && tick}
        </div>
      )}
      {k.unknown.length > 0 && (
        <div data-kind="unknown" className={`${box} border-warning/50 bg-warning/10`}>
          <span>
            <b>Profit isn&apos;t known for {k.unknown.map((p) => p.title).join(", ")}.</b> {k.unknown.length === 1 ? "It has" : "They have"} no cost saved, so we can&apos;t tell you what you keep. You can{" "}
            <Link href="/dashboard/commerce/products" className="underline underline-offset-2">add {k.unknown.length === 1 ? "its" : "their"} cost</Link> or leave {k.unknown.length === 1 ? "it" : "them"} out.
          </span>
          {tick}
        </div>
      )}
    </div>
  );
}

/** One order does not fit what is free. The raise figures are the api's new totals; `canRaise` is the api's and the screen's role check together. */
export function OverBudgetPanel({ figures, message, currency, canRaise, busy, onRaise }: { figures: OverBudget; message: string | null; currency: string | null | undefined; canRaise: boolean; busy: boolean; onRaise: (totalMinor: number) => void }) {
  const budget = useOwnOfferBudget();
  const cur = currency ?? budget.data?.storeCurrency ?? null;
  const m = useStoreMoney(cur);
  // no currency anywhere: the figures and raise buttons cannot be shown, and that is said, never silent
  const unread = !cur && (budget.isError || (!budget.isFetching && budget.data !== undefined));
  return (
    <div role="alert" data-slot="composer-over-budget" className="flex flex-col gap-2 rounded-lg border border-warning/50 bg-warning/10 px-3.5 py-3 text-sm">
      {cur ? (
        <span><b>Your offer budget has {m(figures.freeMinor)} free, and one order of this offer takes {m(figures.oneOrderMinor)}.</b> Raise the budget here, or pick a smaller discount above.</span>
      ) : (
        <span>{message ?? "Your offer budget is too small for one order of this offer."}</span>
      )}
      {unread && (
        <span className="flex flex-wrap items-center gap-2">
          Your offer budget couldn&apos;t be read, so it can&apos;t be raised here just now.
          <Button type="button" size="sm" variant="outline" disabled={budget.isFetching} onClick={() => void budget.refetch()}>Try again</Button>
        </span>
      )}
      {canRaise && cur ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={busy} onClick={() => onRaise(figures.raiseToThreeMinor)}>Raise to {m(figures.raiseToThreeMinor)} · about 3 orders</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onRaise(figures.raiseToOneMinor)}>Raise to {m(figures.raiseToOneMinor)} · 1 order</Button>
            <Button asChild variant="ghost"><Link href={BUDGET_PAGE_HREF} target="_blank">Set my own amount</Link></Button>
          </div>
          <span className="text-micro text-muted-foreground">This changes your 30-day offer budget from {m(figures.totalMinor)}. It is saved only when you approve the offer. No Peaks are used.</span>
        </>
      ) : !canRaise ? (
        <span className="text-micro text-muted-foreground">Ask an owner or admin to raise the budget.</span>
      ) : null}
    </div>
  );
}

/** One editable row: the line and its button, which opens a money field. */
function EditRow({ title, line, button, fieldLabel, decimals, disabled, locked, reset, onSave }: { title: string; line: ReactNode; button: string; fieldLabel: string; decimals: number | null; disabled: boolean; locked: boolean; reset?: { label: string; run: () => void } | undefined; onSave: (minor: number) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  const id = `offer-edit-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="flex flex-col gap-2 border-t pt-3 text-sm">
      <div className="flex flex-wrap items-start gap-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <b>{title}</b>
          <span className="text-micro text-muted-foreground">{line}</span>
        </span>
        {!locked && <Button type="button" size="sm" variant="outline" disabled={disabled || decimals === null} aria-expanded={open} onClick={() => setOpen((v) => !v)}>{button}</Button>}
      </div>
      {locked && <p className="text-micro text-muted-foreground">Ask an owner or admin to change this.</p>}
      {open && !locked && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = parseBudgetInput(text, decimals ?? 2);
            if (typeof v !== "number") { setBad(true); return; }
            setBad(false);
            setOpen(false);
            onSave(v);
          }}
        >
          <label htmlFor={id} className="text-muted-foreground">{fieldLabel}</label>
          <Input id={id} inputMode="decimal" className="w-36" value={text} aria-invalid={bad || undefined} disabled={disabled} onChange={(e) => { setText(e.target.value); setBad(false); }} />
          <Button type="submit" size="sm" disabled={disabled}>Save</Button>
          {reset && <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => { setOpen(false); reset.run(); }}>{reset.label}</Button>}
          {bad && <span role="alert" className="text-destructive-on-tint">Enter an amount of at least 1.</span>}
        </form>
      )}
    </div>
  );
}

/** What the per-order cash limit is. A limit Peakhour set from the budget says so, without repeating an amount the api's own sentence already gives. */
function capWords(preview: ComposePreview, cap: number | null, m: (minor: number) => string): string {
  const derived = preview.capSource === "derived";
  if (cap !== null) return `At most ${m(cap)} off one order.${derived ? " I set the cash limit from your offer budget." : ""}`;
  if (derived && preview.terms?.discount?.capSentence) return "I set the cash limit from your offer budget.";
  return offerSentences(preview).cap ?? (plainPercent(preview) ? `No limit. Everyone gets the full ${preview.depthPercent}%.` : "No limit on how much one order can get off.");
}

/** "Limit for this offer" and "Most a shopper can save on one order". */
export function LimitRows({ preview, refine, canChange, busy, overBudget, onRefine }: { preview: ComposePreview; refine: ComposeRefine; canChange: boolean; busy: boolean; overBudget: boolean; onRefine: (i: Omit<ComposeRefineInput, "sessionId">) => void }) {
  const budget = useOwnOfferBudget();
  const cur = previewCurrency(preview);
  const m = useStoreMoney(cur);
  // the decimals the api rounds with (never the browser's)
  const decimals = budget.data?.storeDecimals ?? null;
  const s = preview.spend;
  const cap = preview.terms?.capMinor ?? refine.current?.capMinor ?? null;
  const off = busy || refine.editsLeft <= 0;
  const unread = decimals === null && (budget.isError || (!budget.isFetching && budget.data !== undefined));
  return (
    <>
      {canChange && unread && (
        <p role="alert" data-slot="composer-limits-unread" className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
          <span>Your offer budget couldn&apos;t be read, so these can&apos;t be changed just now.</span>
          <Button type="button" size="sm" variant="outline" disabled={budget.isFetching} onClick={() => void budget.refetch()}>Try again</Button>
        </p>
      )}
      {s && (
        <EditRow
          title="Limit for this offer"
          line={overBudget ? "Set once the budget covers it." : <>{m(s.limitMinor)}, from the {m(s.freeMinor)} free in your budget.{s.limitSource === "merchant" ? " You set this." : ""} {s.sentence}</>}
          button="Change"
          fieldLabel={`${cur ?? ""} (${m(s.minMinor)} to ${m(s.maxMinor)})`}
          decimals={decimals}
          disabled={off || overBudget}
          locked={!canChange}
          {...(s.limitSource === "merchant" ? { reset: { label: "Use Peakhour's figure", run: () => onRefine({ spendLimitMinor: null }) } } : {})}
          onSave={(v) => onRefine({ spendLimitMinor: v })}
        />
      )}
      <EditRow
        title="Most a shopper can save on one order"
        line={capWords(preview, cap, m)}
        button={cap !== null ? "Change" : "Add a limit"}
        fieldLabel={cur ?? ""}
        decimals={decimals}
        disabled={off}
        locked={!canChange}
        {...(cap !== null ? { reset: { label: "Remove the limit", run: () => onRefine({ capMinor: null }) } } : {})}
        onSave={(v) => onRefine({ capMinor: v })}
      />
    </>
  );
}

/** Where a started offer stands, as the drawn "Started" state. The given figure is read from the budget card: never a made-up 0. */
export interface StartedOffer {
  title: string;
  state: "live" | "scheduled";
  campaignId: string | null;
  depthPercent: number | null;
  currency: string | undefined;
}

export function StartedCard({ offer }: { offer: StartedOffer }) {
  // the card that had the focus has gone: it lands here (never taken from something the merchant moved to)
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const at = document.activeElement;
    if (!at || at === document.body) ref.current?.focus();
  }, []);
  const q = useOwnOfferBudget();
  const m = useStoreMoney(offer.currency ?? q.data?.storeCurrency);
  const card = q.data?.budget;
  const row = offer.campaignId ? card?.offers.find((o) => o.campaignId === offer.campaignId) : undefined;
  const unread = q.isError || (card !== undefined && card.unreadable !== null) || (row !== undefined && row.givenMinor === null);
  return (
    <article ref={ref} tabIndex={-1} data-slot="composer-started" className="flex flex-col gap-3 rounded-lg border px-4 py-3 text-sm">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">{offer.title}</h2>
        <span className="rounded-full bg-success/15 px-2 py-0.5 text-micro text-success-on-tint">{offer.state === "live" ? "Live" : "Scheduled"}</span>
      </header>
      <p role="status">
        Shopify has confirmed it.{" "}
        {offer.state === "scheduled" ? "It starts at its time." : offer.depthPercent !== null ? `Shoppers get the full ${offer.depthPercent}% at checkout.` : "Shoppers get it at checkout."}
      </p>
      <div className="flex flex-col border-t pt-3">
        {row && row.givenMinor !== null && (
          <b>Given so far {m(row.givenMinor)}{row.limitMinor !== null ? ` of ${m(row.limitMinor)}` : ""}</b>
        )}
        {unread ? (
          <span>What this offer has given couldn&apos;t be read. <Button type="button" size="sm" variant="outline" disabled={q.isFetching} onClick={() => void q.refetch()}>Try again</Button></span>
        ) : card && card.freeMinor !== null ? (
          <span className="text-micro text-muted-foreground">Your offer budget has {m(card.freeMinor)} free.</span>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href="/dashboard/commerce/offers?tab=running">See it in Running</Link></Button>
        <Button asChild variant="outline"><Link href="/dashboard/commerce/promos">Tell customers about it</Link></Button>
      </div>
    </article>
  );
}
