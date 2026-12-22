"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/inbox/sdk-button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { useWaOrderRequestDecision } from "@/hooks/use-wa-conversations";
import { actionError } from "@/lib/inbox-customer";
import { channelLine, confirmWords, needsConfirm, stateLine, type OrderRequestDecision, type OrderRequestView } from "@/lib/order-request";

/**
 * INBOX: the markup of the ONE line above the reply box (what it says and when is `lib/inbox-reply-line.ts`'s, tested). It sits inside the box's
 * fixed bottom area, so it stays in view while the messages scroll. A line is a `group` named for what it is about; a line that reports a problem is
 * an alert, the rest are quiet status text.
 */

type Tone = "plain" | "warn" | "bad";
const ORDERS_HREF = "/dashboard/commerce/orders";
/** The order itself: Commerce > Orders opens it (`?order=`, on the order's own store `&store=`). Without the id (an older api, or a bad one) the link is the page. */
export const orderHref = (id: string | null, storeId: string | null = null) => (id ? `${ORDERS_HREF}?order=${encodeURIComponent(id)}${storeId ? `&store=${encodeURIComponent(storeId)}` : ""}` : ORDERS_HREF);

const TONE: Record<Tone, string> = { plain: "bg-background", warn: "bg-warning/10", bad: "bg-destructive/10" };

export function LineShell({ tone = "plain", label, testId, children, actions }: { tone?: Tone; label: string; testId: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div role="group" aria-label={label} data-testid={testId} className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t px-3 py-2 text-sm ${TONE[tone]}`}>
      <div className="min-w-44 flex-1 wrap-anywhere">{children}</div>
      {actions && <div className="flex flex-wrap items-center justify-end gap-1.5">{actions}</div>}
    </div>
  );
}

/** "The assistant is replying." Take over  /  "Needs: …" Hand back  /  "You're replying. The assistant is paused." Hand back. */
export function WhoLine({
  who,
  needs,
  person,
  action,
  note,
}: {
  who: "ai" | "team" | "me" | "person";
  needs: string;
  /** What the assistant noted the shopper needs: kept in view while a person holds the chat (`me`), where the line would otherwise drop it. */
  note?: string | null;
  /** Who holds it when it is not the signed-in person ("Joseph"); null = you. */
  person: string | null;
  action: { label: string; pending: boolean; disabled: boolean; confirm?: string; onClick: () => void } | null;
}) {
  const text =
    who === "ai" ? (
      "The assistant is replying."
    ) : who === "team" ? (
      <>
        <b className="font-semibold">Needs:</b> {needs}
      </>
    ) : (
      <>
        {who === "person" ? "With a person. The assistant is paused." : person ? `${person} is replying. The assistant is paused.` : "You’re replying. The assistant is paused."}
        {note && (
          <>
            {" "}
            <b className="font-semibold">Needs:</b> {note}
          </>
        )}
      </>
    );
  return (
    <LineShell label="Who is replying" testId="reply-line-who" actions={action && <Button size="xs" variant="outline" disabled={action.disabled || action.pending} data-agent-confirm={action.confirm} onClick={action.onClick}>{action.pending ? "…" : action.label}</Button>}>
      {text}
    </LineShell>
  );
}

/** "Needs: bulk price for 12 hampers" on its own, for when another line holds the slot above the box (the shopper's need must never be hidden). */
export function NeedsLine({ needs }: { needs: string }) {
  return (
    <LineShell label="What the shopper needs" testId="reply-line-needs">
      <b className="font-semibold">Needs:</b> {needs}
    </LineShell>
  );
}

/** Only in the last 2 hours of the 24: "Reply by 11:04 am. 38 minutes left." The who-button stays, so Hand back is never lost. */
export function WindowLine({ by, left, action }: { by: string; left: string; action: ReactNode }) {
  return (
    <LineShell tone="warn" label="Reply time" testId="reply-line-window" actions={action}>
      <b className="font-semibold">Reply by {by}.</b> {left}
    </LineShell>
  );
}

/**
 * An order request waiting for a decision, or one that did not go through. ★The buttons are the ones the api says this person may press: Allow
 * (the api's approve; a cancel or refund is named by the api and confirmed first, as they cannot be undone) and Decline. "Always allow" is not here:
 * after an Allow the next line offers it (`AutoOfferLine`). A decision disables both buttons while it runs; the api's own sentence is the toast.
 */
export function RequestLine({ threadId, request, onDecided }: { threadId: string; request: OrderRequestView; onDecided: (done: { request: OrderRequestView; decision: OrderRequestDecision }) => void }) {
  const decide = useWaOrderRequestDecision(threadId);
  const [asking, setAsking] = useState<OrderRequestDecision | null>(null);
  const r = request;
  const note = stateLine(r);
  const from = channelLine(r);
  const run = (decision: OrderRequestDecision) =>
    decide.mutate(
      { requestId: r.id, decision },
      {
        onSuccess: (res) => {
          toast.success(res.message);
          onDecided({ request: r, decision });
        },
        onError: (e) => toast.error(actionError(e, "Deciding this request")),
      },
    );
  const press = (decision: OrderRequestDecision) => (needsConfirm(r, decision) ? setAsking(decision) : run(decision));
  const words = asking ? confirmWords(r, asking) : null;
  const addressNow = r.kind === "address" && r.state === "waiting";
  const approve = r.can.approve && r.state !== "unknown" ? (r.state === "failed" ? "Try again" : addressNow ? "Allow" : r.approveLabel) : null;
  const tone: Tone = r.state === "failed" ? "bad" : r.state === "unknown" ? "warn" : "plain";
  const heading =
    r.state === "failed"
      ? r.kind === "address"
        ? "Address not changed."
        : r.kind === "cancel"
          ? "Order not cancelled."
          : "Refund not made."
      : r.state === "unknown"
        ? `We couldn’t confirm the ${r.kind === "address" ? "address change" : r.kind === "cancel" ? "cancel" : "refund"}.`
        : r.kind === "address"
          ? `Change address on order ${r.orderLabel}?`
          : `${r.title} · order ${r.orderLabel}`;
  return (
    <>
      <LineShell
        tone={tone}
        label={`Order request for ${r.orderLabel}`}
        testId="order-request"
        actions={
          <>
            {approve && (
              <Button size="xs" disabled={decide.isPending} onClick={() => press("once")}>
                {approve}
              </Button>
            )}
            {r.can.decline && (
              <Button size="xs" variant="ghost" disabled={decide.isPending} onClick={() => press("decline")}>
                Decline
              </Button>
            )}
          </>
        }
      >
        <p role={r.state === "waiting" ? undefined : "alert"} data-state={r.state}>
          <b className="font-semibold">{heading}</b>
        </p>
        {r.state === "waiting" && r.detail && <p className="text-muted-foreground">{r.detail}</p>}
        {from && <p className="text-xs text-muted-foreground">{from}</p>}
        {note && <p className="text-xs">{note}</p>}
        {/* only once the request names an order (readOrderRequest never builds a card without one, so this holds for every card; it stays a guard against a looser reader later) */}
        {r.orderLabel.trim() !== "" && <p className="text-xs"><Link className="underline" href={orderHref(r.orderId, r.storeId)}>{r.orderId ? `Open order ${r.orderLabel} in Commerce` : "Open orders in Commerce"}</Link></p>}
      </LineShell>
      {words && (
        <ConfirmAction
          open
          onOpenChange={(o) => !o && setAsking(null)}
          title={words.title}
          what={words.what}
          confirmLabel={words.confirmLabel}
          destructive={words.destructive}
          onConfirm={() => {
            const d = asking!;
            setAsking(null);
            run(d);
          }}
        />
      )}
    </>
  );
}

/** Right after Allow, for an owner or admin: "Change addresses automatically next time? Only before an order ships." */
export function AutoOfferLine({ pending, onTurnOn, onNotNow }: { pending: boolean; onTurnOn: () => void; onNotNow: () => void }) {
  return (
    <LineShell
      label="Automatic address changes"
      testId="reply-line-auto"
      actions={
        <>
          <Button size="xs" disabled={pending} onClick={onTurnOn}>
            {pending ? "Turning on…" : "Turn on"}
          </Button>
          <Button size="xs" variant="ghost" disabled={pending} onClick={onNotNow}>
            Not now
          </Button>
        </>
      }
    >
      <b className="font-semibold">Change addresses automatically next time?</b>
      <p className="text-muted-foreground">Only before an order ships.</p>
    </LineShell>
  );
}
