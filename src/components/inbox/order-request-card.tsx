"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/inbox/sdk-button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { useWaOrderRequestDecision } from "@/hooks/use-wa-conversations";
import { actionError } from "@/lib/inbox-customer";
import { channelLine, confirmWords, needsConfirm, readOrderRequest, stateLine, visibleButtons, type OrderRequestDecision } from "@/lib/order-request";

/**
 * OR: a shopper's order request (WhatsApp or website chat) waiting for the team, just above the reply box (under "What the shopper needs"). The words are the api's;
 * the buttons are the ones the api says this person may press. ★A decision disables all of them while it runs, and the api's `message`
 * is the toast; on an error they come back.
 */
export function OrderRequestCard({ threadId, request }: { threadId: string; request: unknown }) {
  const r = readOrderRequest(request);
  const decide = useWaOrderRequestDecision(threadId);
  const [asking, setAsking] = useState<OrderRequestDecision | null>(null);
  if (!r) return null;
  const buttons = visibleButtons(r);
  const note = stateLine(r);
  const from = channelLine(r);
  const run = (decision: OrderRequestDecision) =>
    decide.mutate(
      { requestId: r.id, decision },
      {
        onSuccess: (res) => toast.success(res.message),
        onError: (e) => toast.error(actionError(e, "Deciding this request")),
      },
    );
  const press = (decision: OrderRequestDecision) => (needsConfirm(r, decision) ? setAsking(decision) : run(decision));
  const words = asking ? confirmWords(r, asking) : null;
  return (
    <section aria-label={`Order request for ${r.orderLabel}`} data-testid="order-request" data-state={r.state} className="border-t bg-warning/10 px-3 py-2 text-sm">
      <p className="text-xs font-medium text-muted-foreground">Waiting on you · {r.orderLabel}</p>
      <p className="mt-0.5 font-medium wrap-anywhere">{r.title}</p>
      {r.detail && <p className="text-muted-foreground wrap-anywhere">{r.detail}</p>}
      {from && <p className="text-xs text-muted-foreground">{from}</p>}
      {note && <p role="status" className="mt-1 text-xs wrap-anywhere">{note}</p>}
      {buttons.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {buttons.map((b) => (
            <Button key={b.decision} size="xs" variant={b.decision === "once" ? "default" : "outline"} disabled={decide.isPending} onClick={() => press(b.decision)}>
              {b.label}
            </Button>
          ))}
        </div>
      )}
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
    </section>
  );
}
