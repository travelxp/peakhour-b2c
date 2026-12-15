"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/inbox/sdk-button";
import type { PanelOrder } from "@/lib/inbox-customer";
import { ACTIONS_NOTE, ORDER_BUTTON_LABEL, SEND_CODE_LABEL, orderButtons } from "@/lib/inbox-order-actions";

/**
 * Order actions from a conversation (lane G1), beside an order in the customer panel: Change address · Cancel order · Refund, and, on the panel,
 * Send a discount code. The buttons only: which ones show is the api's `actions`, and each dialog loads when its button is first pressed.
 */

type Which = "address" | "cancel" | "refund";

// next/dynamic reads its options at build time: they must be an object literal in each call
const Opening = () => (
  <span role="status" data-loading="true" className="text-micro text-muted-foreground">
    Opening…
  </span>
);
const CancelDialog = dynamic(() => import("@/components/inbox/order-action-dialogs").then((m) => m.CancelDialog), { ssr: false, loading: Opening });
const RefundDialog = dynamic(() => import("@/components/inbox/order-action-dialogs").then((m) => m.RefundDialog), { ssr: false, loading: Opening });
const AddressDialog = dynamic(() => import("@/components/inbox/order-action-dialogs").then((m) => m.AddressDialog), { ssr: false, loading: Opening });
const CodeDialog = dynamic(() => import("@/components/inbox/order-action-dialogs").then((m) => m.CodeDialog), { ssr: false, loading: Opening });

/** The buttons under one order. Nothing renders when the api offers this person nothing here (a viewer, a fulfilled order, a store without the grant). */
export function OrderActions({ threadId, order }: { threadId: string; order: PanelOrder }) {
  const [open, setOpen] = useState<Which | null>(null);
  const buttons = orderButtons(order.actions);
  if (buttons.length === 0) return null;
  return (
    <>
      <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="order-actions">
        {buttons.map((b) => (
          <Button key={b} size="xs" variant="outline" onClick={() => setOpen(b)}>
            {ORDER_BUTTON_LABEL[b]}
          </Button>
        ))}
      </div>
      {open === "cancel" && <CancelDialog threadId={threadId} order={order} onClose={() => setOpen(null)} />}
      {open === "refund" && <RefundDialog threadId={threadId} order={order} onClose={() => setOpen(null)} />}
      {open === "address" && <AddressDialog threadId={threadId} order={order} onClose={() => setOpen(null)} />}
    </>
  );
}

/** "Send a discount code": makes the code, then hands the sentence to the reply box. ★Never sends it. */
export function SendCode({ threadId, onInsert }: { threadId: string; onInsert: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="xs" variant="outline" onClick={() => setOpen(true)}>
        {SEND_CODE_LABEL}
      </Button>
      {open && <CodeDialog threadId={threadId} onInsert={onInsert} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ActionsNote() {
  return <p className="text-micro text-muted-foreground">{ACTIONS_NOTE}</p>;
}
