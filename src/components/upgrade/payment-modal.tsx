"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { onePress } from "@/lib/one-press";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { mobileSnapshot, subscribeMobile } from "@/hooks/use-mobile";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { intervalSuffix } from "@/lib/billing-terms";
import { endingSentence } from "@/lib/discount-ending";
import { fmtNum } from "@/lib/number-format";

import { formatInBusinessZone } from "@/lib/zoned-format";
/**
 * On-site payment overlay for native subscription checkout. The API's
 * /v1/billing/checkout returns a { gateway, embed, summary } payload; this
 * renders the matching gateway's native surface:
 *   • stripe   → embedded Checkout mounted INSIDE our modal (desktop) /
 *                bottom sheet (mobile).
 *   • razorpay → Razorpay Checkout.js overlay (its own full-screen surface).
 *   • payu     → PayU Bolt overlay (its own surface).
 * The buyer-facing `summary` (seller entity + tax label, Phase 6) renders above
 * the Stripe iframe and — for India — in a pre-overlay step that also offers
 * optional GSTIN capture (input credit) before the Razorpay surface opens.
 */

/** Buyer-facing checkout summary from the api — the tax label is derived from
 *  the SAME plan flag that stamps the charge, so copy and money always agree. */
export interface CheckoutSummary {
  /** cfg_plans.key on a subscription. Absent on a one-time Peaks pack. */
  tier?: string;
  /** cfg_addons.key on a one-time Peaks pack. Absent on a subscription. */
  packKey?: string;
  /** Human plan or pack name — always prefer over the machine key. */
  tierLabel?: string;
  /** Peaks granted, on a pack summary only. */
  credits?: number;
  amount: number;
  currency: string;
  /** A discount that ends: how long it holds, the day it ends and the price after it (the api's). */
  discountDurationTerms?: number | null;
  discountFullPriceAt?: string;
  listAmount?: number;
  /** ABSENT on a one-time pack. Rendering "/mo" beside a one-off price would
   *  tell the buyer they are starting a subscription they are not. */
  interval?: "month" | "quarter" | "year";
  buyerCountry: string;
  taxIncluded: boolean;
  taxLabel: string;
  sellerName: string;
  sellerCountry: string | null;
  merchantOfRecord: "self" | "stripe";
  /** When the first charge is due; absent = now. */
  startsAt?: string;
  /** Why it waits (with `startsAt`): the business's free trial (owner answer
   *  1, 2026-10-21: a purchase during a trial is charged when it ends), or
   *  the plan held now (a plan change, D21). */
  startsAfter?: "trial" | "current_plan";
}

export type CheckoutResult =
  | {
      gateway: "stripe";
      embed: { kind: "stripe"; clientSecret: string; publishableKey: string };
      summary?: CheckoutSummary;
    }
  | {
      gateway: "razorpay";
      embed: {
        kind: "razorpay";
        /** Set for a SUBSCRIPTION (an e-mandate is authorised). */
        subscriptionId?: string;
        /** Set for a ONE-TIME pack purchase (an order is charged once).
         *  Exactly one of the two is present; the launcher branches on it. */
        orderId?: string;
        /** Paise/cents — required by Checkout.js alongside `order_id`. */
        amountMinor?: number;
        currency?: string;
        keyId: string;
        prefill?: { name?: string; email?: string };
      };
      summary?: CheckoutSummary;
    }
  | {
      gateway: "payu";
      embed: { kind: "payu"; action: string; params: Record<string, string> };
      summary?: CheckoutSummary;
    };

declare global {
  interface Window {
    // Razorpay Checkout.js + PayU Bolt are external globals — we call a narrow slice.
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
    bolt?: { launch: (data: Record<string, string>, handlers: Record<string, unknown>) => void };
  }
}

function loadScript(src: string, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") return reject(new Error("no document"));
    if (document.getElementById(id)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.id = id;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      // Remove the failed tag so a later attempt actually re-injects instead of
      // seeing a dead tag by id and resolving against a missing global.
      s.remove();
      reject(new Error(`Failed to load ${src}`));
    };
    document.body.appendChild(s);
  });
}

/** Locale currency formatting, with a raw fallback for an unknown code. */
function fmtAmount(amount: number, currency: string): string {
  try {
    return fmtNum(amount, { style: "currency", currency });
  } catch {
    return `${currency} ${amount}`;
  }
}

function SummaryLine({ summary }: { summary: CheckoutSummary }) {
  return (
    <div className="rounded-xl border bg-muted/40 px-4 py-3 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium truncate">
          {summary.tierLabel || summary.tier || summary.packKey}
          {/* The Peaks count is the ONE number that tells the packs apart —
              without it the overlay shows a name and a price and the buyer
              cannot check they picked the right pack. */}
          {summary.credits ? (
            <span className="text-muted-foreground font-normal">
              {" "}
              · {fmtNum(summary.credits)} Peaks
            </span>
          ) : null}
        </span>
        <span className="font-semibold whitespace-nowrap">
          {/* Formatted, not concatenated: the api sends "49.00" to the pack card
              and 49 here, so raw interpolation quoted the same purchase two
              different ways on two surfaces. */}
          {fmtAmount(summary.amount, summary.currency)}
          {/* No suffix on a one-time pack — "/mo" beside a one-off price tells
              the buyer they are starting a subscription they are not. */}
          {summary.interval ? intervalSuffix(summary.interval) : ""}
        </span>
      </div>
      {summary.interval && endingSentence(summary, summary.currency, summary.interval) ? (
        <p className="mt-1 text-xs">{endingSentence(summary, summary.currency, summary.interval)}</p>
      ) : null}
      {/* The card is collected now, and nothing is charged until the date:
          the trial's end (owner answer 1) or the plan held running out (D21). */}
      {summary.startsAt ? (
        <p className="mt-1 text-xs text-success-on-tint">
          Nothing to pay until {formatInBusinessZone(summary.startsAt, undefined, { day: "numeric", month: "short", year: "numeric" })}{summary.startsAfter === "trial" ? ", when your free trial ends" : ", when your current plan ends"}.
        </p>
      ) : null}
      <div className="text-muted-foreground mt-1 flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <span>{summary.taxLabel}</span>
        <span>
          Sold by {summary.sellerName}
          {summary.sellerCountry ? ` (${summary.sellerCountry})` : ""}
        </span>
      </div>
    </div>
  );
}

interface PaymentModalProps {
  checkout: CheckoutResult | null;
  onOpenChange: (open: boolean) => void;
  /** Fired when the buyer completes the gateway flow (Razorpay/PayU handlers);
   *  Stripe redirects to its return_url so it closes via navigation. */
  onSuccess?: () => void;
}

export function PaymentModal({ checkout, onOpenChange, onSuccess }: PaymentModalProps) {
  if (!checkout) return null;
  if (checkout.gateway === "stripe") {
    return (
      <StripeEmbedded
        embed={checkout.embed}
        summary={checkout.summary}
        onOpenChange={onOpenChange}
      />
    );
  }
  return (
    <GatewayLauncher checkout={checkout} onOpenChange={onOpenChange} onSuccess={onSuccess} />
  );
}

// ── Stripe: embedded Checkout inside our responsive shell ────────────────────

// The shell (Dialog vs Drawer) is read from the media query SYNCHRONOUSLY, on
// the very render that first mounts the Stripe iframe, and then KEPT: a shell
// that followed the query would unmount the iframe mid-payment when a tablet
// rotates or a window is resized across the breakpoint (card details lost,
// "multiple Embedded Checkout objects"). The modal only ever mounts after a
// click, on the client; on the server the snapshot is null and nothing renders.
const noShellOnServer = () => null;

function StripeEmbedded({
  embed,
  summary,
  onOpenChange,
}: {
  embed: Extract<CheckoutResult, { gateway: "stripe" }>["embed"];
  summary?: CheckoutSummary;
  onOpenChange: (open: boolean) => void;
}) {
  // null on the server; on the client, the shell of the first render, kept.
  const live = useSyncExternalStore<boolean | null>(subscribeMobile, mobileSnapshot, noShellOnServer);
  const [isMobile] = useState(live);

  // Missing keys (e.g. STRIPE_PUBLISHABLE_KEY unset) would make loadStripe('')
  // reject into a blank modal — fail friendly instead.
  const invalid = !embed.publishableKey || !embed.clientSecret;
  useEffect(() => {
    if (invalid) {
      toast.error("Payment isn't available right now. Please try again later.");
      onOpenChange(false);
    }
  }, [invalid, onOpenChange]);

  // loadStripe returns a promise; memoise per publishable key so we don't
  // re-init Stripe.js on every render.
  const stripePromise = useMemo<Promise<Stripe | null> | null>(
    () => (invalid ? null : loadStripe(embed.publishableKey)),
    [invalid, embed.publishableKey],
  );
  const options = useMemo(() => ({ clientSecret: embed.clientSecret }), [embed.clientSecret]);

  if (invalid || isMobile === null) return null;

  const body = (
    <>
      {summary ? (
        <div className="px-1 pb-3">
          <SummaryLine summary={summary} />
        </div>
      ) : null}
      <EmbeddedCheckoutProvider stripe={stripePromise} options={options}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </>
  );

  if (isMobile) {
    return (
      <Drawer open onOpenChange={onOpenChange}>
        <DrawerContent className="max-h-[92vh]">
          <DrawerHeader className="sr-only">
            <DrawerTitle>Complete your payment</DrawerTitle>
          </DrawerHeader>
          {/* data-vaul-no-drag: let the Stripe iframe scroll without vaul
              hijacking the touch as a drag-to-dismiss gesture. */}
          <div data-vaul-no-drag className="overflow-y-auto px-2 pb-4">
            {body}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader className="sr-only">
          <DialogTitle>Complete your payment</DialogTitle>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}

// ── Razorpay / PayU: launch the gateway's own overlay ────────────────────────
//
// ⚠️ VERIFY(sdk): the Razorpay Checkout.js + PayU Bolt call shapes below follow
// the vendors' documented signatures but are UNTESTED until the IN test keys
// land — round-trip both before enabling. PayU is the IN backup gateway.

const RAZORPAY_SRC = "https://checkout.razorpay.com/v1/checkout.js";
const PAYU_BOLT_SRC = "https://jssdk.payu.in/bolt/bolt.min.js";

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;

function GatewayLauncher({
  checkout,
  onOpenChange,
  onSuccess,
}: {
  checkout: Extract<CheckoutResult, { gateway: "razorpay" | "payu" }>;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}) {
  const summary = checkout.summary;
  // India self-MoR: offer optional GSTIN capture (buyer input credit on the GST
  // invoice) BEFORE handing off to the gateway overlay. Skipping is fine — the
  // field also lives in Settings → Billing. Non-IN goes straight to the overlay.
  const needsGstGate = summary?.buyerCountry === "IN" && summary.merchantOfRecord === "self";
  const [gate, setGate] = useState<"checking" | "prompt" | "launch">(
    needsGstGate ? "checking" : "launch",
  );
  const [gstin, setGstin] = useState("");
  const [savingGstin, setSavingGstin] = useState(false);
  // ★ONE PRESS (owner answer 4: a double click on Pay never pays twice): a
  //  latch, not only the disabled state, so a second click in the same frame,
  //  before React re-renders the button, is ignored too.
  //  (lib/one-press.ts; never released: the overlay launches once. Continue
  //  and Skip both take it.)
  const [press] = useState(onePress);

  useEffect(() => {
    if (!needsGstGate) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await api.get<{ billingProfile?: { gstin?: string } }>("/v1/billing/profile");
        if (cancelled) return;
        setGate(r?.billingProfile?.gstin ? "launch" : "prompt");
      } catch {
        if (!cancelled) setGate("launch"); // never block payment on the profile read
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [needsGstGate]);

  // Guard so the overlay is launched exactly once per checkout payload.
  const launched = useRef(false);

  useEffect(() => {
    if (gate !== "launch" || launched.current) return;
    launched.current = true;

    (async () => {
      try {
        if (checkout.gateway === "razorpay") {
          const { subscriptionId, orderId, amountMinor, currency, keyId, prefill } = checkout.embed;
          await loadScript(RAZORPAY_SRC, "razorpay-checkout");
          if (!window.Razorpay) throw new Error("Razorpay SDK unavailable");
          const rzp = new window.Razorpay({
            key: keyId,
            // An ORDER (one-time pack) and a SUBSCRIPTION are different
            // Checkout.js modes. Sending both would be ambiguous; sending the
            // wrong one silently opens an overlay that charges nothing.
            ...(orderId
              ? {
                  order_id: orderId,
                  ...(amountMinor !== undefined ? { amount: amountMinor } : {}),
                  ...(currency ? { currency } : {}),
                }
              : { subscription_id: subscriptionId }),
            // Seller identity is data-driven from the billing entity's invoice
            // branding (Phase 6) — never hardcoded.
            name: summary?.sellerName || "Peakhour",
            ...(summary
              ? {
                  description: `${summary.tierLabel || summary.tier || summary.packKey} — ${summary.taxLabel}`,
                }
              : {}),
            ...(prefill ? { prefill } : {}),
            handler: () => {
              onSuccess?.();
              onOpenChange(false);
            },
            modal: { ondismiss: () => onOpenChange(false) },
          });
          rzp.open();
        } else {
          // PayU Bolt: launch with the server-built params (incl. hash).
          await loadScript(PAYU_BOLT_SRC, "payu-bolt");
          if (!window.bolt) throw new Error("PayU Bolt SDK unavailable");
          window.bolt.launch(checkout.embed.params, {
            responseHandler: (res: { response?: { txnStatus?: string } }) => {
              if (res?.response?.txnStatus === "SUCCESS") onSuccess?.();
              onOpenChange(false);
            },
            catchException: () => {
              toast.error("Payment could not be started. Please try again.");
              onOpenChange(false);
            },
          });
        }
      } catch {
        toast.error("Payment could not be started. Please try again.");
        onOpenChange(false);
      }
    })();
  }, [gate, checkout, onOpenChange, onSuccess, summary]);

  const continueToPayment = async () => {
    const value = gstin.trim().toUpperCase();
    if (value && !GSTIN_RE.test(value)) {
      toast.error("That GSTIN doesn't look right — it's 15 characters, e.g. 22AAAAA0000A1Z5");
      return;
    }
    if (!press.take()) return;
    if (value) {
      setSavingGstin(true);
      try {
        // Merge-PUT: only touches gstin (+ derives place of supply from it).
        await api.put("/v1/billing/profile", { gstin: value, placeOfSupplyState: value.slice(0, 2) });
      } catch {
        toast.error("Couldn't save the GSTIN — you can add it later in Settings → Billing.");
      } finally {
        setSavingGstin(false);
      }
    }
    setGate("launch");
  };

  if (gate === "prompt" && summary) {
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Complete your purchase</DialogTitle>
          </DialogHeader>
          <SummaryLine summary={summary} />
          <div className="space-y-1">
            <label htmlFor="checkout-gstin" className="text-xs font-medium text-muted-foreground">
              GSTIN (optional — for your input tax credit)
            </label>
            <Input
              id="checkout-gstin"
              value={gstin}
              placeholder="22AAAAA0000A1Z5"
              onChange={(e) => setGstin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void continueToPayment();
              }}
            />
            <p className="text-muted-foreground text-xs">
              Businesses: add your GSTIN so it prints on your tax invoice. You can also add it later
              in Settings → Billing.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => press.take() && setGate("launch")} disabled={savingGstin}>
              Skip
            </Button>
            <Button onClick={continueToPayment} disabled={savingGstin}>
              {savingGstin ? "Saving…" : "Continue to payment"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (gate === "checking") {
    // Never render "nothing" while the profile read is in flight — a dead click
    // invites a re-click that would mint a second gateway subscription.
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Preparing payment…</DialogTitle>
          </DialogHeader>
          {summary ? <SummaryLine summary={summary} /> : null}
          <p className="text-muted-foreground text-sm">One moment — opening the secure payment window.</p>
        </DialogContent>
      </Dialog>
    );
  }

  // The gateway renders its own overlay; nothing for us to draw once launched.
  return null;
}
