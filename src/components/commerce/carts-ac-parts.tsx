"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { Tile } from "@/components/console/tile";
import { tileDeltaOf } from "@/lib/api/commerce-console";
import { rateOf } from "@/lib/commerce-console";
import { useCartDryRun, useSendCartTest } from "@/hooks/use-wa-marketing";
import { useLocale } from "@/hooks/use-locale";
import { useAuth } from "@/providers/auth-provider";
import { ApiError } from "@/lib/api";
import { notCountingWords, TEST_UNREAD_LINE, isThisTest, isUnreadCode, dryRunNotice, TEST_MAYBE_LINE, TEST_FAILED_LINE, TEST_PROFILE_LINK_TEXT, couldGetPrior, funnelWindowOf, couldGetReminder, funnelVsLabel, isAbsentRead, buttonSavedLine, TEST_PROFILE_HREF, profilePhoneReasonWords, TEST_STATUS_WORDS, dryRunWords, funnelView, testErrorWords, testFeeLine, type CartStatusExtras, type DryRunCheckout } from "@/lib/carts-ac";
import { moneyMinor } from "@/lib/wa-marketing";
import { cn } from "@/lib/utils";

/**
 * The parts of the AC screens that appear on more than one page (owner approved 2026-12-23): the funnel card, the test send, the dry run.
 * ★ Every read here has three outcomes: absent (an older api: the part is hidden), null / failed (it says it could not be read, with Retry), a value.
 */

/** ★ A refresh that failed with an answer already on screen (round 6, 2026-12-25): the page keeps its last answer and what was typed, and says it is not fresh. */
export const STALE_LINE = "Couldn't refresh. Showing the last answer.";
export function StaleBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="status" data-stale-banner className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
      {STALE_LINE} <button type="button" className="underline" onClick={onRetry}>Try again</button>
    </p>
  );
}

/** "Where your N checkouts went": one bar per reason that has a count, in the drawn order. */
export function FunnelCard({ extras, remindersOn, onRetry }: { extras: CartStatusExtras; remindersOn: boolean; onRetry: () => void }) {
  const { formatNumber } = useLocale();
  const view = funnelView(extras.funnel, remindersOn);
  if (view.kind === "hidden") return null;
  const f = extras.funnel;
  const days = f ? funnelWindowOf(f) : undefined;
  const noConsent = f?.excluded?.not_opted_in ?? 0;
  const notCounting = notCountingWords(f?.notCounting);
  const retryBtn = isUnreadCode(f?.notCounting) ? <> <button type="button" className="underline" data-not-counting-retry onClick={onRetry}>Try again</button></> : null;
  const savedLine = buttonSavedLine(extras.cartButton);
  const retryBtn = isUnreadCode(f?.notCounting) ? <> <button type="button" className="underline" data-not-counting-retry onClick={onRetry}>Try again</button></> : null;
  const left = (f?.valueLeft ?? []).map((v) => moneyMinor(v.minor, v.currency, formatNumber)).join(" + ");
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" data-funnel={view.kind}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{view.kind === "rows" && !(notCounting && view.total === 0) ? `Where your ${formatNumber(view.total)} checkouts went` : "Where your checkouts went"}</h2>
        {view.kind === "rows" && days && !(notCounting && view.total === 0) ? <span className="text-micro text-muted-foreground">last {days} days · one reason per checkout</span> : null}
      </div>
      {view.kind === "unread" ? (
        <ErrorState what="where your checkouts went" reason="Nothing was changed." onRetry={onRetry} />
      ) : view.kind === "off" ? (
        <p className="text-sm text-muted-foreground" data-funnel-off>Counts start when reminders are on.</p>
      ) : view.rows.length === 0 ? (
        notCounting ? <p className="text-sm text-muted-foreground" data-not-counting>{notCounting}{retryBtn}</p> : <p className="text-sm text-muted-foreground">No checkout was left in the last {days} days.</p>
      ) : (
        <>
          {notCounting && <p className="text-sm font-medium" data-not-counting>{notCounting}{retryBtn}</p>}
          <ul className="flex flex-col gap-1.5" aria-label="Checkouts by what happened to them">
            {view.rows.map((r) => (
              <li key={r.key} className="grid grid-cols-[8.5rem_minmax(0,1fr)_auto] items-center gap-2 text-sm sm:grid-cols-[13.75rem_minmax(0,1fr)_auto]">
                <span>{r.label}</span>
                <span className="h-2.5 rounded-full bg-muted" aria-hidden>
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(2, Math.min(100, (r.count / Math.max(view.total, 1)) * 100))}%` }} />
                </span>
                <span className="tabular-nums font-medium">{formatNumber(r.count)}</span>
              </li>
            ))}
          </ul>
          {(noConsent > 0 || left) && (
            <p className="text-micro text-muted-foreground">
              {noConsent > 0 && (
                <>
                  Most &ldquo;No WhatsApp consent&rdquo; checkouts are first-time shoppers: Shopify saves the WhatsApp box only when a shopper pays.{" "}
                  {buttonPointable(extras.cartButton) && (
                    <>
                      The <Link className="underline" href="/dashboard/commerce/carts/button">Get my cart on WhatsApp button</Link> reaches them before checkout.{" "}
                    </>
                  )}
                </>
              )}
              {left && `${left} is still in carts that got no reminder.`}
            </p>
          )}
          {savedLine && <p className="text-micro text-muted-foreground" data-button-saved>{savedLine}</p>}
        </>
      )}
    </section>
  );
}

/** "Send a test to my number": asks nothing first (the fee line sits beside it) and shows the result in place. */
/** The same derivation as the Settings › WhatsApp page, which hands it to VerifiedNumbers: only an owner or admin can register a number (review 2026-12-25). */
function useCanVerifyNumbers(): boolean {
  const { orgs, org } = useAuth();
  const role = orgs.find((o) => o._id === org?._id)?.role || "viewer";
  return role === "admin" || role === "owner";
}

export function TestSender({ extras, label = "Send a test to my number", onRetry }: { extras: CartStatusExtras; label?: string; onRetry?: () => void }) {
  const send = useSendCartTest();
  const { formatDateTime } = useLocale();
  const canVerify = useCanVerifyNumbers();
  // absent = an older api with no test route: no button
  if (extras.test === undefined && extras.profilePhoneMask === undefined && !extras.failed) return null;
  // ★ a 200 whose test is "failed" is not a success; a 5xx or a lost connection with no known code is "outcome unknown", never "nothing was sent" (and never "Nothing was charged")
  const failedAnswer = send.isSuccess && send.data.status === "failed";
  const err = send.error instanceof ApiError ? testErrorWords(send.error.code, send.error.status, canVerify) : send.isError ? testErrorWords(undefined) : failedAnswer ? { text: TEST_FAILED_LINE, profileLink: false } : null;
  // ★ once the status holds THIS send's test, the line above (from the status) is the one result: "Sent at ..." here would sit beside "WhatsApp couldn't deliver the last test"
  const statusHasThisSend = send.isSuccess && isThisTest(extras.test, send.data.sentAt);
  // ★ a number that could not be READ is "couldn't check", never "no number" (and never a guessed mask)
  const maskUnread = !!extras.failed?.profilePhoneMask;
  const noPhone = !maskUnread && extras.profilePhoneMask === null ? profilePhoneReasonWords(extras.profilePhoneReason, canVerify) : null;
  const mask = maskUnread ? null : extras.profilePhoneMask ?? extras.test?.phoneMask ?? null;
  return (
    <div className="flex flex-col gap-1" data-test-sender>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={send.isPending} onClick={() => send.mutate()}>{send.isPending ? "Sending…" : label}</Button>
        <span className="text-micro text-muted-foreground">{testFeeLine()}</span>
      </div>
      {maskUnread && <p className="text-sm text-muted-foreground" data-mask-unread>We couldn&apos;t check your number just now. {onRetry && <button type="button" className="underline" onClick={onRetry}>Try again</button>}</p>}
      {noPhone && <p className="text-sm text-muted-foreground" data-no-phone>{noPhone.text} {noPhone.profileLink && <Link className="underline" href={TEST_PROFILE_HREF}>{TEST_PROFILE_LINK_TEXT}</Link>}</p>}
      {send.isSuccess && !failedAnswer && !statusHasThisSend && <p role="status" className="text-sm text-muted-foreground">Sent at {formatDateTime(send.data.sentAt)}{mask ? ` to ${mask}` : ""}.</p>}
      {err && (
        <p role="alert" className="text-sm text-destructive">
          {err.text} {err.profileLink && <Link className="underline" href={TEST_PROFILE_HREF}>{TEST_PROFILE_LINK_TEXT}</Link>}
        </p>
      )}
    </div>
  );
}

/** The last test, as the status holds it: "Sent at 3:42 pm to +91 ••••• •2345. Delivered and read." */
/** The last test when the status could not read it: said so, with Try again beside it where the page has a retry. Never "no test yet". */
export function LastTestUnread({ onRetry }: { onRetry?: () => void }) {
  return <>{TEST_UNREAD_LINE} {onRetry && <button type="button" className="underline" onClick={onRetry}>Try again</button>}</>;
}

export function lastTestWords(t: NonNullable<CartStatusExtras["test"]>, formatDateTime: (iso: string) => string): string {
  if (t.status === "failed") return `Tried at ${formatDateTime(t.lastAt)} to ${t.phoneMask}. ${TEST_MAYBE_LINE}`;
  return `Sent at ${formatDateTime(t.lastAt)} to ${t.phoneMask}. ${TEST_STATUS_WORDS[t.status]}.`;
}

/** "What would happen to your last 20 checkouts": read-only, the same gate as the real run. 6 rows first, the rest on request. A failed read says so. */
export function DryRunCard() {
  const q = useCartDryRun(true);
  const { formatNumber, formatDateTime, formatDate } = useLocale();
  const [all, setAll] = useState(false);
  const empty = !!q.data?.checkouts && q.data.checkouts.length === 0;
  const notice = q.data && q.data.checkouts ? dryRunNotice(q.data, empty) : "";
  const noticeEl = notice && q.data && q.data.checkouts ? <p className="text-sm font-medium" role="status" data-dry-run-notice>{notice}{isUnreadCode(q.data.blocker) && <> <button type="button" className="underline" data-dry-run-retry onClick={() => void q.refetch()}>Try again</button></>}</p> : null;
  // ★ an older api has no dry-run route: a 404 / NOT_FOUND is "absent", the card is not drawn (an error nobody could clear is worse than nothing)
  if (q.isError && isAbsentRead(q.error as { status?: number; code?: string; message?: string } | null)) return null;
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" data-dry-run>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">What would happen to your last 20 checkouts</h2>
        <span className="text-micro text-muted-foreground">nothing is sent from here</span>
      </div>
      {q.isPending ? (
        <LoadingState shape="table" label="Reading your last checkouts" />
      ) : q.isError || !q.data || q.data.checkouts === null ? (
        <ErrorState what="your last checkouts" reason="Nothing was sent." onRetry={() => void q.refetch()} />
      ) : q.data.checkouts.length === 0 ? (
        <>
          {noticeEl}
          {/* ★ a store Peakhour cannot read (no connection) is never "no checkout": that would show it as zero. A failed CHECK of the gate (unknown, plan_unknown) is not that: the checkouts were read (review 2026-12-25) */}
          {q.data.blocker === "no_store_connection" ? null : <p className="text-sm text-muted-foreground">No checkout was left recently.</p>}
        </>
      ) : (
        <>
          {noticeEl}
          <DryRunTable sending={!notice} rows={q.data.checkouts} all={all} onAll={() => setAll(true)} formatNumber={formatNumber} fmt={formatDateTime} fmtDate={(iso) => formatDate(iso, { day: "numeric", month: "short" })} />
        </>
      )}
    </section>
  );
}

const FIRST = 6;

/** A table on a wide screen, one stacked block per checkout on a phone (the prototype's `.stack`). */
export function DryRunTable({ sending = true, rows, all, onAll, formatNumber, fmt, fmtDate }: { sending?: boolean; rows: DryRunCheckout[]; all: boolean; onAll: () => void; formatNumber: (n: number, o?: Intl.NumberFormatOptions) => string; fmt: (iso: string) => string; fmtDate?: (iso: string) => string }) {
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <>
      <table className="w-full text-sm">
        <caption className="sr-only">What Peakhour would do with each of your last checkouts</caption>
        <thead className="max-sm:sr-only">
          <tr className="border-b text-left text-muted-foreground">
            <th scope="col" className="py-1.5 pr-3 font-medium">Left</th>
            <th scope="col" className="py-1.5 pr-3 font-medium">Cart</th>
            <th scope="col" className="py-1.5 pr-3 font-medium">Phone</th>
            <th scope="col" className="py-1.5 font-medium">What Peakhour would do</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((c, i) => {
            const w = dryRunWords(c, fmt, fmtDate, sending);
            return (
              <tr key={`${c.leftAt ?? "done"}-${i}`} className="border-b last:border-0 max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-3 max-sm:py-2">
                <td className="py-1.5 pr-3 max-sm:py-0">{c.leftAt ? fmt(c.leftAt) : "—"}</td>
                <td className="py-1.5 pr-3 tabular-nums max-sm:py-0 max-sm:text-right">{moneyMinor(c.totalMinor, c.currency, formatNumber)}</td>
                <td className="py-1.5 pr-3 max-sm:py-0">{c.phoneMask ?? "none"}</td>
                <td className={cn("py-1.5 max-sm:col-span-2 max-sm:py-0")}>
                  <span className="font-medium">{w.what}</span>
                  {w.why && <span className="block text-micro text-muted-foreground">{w.why}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-micro text-muted-foreground">
        Showing {shown.length} of {rows.length}. Same rules as the real reminders, read from Shopify now.{" "}
        {!all && rows.length > FIRST && <button type="button" className="underline" onClick={onAll}>Show all {rows.length}</button>}
      </p>
    </>
  );
}

/**
 * The first three tiles from the funnel. ★ They are labelled with the FUNNEL's own window ("last 28 days", "vs the 28 days before"), never the page's (review 2026-12-23).
 * Reminders off: "Counts start when reminders are on", not zeros. null: could not be read. "Orders after a reminder" takes numerator and denominator both from the funnel (one window).
 */
export function FunnelTiles({ funnel, remindersOn, compare, formatNumber }: { funnel: NonNullable<CartStatusExtras["funnel"]> | null; remindersOn: boolean; compare: boolean; formatNumber: (n: number) => string }) {
  if (!remindersOn) {
    const na = "Counts start when reminders are on";
    return (
      <>
        <Tile label="Checkouts left" na={na} />
        <Tile label="Could get a reminder" na={na} />
        <Tile label="Orders after a reminder" na={na} />
      </>
    );
  }
  if (funnel === null) {
    return (
      <>
        <Tile label="Checkouts left" na="Could not be read" source="every abandoned checkout Shopify reports" />
        <Tile label="Could get a reminder" na="Could not be read" source="had a phone and WhatsApp consent" />
        <Tile label="Orders after a reminder" na="Could not be read" source="checkout completed after a reminder" />
      </>
    );
  }
  // ★ a funnel that is not counting (stopped, WhatsApp or the template missing, no plan, no store connection) is not "nobody abandoned a checkout": the zeros are not drawn as figures
  if (funnel.notCounting && funnel.abandoned === 0) {
    const na = funnel.notCounting === "off" ? "Counts start when reminders are on" : notCountingWords(funnel.notCounting).replace(/^Not counting: /, "Not counting yet: ");
    return (
      <>
        <Tile label="Checkouts left" na={na} />
        <Tile label="Could get a reminder" na={na} />
        <Tile label="Orders after a reminder" na={na} />
      </>
    );
  }
  const win = funnelWindowOf(funnel);
  const vs = funnelVsLabel(win);
  const change = (a: number, b: number | null | undefined) => (typeof b === "number" && compare ? tileDeltaOf(a, b, vs) : undefined);
  const could = couldGetReminder(funnel);
  const last = `last ${win} days`;
  return (
    <>
      <Tile label="Checkouts left" value={formatNumber(funnel.abandoned)} delta={change(funnel.abandoned, funnel.prior?.abandoned)} source={`every abandoned checkout Shopify reports · ${last}`} />
      <Tile label="Could get a reminder" value={formatNumber(could)} delta={change(could, couldGetPrior(funnel.prior))} source={`${funnel.abandoned > 0 ? `${rateOf(could, funnel.abandoned)} of checkouts · ` : ""}had a phone and WhatsApp consent · ${last}`} />
      <Tile label="Orders after a reminder" value={formatNumber(funnel.orderedAfterReminder)} source={`${funnel.reminded > 0 ? `${rateOf(funnel.orderedAfterReminder, funnel.reminded)} of reminded · ` : ""}checkout completed after a reminder · ${last}`} />
    </>
  );
}
