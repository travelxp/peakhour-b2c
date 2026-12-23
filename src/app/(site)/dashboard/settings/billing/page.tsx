"use client";
import { fmtNum } from "@/lib/number-format";

import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useLocale } from "@/hooks/use-locale";
import { useDashboardOrg, useExtendTrial } from "@/hooks/use-dashboard-org";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { featureLabel } from "@/lib/pricing";
import { useQueryClient } from "@tanstack/react-query";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState } from "@/components/console/page-states";
import { cardLine, usePaymentMethod, useReplacePaymentMethod } from "@/lib/api/payment-method";
import { TaxAndInvoices } from "@/components/settings-tax-invoices";
import { UpgradePlanDialog } from "@/components/upgrade/upgrade-plan-dialog";
import {
  activeBusiness,
  businessLines,
  lineKey,
  planHeadline,
  productRowAction,
} from "@/lib/plan-status";
import { useAuth } from "@/providers/auth-provider";
import { useRoleAbilities } from "@/hooks/use-role-abilities";
import { roleNote } from "@/lib/role-abilities";
import { PLAN_STATE_STYLES } from "@/components/dashboard/plan-badge";
import {
  intervalSuffix,
  knownRecurringTotal,
  lineCostText,
  periodTotals,
  recurringTotalText,
} from "@/lib/billing-terms";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAddedBusinessArrival } from "@/hooks/use-added-business-arrival";
import { isObjectIdHex } from "@/lib/add-business";
import {
  useBillingSummary,
  useBillingOrders,
  useCancelProduct,
  BILLING_SUMMARY_KEY,
  BILLING_ORDERS_KEY,
} from "@/hooks/use-billing-summary";

/** Money in the buyer's own currency. Falls back to "CUR 1499" when Intl can't
 *  resolve the code, so a price never renders as a bare number. */
function money(amount: number, currency: string | null): string {
  if (!currency) return String(amount);
  try {
    return fmtNum(amount, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    });
  } catch {
    return `${currency} ${amount}`;
  }
}

/** The saved method: the card where the rail gives it, and a button to replace it at the rail's own page. */
function PaymentMethodBody({ fallbackGateway, fallbackStatus }: { fallbackGateway: string | null; fallbackStatus: string | null }) {
  const q = usePaymentMethod();
  const replace = useReplacePaymentMethod();
  const v = q.data;
  const line = cardLine(v?.card ?? null);
  const gateway = v?.method?.gateway ?? fallbackGateway;
  const status = v?.method?.status ?? fallbackStatus;
  return (
    <div className="grid gap-3">
      {line ? (
        <p className="text-sm font-medium">{line}</p>
      ) : gateway ? (
        <p className="text-sm text-muted-foreground">Paid through {gateway}{status ? ` (${status})` : ""}.</p>
      ) : q.isError ? (
        <ErrorState what="your saved payment method" onRetry={() => void q.refetch()} />
      ) : (
        <p className="text-sm text-muted-foreground">No payment method is saved yet.</p>
      )}
      {v?.reason && !line ? <p className="text-micro text-muted-foreground">{v.reason}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        {v?.canReplace ? (
          <Button
            variant="outline"
            size="sm"
            disabled={replace.isPending}
            onClick={() =>
              replace.mutate(undefined, {
                onSuccess: (r) => { window.location.assign(r.url); },
                onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not open the payment method page."),
              })
            }
          >
            {replace.isPending ? "Opening…" : "Replace payment method"}
          </Button>
        ) : null}
        <Button variant="outline" size="sm" asChild>
          <a href="mailto:hello@peakhour.ai">Contact support</a>
        </Button>
      </div>
    </div>
  );
}

export default function BillingPage() {
  const queryClient = useQueryClient();
  const { formatDate } = useLocale();
  const { data: details, isLoading, isError: detailsError, refetch: refetchDetails } = useDashboardOrg();
  const { entitlements, business } = useAuth();
  const active = activeBusiness(entitlements, business);
  const { data: summary, isError: summaryError, refetch: refetchSummary } = useBillingSummary();
  const { data: orders, isError: ordersError, refetch: refetchOrders } = useBillingOrders();
  const cancelProduct = useCancelProduct();
  // FX-ROLES (S2-02): the api refuses a cancel from anyone below admin; say so on the button instead of after the press.
  const roleAbility = useRoleAbilities();
  const cancelRoleNote = roleNote(roleAbility, "manage", "cancel a subscription");
  const extend = useExtendTrial();
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  // The subscription line waiting on the cancel confirm (rule E4: it stops a paid line, so it asks first).
  const [cancelling, setCancelling] = useState<{ productKey: string; label: string } | null>(null);
  const arriveAtAddedBusiness = useAddedBusinessArrival();

  // Both billing reads must move together. The page states a combined total and a
  // next-charge date from /billing/summary alongside the product list from
  // /dashboard/org — refreshing one without the other shows a new product against
  // a stale total, which is worse than showing neither.
  const refreshBilling = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["/v1/dashboard/org"] });
    void queryClient.invalidateQueries({ queryKey: [BILLING_SUMMARY_KEY] });
    void queryClient.invalidateQueries({ queryKey: [BILLING_ORDERS_KEY] });
  }, [queryClient]);

  // Reconcile-on-return: Stripe embedded Checkout redirects back to
  // ?checkout=success&session_id=cs_… the instant the session completes — often
  // BEFORE the async webhook has activated the plan. Confirm the session
  // server-side so the plan is live on THIS load (idempotent against the
  // webhook), then strip the params so a refresh can't re-fire it.
  const confirmedRef = useRef(false);
  useEffect(() => {
    if (confirmedRef.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") !== "success") return;
    confirmedRef.current = true;
    const sessionId = params.get("session_id");

    const stripParams = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete("checkout");
      url.searchParams.delete("session_id");
      url.searchParams.delete("addedBusiness");
      window.history.replaceState({}, "", url.toString());
    };

    // ★A BUSINESS BOUGHT FOR ANOTHER WORKSPACE (P3.2, on P3.1b): the payment
    //  creates it. Wait until `/confirm` says activated (or the webhook has
    //  made it), then switch into it; never before, so the buyer is never
    //  moved into a business that is not there.
    const addedBusiness = params.get("addedBusiness");
    if (isObjectIdHex(addedBusiness)) {
      // The params go once the wait ends, so a reload during it waits again
      // (review R3); `/confirm` is idempotent.
      void arriveAtAddedBusiness({ businessId: addedBusiness, sessionId }).finally(() => {
        stripParams();
        refreshBilling();
      });
      return;
    }

    void (async () => {
      try {
        if (sessionId) {
          const res = await api.post<{ activated: boolean; tier?: string }>(
            "/v1/billing/confirm",
            { sessionId },
          );
          toast.success(
            res?.activated
              ? "Payment confirmed — your subscription is now active."
              : "Payment received — activating your subscription…",
            res?.activated
              ? undefined
              : { description: "This can take a few seconds to reflect." },
          );
        } else {
          toast.success("Payment received — activating your subscription…");
        }
      } catch {
        // Best-effort: the webhook remains the backstop. Never alarm the buyer.
      } finally {
        refreshBilling();
        stripParams();
      }
    })();
  }, [refreshBilling, arriveAtAddedBusiness]);

  if (isLoading) {
    return (
      <PageShell width="narrow">
        {/* The header renders in the loading branch too: the title is static,
            so withholding it left the page headingless (and shifting) until
            the query resolved. */}
        <PageHeader
          title="Billing"
          description="Your subscription, how you pay, and your invoices."
        />
        <div className="flex justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
        </div>
      </PageShell>
    );
  }

  // A failed read is an error, never "no subscription" (E1): the totals, the lines and the padlock text all read from these.
  if (detailsError && !details) {
    return (
      <PageShell width="narrow">
        <PageHeader title="Billing" description="Your subscription, how you pay, and your invoices." />
        <ErrorState what="your subscription" onRetry={() => void refetchDetails()} />
      </PageShell>
    );
  }

  // One catalog, three states (D19, P4.7): the Suite trial, a paid plan, or no
  // plan. Read from `lib/plan-status`, shared with the top-bar badge, so the two
  // name and style one plan one way.
  // ★The ACTIVE business's state (its /me coverage) and its own lines
  //  (api#1510), and a summary that did not load is its own neutral state,
  //  never "No plan" (`planHeadline`, independent review on b2c#591).
  const headline = planHeadline(details, active);
  const state = headline.state;
  const trialActive = state === "trial";
  const trialDays = details?.subscription?.trialDaysRemaining ?? 0;
  const trialEndsAt = details?.subscription?.trialEndsAt
    ? new Date(details.subscription.trialEndsAt)
    : null;
  const selfServeExtensionUsed =
    details?.subscription?.selfServeExtensionUsed === true;
  const features = details?.entitlements?.features ?? [];
  // The business's own bought lines (active/trial portfolio subs, api#1510),
  // the ones its plan is named by (`businessLines`).
  const products = businessLines(details?.products, active.businessId);
  // WHICH product is cancelling. One mutation instance is shared by every row, so
  // keying the pending state off isPending alone put "Cancelling…" on all of them
  // and disabled the lot while one was in flight.
  const cancellingKey = cancelProduct.isPending ? cancelProduct.variables : null;
  const formatTotal = (amount: number) => money(amount, summary?.currency ?? null);
  // ★An unknown amount is never a 0 (api#1510): the stat reads the known
  //  totals, a "+" when a line's amount is unknown, or "Price unavailable"
  //  (`recurringTotalText`). `knownTotal` is null when no figure is known,
  //  so the billed-together sentence never quotes a charge it cannot state.
  const recurringTotal = recurringTotalText(summary, formatTotal);
  const knownTotal = summary ? knownRecurringTotal(summary, formatTotal) : null;
  // The lines the billed-together sentence counts: the ones still charging,
  // the api's own rule for `billedTogether` (an ending line is not billed).
  const chargingLines = (summary?.products ?? []).filter((p) => !p.endsAt).length;
  // Per LINE, not per tier: a plan change on one plan holds two (`lineKey`).
  const priceByLine = new Map(
    (summary?.products ?? []).map((p) => [lineKey(p), p]),
  );

  const handleExtend = () => {
    extend.mutate(undefined, {
      onSuccess: (res) => {
        toast.success(`Trial extended by ${res.addedDays} days`, {
          description: `New end date: ${new Date(res.trialEndsAt).toLocaleDateString()}`,
        });
      },
      onError: (err: ApiError) => {
        const code = err.code;
        if (code === "EXTENSION_ALREADY_USED") {
          toast.error("Extension already used", {
            description: "Reach out to hello@peakhour.ai for further help.",
          });
        } else if (code === "NOT_TRIALING") {
          toast.error("Trial ended", {
            description: "Contact hello@peakhour.ai to discuss next steps.",
          });
        } else if (code === "EXTENSION_RACE") {
          toast.info("State changed", {
            description: "Refreshing the latest trial state…",
          });
        } else {
          toast.error("Could not extend trial", {
            description: err.message ?? "Try again or contact support.",
          });
        }
      },
    });
  };

  return (
    <PageShell width="narrow">
      <PageHeader
        title="Billing"
        description="Your subscription, how you pay, and your invoices."
      />

      {/* The measure now comes from PageShell (narrow, CENTRED). This block
          used to carry its own `max-w-3xl` with no `mx-auto`, so on a 1920px
          monitor the whole billing page hugged the left edge and left ~830px
          of empty gutter to its right. What survives is purely a rhythm
          group, so it tracks PageShell's responsive pair rather than the flat
          `space-y-6` it used to hold — otherwise a phone showed 16px above
          this block and 24px inside it. */}
      <div className="space-y-4 sm:space-y-6">
        {/* Your subscription — ONE subscription, N products, one charge.
            This card used to read "Current Plan: {tier key}", which showed
            customers "Commerce_assistant.Free" and said nothing about the paid
            products they actually hold. The headline is now what they are
            charged; the base plan is a footnote. */}
        <div className="rounded-2xl border bg-muted/30 px-5 pt-4 pb-5">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center mb-4">
            <div className="flex items-center gap-2">
              {/* h2, not h3: PageHeader now emits the page's <h1>, so a
                  section heading at h3 would skip a level (axe
                  `heading-order`). Visual weight is unchanged. */}
              <h2 className="font-semibold">Subscription</h2>
              {/* The badge describes what the BUSINESS owns: its own state,
                  named by its own lines (`planHeadline`, api#1510). */}
              <Badge
                variant="secondary"
                className={cn(
                  "font-medium",
                  headline.state ? PLAN_STATE_STYLES[headline.state] : "bg-muted text-muted-foreground",
                )}
              >
                {headline.label}
              </Badge>
              {trialActive && trialDays > 0 ? (
                <Badge variant="outline" className="font-medium">
                  Trial · {trialDays}d left
                </Badge>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* Self-serve trial extension — visible only while the
                  trial is active AND the customer hasn't burned their
                  one-shot. After use, the button disappears; the dashboard
                  banner shows a contact link in that window. */}
              {trialActive && !selfServeExtensionUsed ? (
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleExtend}
                  disabled={extend.isPending}
                >
                  {extend.isPending ? "Extending…" : "Extend trial 7 days"}
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setUpgradeOpen(true)}
              >
                {headline.button}
              </Button>
            </div>
          </div>
          {/* Padlocked (D19): this business has no plan (its trial ended, or a
              plan never covered it). Say what the page is for, rather than a
              bare "No plan" chip. */}
          {headline.padlocked ? (
            <p className="mb-4 text-sm text-warning-on-tint">
              Your business has no subscription. Choose a subscription to keep
              using Peakhour.
            </p>
          ) : null}
          {/* Fixed labels. An earlier draft flipped the first column between
              "Monthly total" and "Organization" depending on whether a total had
              resolved — a label that changes meaning is worse than an em dash. */}
          {summaryError && !summary ? (
            <ErrorState what="your billing totals" onRetry={() => void refetchSummary()} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                {/* One fixed label for every period (P3.1a): "₹4,999/mo", or
                    "₹74,997/quarter" for a quarterly Agency business, which a
                    "Monthly total" of ₹0 would have misstated. */}
                <p className="text-xs text-muted-foreground">Recurring total</p>
                <p className="text-sm font-medium">{recurringTotal}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Next charge</p>
                <p className="text-sm font-medium">
                  {summary?.nextChargeAt
                    ? formatDate(summary.nextChargeAt)
                    : trialActive && trialEndsAt
                      ? formatDate(trialEndsAt.toISOString())
                      : "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Organization</p>
                <p className="text-sm font-medium">{details?.name || "—"}</p>
              </div>
            </div>
          )}

          {/* The combined-charge promise, stated only when it is actually true —
              i.e. the server confirmed every product rides one subscription. */}
          {summary?.billedTogether && knownTotal ? (
            <p className="mt-3 text-xs text-muted-foreground">
              All {chargingLines} products are billed together as one
              charge of {knownTotal}
              {summary.monthlyTotalComplete ? "" : " or more"}
              {summary.nextChargeAt ? ` on ${formatDate(summary.nextChargeAt)}` : ""}.
            </p>
          ) : null}

          {/* ★No "Included plan: … (trial)" footnote (official review R3 on
              b2c#591). It footnoted the base trial under bought lines, and no
              state has both: a purchase ends the trial business's trial (P4.3,
              `endTrialOnPurchase`), a live trial beside listed lines means the
              lines are a sibling's, and without coverage a bought line beats
              the trial (`planState`), so its condition could never hold. */}

          {/* India (RBI): a bigger COMBINED debit changes what the buyer has to do
              each cycle. Say so before the charge, not after it fails. */}
          {summary?.collectionTier === "afa" ? (
            <p className="mt-2 text-xs text-warning-on-tint">
              Your bank will ask you to approve each renewal, because the combined
              amount is above the limit for automatic payments in India.
            </p>
          ) : summary?.collectionTier === "invoice" ? (
            <p className="mt-2 text-xs text-warning-on-tint">
              This total is above the limit for automatic payments in India, so
              we&rsquo;ll email you an invoice to pay each cycle.
            </p>
          ) : null}
        </div>

        {/* Your plans — the lines bought. Shown only when the business holds at
            least one. */}
        {products.length > 0 && (
          <div className="rounded-2xl border bg-muted/30 px-5 pt-4 pb-5">
            <h2 className="mb-3 font-semibold">Your subscriptions</h2>
            <ul className="space-y-2">
              {products.map((p) => (
                <li
                  key={lineKey(p)}
                  className="flex items-center justify-between rounded-lg border bg-background px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {(() => {
                        const priced = priceByLine.get(lineKey(p));
                        // ★An unpriced line reads "Price unavailable", never
                        //  a 0 and never nothing (api#1510, `lineCostText`).
                        const cost = lineCostText(priced, (amount) =>
                          money(amount, priced?.currency ?? null),
                        );
                        // A row-level trialEndsAt means the product is granted now
                        // and starts billing on that date — say when, so a "free"
                        // product doesn't look permanently free.
                        // An ENDING line (a cancel or plan change, D21) says
                        // when it ends: it renews never.
                        const when = p.endsAt
                          ? `Ends ${formatDate(p.endsAt)}`
                          : p.trialEndsAt
                          ? `Free until ${formatDate(p.trialEndsAt)}`
                          : p.renewsAt
                            ? `Renews ${formatDate(p.renewsAt)}`
                            : p.since
                              ? `Since ${formatDate(p.since)}`
                              : null;
                        return [cost, when].filter(Boolean).join(" · ") || "—";
                      })()}
                    </p>
                  </div>
                  {/* State stays a chip, but it is no longer the ONLY thing here:
                      the team reported the badges as "not editable" — there was
                      nothing to act on. Actions sit beside it. */}
                  <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={cn(
                      "font-medium capitalize",
                      p.state === "active"
                        ? "border-success/40 text-success-on-tint"
                        : p.state === "trial"
                          ? "border-warning/40 text-warning-on-tint"
                          : "text-muted-foreground",
                    )}
                  >
                    {p.state === "trial" ? "Trial" : p.state}
                  </Badge>
                    {/* An ENDING line offers nothing (`productRowAction`). */}
                    {productRowAction(p) === null ? null : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-destructive"
                        disabled={cancellingKey === p.productKey || cancelRoleNote !== null}
                        title={cancelRoleNote ?? undefined}
                        onClick={() => {
                          if (!p.productKey || cancelRoleNote) return;
                          // Removing a paid product stops access and changes what they pay: confirm before, not a toast after.
                          setCancelling({ productKey: p.productKey, label: p.name || p.tier || "this subscription" });
                        }}
                      >
                        {cancellingKey === p.productKey ? "Cancelling…" : "Cancel"}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Features unlocked on this subscription — sourced from the entitlements
            snapshot so it reflects whatever cfg_plans currently grants,
            not a hardcoded enumeration that would drift from the seed. */}
        {features.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Features included</CardTitle>
              <CardDescription>
                Resolved from your subscription + any add-ons or platform grants.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-wrap gap-1.5">
                {features.map((f) => (
                  <li key={f}>
                    {/* Resolve the raw cfg_feature key (e.g. "content.brand_voice")
                        to its customer-facing label via the shared featureLabel()
                        helper — the same resolver the upgrade drawer and plan cards
                        use — so Billing never shows internal developer keys. */}
                    <Badge variant="outline" className="text-micro">
                      {featureLabel(f)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        {/* Payment method */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payment method</CardTitle>
            <CardDescription>
              Manage your payment details and billing address
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PaymentMethodBody fallbackGateway={summary?.paymentMethod?.gateway ?? null} fallbackStatus={summary?.paymentMethod?.status ?? null} />
          </CardContent>
        </Card>

        {/* Orders — the confirmations a purchase produces IMMEDIATELY.
            These exist because a tax invoice legally cannot: with a 14-day trial
            on every plan, the first charge (and so the first invoice) is two
            weeks out, and until now the customer saw only an empty Invoices
            table and concluded nothing had happened. */}
        {ordersError && !orders ? (
          <ErrorState what="your order confirmations" onRetry={() => void refetchOrders()} />
        ) : orders && orders.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Orders</CardTitle>
              <CardDescription>
                Confirmations of changes to your subscription. Your tax invoice is
                issued separately, when a payment is actually taken.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {orders.map((o) => (
                  <li
                    key={o._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {o.lines.map((l) => l.name).join(" + ") || o.tier}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(o.issuedAt)} · {o.orderNumber}
                        {o.firstChargeAt
                          ? ` · first charge ${formatDate(o.firstChargeAt)}`
                          : ""}
                      </p>
                    </div>
                    <span className="text-sm font-medium tabular-nums">
                      {periodTotals(o)
                        .map((t) => `${money(t.amount, o.currency)}${intervalSuffix(t.interval)}`)
                        .join(" + ")}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        {/* Tax details + self-issued invoices */}
        <TaxAndInvoices />
      </div>

      <ConfirmAction
        open={cancelling !== null}
        onOpenChange={(o) => { if (!o) setCancelling(null); }}
        title={cancelling ? `Cancel ${cancelling.label}?` : "Cancel subscription?"}
        what="You keep access until the end of the current period, and your monthly total drops."
        stops="At the end of the current period"
        cost="free"
        destructive
        confirmLabel="Yes, cancel it"
        cancelLabel="Not now"
        onConfirm={() => {
          if (!cancelling) return;
          const { productKey, label } = cancelling;
          cancelProduct.mutate(productKey, {
            onSuccess: () => {
              toast.success(`${label} cancelled`, { description: "Your subscription and monthly total have been updated." });
              refreshBilling();
            },
            onError: (err: Error) => {
              // The server refuses a Shopify-billed product on purpose: surfacing its message tells the merchant WHERE to cancel.
              toast.error("Couldn't cancel", { description: err.message ?? "Please try again or contact support." });
            },
          });
        }}
      />

      <UpgradePlanDialog
        open={upgradeOpen}
        onOpenChange={setUpgradeOpen}
        onPurchased={refreshBilling}
      />
    </PageShell>
  );
}
