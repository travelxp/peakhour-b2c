"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { Input } from "@ui-sdk/react/input";
import { Button } from "@/components/inbox/sdk-button";
import {
  useCancelOrder,
  useChangeAddress,
  useRefundOrder,
  useRefundQuote,
  useSendDiscountCode,
  type RefundQuote,
} from "@/hooks/use-wa-conversations";
import { money, type PanelOrder } from "@/lib/inbox-customer";
import { mintIdempotencyKey } from "@/lib/wa-inbox-reply";
import {
  ACTIONS_NOTE,
  EMPTY_ADDRESS,
  DEFAULT_CODE_FORM,
  NOTIFY_CANCEL_LABEL,
  NOTIFY_REFUND_LABEL,
  ORDER_BUTTON_LABEL,
  REFUND_NOTE,
  SEND_CODE_LABEL,
  addressBody,
  addressDialog,
  cancelDialog,
  codeBody,
  codeDialog,
  doneToast,
  isUnknownOutcome,
  nextKey,
  orderActionError,
  orderButtons,
  refundRequest,
  refundSentence,
  refundTitle,
  type AddressForm,
  type CodeForm,
} from "@/lib/inbox-order-actions";

/**
 * Order actions from a conversation (lane G1), beside an order in the customer panel: Change address · Cancel order · Refund, and, on the panel,
 * Send a discount code. MARKUP ONLY: which buttons show (the api's `actions`), what each dialog says it will do, the forms' checks and the key a
 * retry goes out under are `lib/inbox-order-actions.ts`'s, tested there.
 *
 * ★EVERY ACTION ASKS TO CONFIRM, and the dialog states exactly what happens. ★ONE KEY PER DIALOG: it is minted when the dialog opens, so a
 * double click or a retry writes once (the api keys the write by it); a refusal spends it and the next press mints another. ★NO PEAKS: none of
 * it uses AI.
 */

type Which = "address" | "cancel" | "refund";

function Shell({ open, onClose, title, description, pending, children }: { open: boolean; onClose: () => void; title: string; description: string; pending: boolean; children: React.ReactNode }) {
  // ★NOT CLOSABLE WHILE A WRITE IS IN FLIGHT (Escape or a click outside would drop its answer: the toast, or the code for the reply box)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-3 overflow-y-auto rounded-lg border bg-background p-4 shadow-lg">
        <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Lines({ lines }: { lines: string[] }) {
  return (
    <ul className="space-y-1 text-sm text-muted-foreground">
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

function Footer({ onClose, closeLabel, confirm, pending, disabled, onConfirm, tone }: { onClose: () => void; closeLabel: string; confirm: string; pending: boolean; disabled?: boolean; onConfirm: () => void; tone?: "destructive" }) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <Button variant="ghost" size="sm" onClick={onClose} disabled={pending}>
        {closeLabel}
      </Button>
      <Button variant={tone === "destructive" ? "destructive" : "default"} size="sm" onClick={onConfirm} disabled={pending || disabled}>
        {pending ? "Working…" : confirm}
      </Button>
    </div>
  );
}

function ErrorLine({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-foreground">
      {text}
    </p>
  ) : null;
}

function CancelDialog({ threadId, order, onClose }: { threadId: string; order: PanelOrder; onClose: () => void }) {
  const [key, setKey] = useState(mintIdempotencyKey);
  const [notify, setNotify] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [kept, setKept] = useState(false);
  const m = useCancelOrder(threadId, order.orderId, (r) => toast.success(doneToast("cancel", r)));
  const copy = cancelDialog(order, notify);
  return (
    <Shell open onClose={onClose} title={copy.title} description="Confirm cancelling this order." pending={m.isPending}>
      <Lines lines={copy.lines} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} disabled={m.isPending || kept} />
        {NOTIFY_CANCEL_LABEL}
      </label>
      <ErrorLine text={error} />
      <Footer
        onClose={onClose}
        closeLabel={copy.keep}
        confirm={copy.confirm}
        tone="destructive"
        pending={m.isPending}
        disabled={locked}
        onConfirm={() => {
          setError(null);
          m.mutate(
            { notifyCustomer: notify, idempotencyKey: key },
            {
              onSuccess: () => onClose(),
              onError: (e) => {
                setError(orderActionError(e, "Cancelling the order"));
                setLocked(isUnknownOutcome(e));
                const next = nextKey(key, e);
                setKey(next);
                setKept(next === key);
              },
            },
          );
        }}
      />
    </Shell>
  );
}

function RefundDialog({ threadId, order, onClose }: { threadId: string; order: PanelOrder; onClose: () => void }) {
  const [key, setKey] = useState(mintIdempotencyKey);
  const [mode, setMode] = useState<"full" | "lines" | "amount">("full");
  const [amount, setAmount] = useState("");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [notify, setNotify] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quote, setQuote] = useState<{ sig: string; data: RefundQuote } | null>(null);
  const [locked, setLocked] = useState(false);
  // ★THE KEY IS KEPT AFTER AN ANSWER WE CANNOT READ, SO THE FORM IS FROZEN: the api keys a write by what it says, so a changed refund under the old key would be a SECOND refund
  const [kept, setKept] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // the last quote read, whatever it was read for: the item list and the currency come from it, so they stay put while the next quote loads (a focused quantity box must not unmount)
  const [last, setLast] = useState<RefundQuote | null>(null);
  const quoteM = useRefundQuote(threadId, order.orderId);
  const refundM = useRefundOrder(threadId, order.orderId, (r) => toast.success(doneToast("refund", r)));
  const req = refundRequest({ mode, amount, qty });
  const { mutate: askQuote } = quoteM;
  const sig = JSON.stringify(req.ok ? req.request : null);

  // What Shopify would refund for what is chosen, read again as the choice changes (a read: nothing is written).
  // ★THE QUOTE IS TAGGED WITH THE CHOICE IT WAS READ FOR and dropped the moment the choice changes, so the button never offers an amount for another choice.
  useEffect(() => {
    let current = true;
    setLoadError(null);
    setQuote((q) => (q && q.sig === sig ? q : null));
    const timer = setTimeout(() => {
      askQuote(req.ok ? { request: req.request } : {}, {
        onSuccess: (q) => {
          if (!current) return;
          setQuote({ sig, data: q });
          setLast(q);
        },
        onError: (e) => current && setLoadError(orderActionError(e, "Reading the refund")),
      });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askQuote, sig, order.orderId]);

  const fresh = quote && quote.sig === sig ? quote.data : null;
  const plan = req.ok && fresh?.plan ? fresh.plan : null;
  const lines = last?.lines ?? [];
  const frozen = refundM.isPending || kept;
  return (
    <Shell open onClose={onClose} title={refundTitle(order)} description="Confirm refunding this order." pending={refundM.isPending}>
      <fieldset className="space-y-1.5 text-sm" disabled={frozen}>
        <legend className="sr-only">What to refund</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="refund-mode" checked={mode === "full"} onChange={() => setMode("full")} /> The whole order
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="refund-mode" checked={mode === "lines"} onChange={() => setMode("lines")} /> Some of the items
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="refund-mode" checked={mode === "amount"} onChange={() => setMode("amount")} /> An amount
        </label>
      </fieldset>
      {mode === "lines" && (
        <ul className="space-y-1.5 text-sm">
          {lines.length === 0 && <li className="text-muted-foreground">Loading the items…</li>}
          {lines.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{l.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                {l.unitPrice ? money({ amount: l.unitPrice, currency: last?.currency ?? "" }) : ""}
                <Input
                  type="number"
                  min={0}
                  max={l.refundable}
                  value={String(qty[l.id] ?? 0)}
                  aria-label={`Quantity of ${l.name} to refund`}
                  className="w-16"
                  disabled={frozen}
                  onChange={(e) => setQty((cur) => ({ ...cur, [l.id]: Math.max(0, Math.min(l.refundable, Math.floor(Number(e.target.value) || 0))) }))}
                />
                of {l.refundable}
              </span>
            </li>
          ))}
        </ul>
      )}
      {mode === "amount" && (
        <Input value={amount} inputMode="decimal" placeholder={`Amount in ${last?.currency || "your store’s currency"}`} aria-label="Amount to refund" disabled={frozen} onChange={(e) => setAmount(e.target.value)} />
      )}
      <p className="text-sm" data-testid="refund-sentence">
        {req.ok ? refundSentence(order, plan, req.request.mode) : req.reason}
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} disabled={frozen} />
        {NOTIFY_REFUND_LABEL}
      </label>
      <p className="text-xs text-muted-foreground">{REFUND_NOTE}</p>
      <ErrorLine text={error ?? loadError} />
      <Footer
        onClose={onClose}
        closeLabel="Don’t refund"
        confirm={plan ? `Refund ${money({ amount: plan.amount, currency: plan.currency })}` : "Refund"}
        tone="destructive"
        pending={refundM.isPending}
        disabled={!plan || locked}
        onConfirm={() => {
          if (!req.ok) return;
          setError(null);
          refundM.mutate(
            { request: req.request, notifyCustomer: notify, idempotencyKey: key },
            {
              onSuccess: () => onClose(),
              onError: (e) => {
                setError(orderActionError(e, "Refunding the order"));
                setLocked(isUnknownOutcome(e));
                const next = nextKey(key, e);
                setKey(next);
                setKept(next === key);
              },
            },
          );
        }}
      />
    </Shell>
  );
}

const ADDRESS_FIELDS: Array<[keyof AddressForm, string, string?]> = [
  ["firstName", "First name"],
  ["lastName", "Last name"],
  ["address1", "Street address"],
  ["address2", "Apartment, suite (optional)"],
  ["city", "City"],
  ["provinceCode", "State or region code (optional)", "like MH"],
  ["zip", "Postal code"],
  ["countryCode", "Country code", "like IN"],
  ["phone", "Phone (optional)"],
];

function AddressDialog({ threadId, order, onClose }: { threadId: string; order: PanelOrder; onClose: () => void }) {
  const [key, setKey] = useState(mintIdempotencyKey);
  const [form, setForm] = useState<AddressForm>(EMPTY_ADDRESS);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [kept, setKept] = useState(false);
  const m = useChangeAddress(threadId, order.orderId, (r) => toast.success(doneToast("address", r)));
  const copy = addressDialog(order);
  return (
    <Shell open onClose={onClose} title={copy.title} description="Confirm changing this order's shipping address." pending={m.isPending}>
      <Lines lines={copy.lines} />
      <div className="grid grid-cols-2 gap-2">
        {ADDRESS_FIELDS.map(([field, label, hint]) => (
          <label key={field} className={`space-y-0.5 text-xs ${field === "address1" || field === "address2" ? "col-span-2" : ""}`}>
            <span className="text-muted-foreground">{label}</span>
            <Input value={form[field]} placeholder={hint} disabled={m.isPending || kept} autoComplete="off" onChange={(e) => setForm((f) => ({ ...f, [field]: e.target.value }))} />
          </label>
        ))}
      </div>
      <ErrorLine text={error} />
      <Footer
        onClose={onClose}
        closeLabel="Keep the address"
        confirm={copy.confirm}
        pending={m.isPending}
        disabled={locked}
        onConfirm={() => {
          const body = addressBody(form);
          if (!body.ok) {
            setError(body.reason);
            return;
          }
          setError(null);
          m.mutate(
            { address: body.address, idempotencyKey: key },
            {
              onSuccess: () => onClose(),
              onError: (e) => {
                setError(orderActionError(e, "Changing the address"));
                setLocked(isUnknownOutcome(e));
                const next = nextKey(key, e);
                setKey(next);
                setKept(next === key);
              },
            },
          );
        }}
      />
    </Shell>
  );
}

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

function CodeDialog({ threadId, onInsert, onClose }: { threadId: string; onInsert: (text: string) => void; onClose: () => void }) {
  const [key, setKey] = useState(mintIdempotencyKey);
  const [form, setForm] = useState<CodeForm>(DEFAULT_CODE_FORM);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [kept, setKept] = useState(false);
  // the sentence goes to the reply box from the hook's own success callback, so it still lands if the person has opened another conversation meanwhile
  const m = useSendDiscountCode(threadId, (r) => onInsert(r.text));
  const copy = codeDialog(form);
  return (
    <Shell open onClose={onClose} title={copy.title} description="Confirm making a discount code for this customer." pending={m.isPending}>
      <Lines lines={copy.lines} />
      <fieldset className="flex gap-4 text-sm" disabled={m.isPending || kept}>
        <legend className="sr-only">Kind of discount</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="code-kind" checked={form.kind === "percent"} onChange={() => setForm((f) => ({ ...f, kind: "percent" }))} /> Percent off
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="code-kind" checked={form.kind === "amount"} onChange={() => setForm((f) => ({ ...f, kind: "amount" }))} /> Amount off
        </label>
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-0.5 text-xs">
          <span className="text-muted-foreground">{form.kind === "percent" ? "Percent (1 to 90)" : "Amount, in your store’s currency"}</span>
          <Input value={form.value} inputMode="decimal" disabled={m.isPending || kept} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} />
        </label>
        <label className="space-y-0.5 text-xs">
          <span className="text-muted-foreground">Lasts (days)</span>
          <Input value={form.days} inputMode="numeric" disabled={m.isPending || kept} onChange={(e) => setForm((f) => ({ ...f, days: e.target.value }))} />
        </label>
      </div>
      <ErrorLine text={error} />
      <Footer
        onClose={onClose}
        closeLabel="Don’t make a code"
        confirm={copy.confirm}
        pending={m.isPending}
        disabled={locked}
        onConfirm={() => {
          const body = codeBody(form);
          if (!body.ok) {
            setError(body.reason);
            return;
          }
          setError(null);
          m.mutate(
            { ...body.body, idempotencyKey: key },
            {
              onSuccess: () => onClose(),
              onError: (e) => {
                setError(orderActionError(e, "Making the code"));
                setLocked(isUnknownOutcome(e));
                const next = nextKey(key, e);
                setKey(next);
                setKept(next === key);
              },
            },
          );
        }}
      />
    </Shell>
  );
}

export function ActionsNote() {
  return <p className="text-micro text-muted-foreground">{ACTIONS_NOTE}</p>;
}
