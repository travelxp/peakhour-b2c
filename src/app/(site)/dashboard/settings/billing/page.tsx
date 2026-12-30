"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useLocale } from "@/hooks/use-locale";
import { Button } from "@/components/ui/button";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { ConfirmAction } from "@/components/console/confirm-action";
import { safeMoney } from "@/lib/subscription-copy";
import { claimArrival, finishArrival } from "@/lib/checkout-arrival";
import { EmptyState, ErrorState } from "@/components/console/page-states";
import { useAuth } from "@/providers/auth-provider";
import { UpgradePlanDialog } from "@/components/upgrade/upgrade-plan-dialog";
import { useDashboardOrg } from "@/hooks/use-dashboard-org";
import { useRoleAbilities } from "@/hooks/use-role-abilities";
import { roleNote } from "@/lib/role-abilities";
import { useAddedBusinessArrival } from "@/hooks/use-added-business-arrival";
import { isObjectIdHex, sessionStore } from "@/lib/add-business";
import { useBillingSummary, BILLING_SUMMARY_KEY, BILLING_ORDERS_KEY, useBillingOrders } from "@/hooks/use-billing-summary";
import { useCancelSubscription, useBillingProfile, useInvoices, useSaveBillingProfile, useSubscriptionCard, SUBSCRIPTION_CARD_KEY, INVOICES_KEY, BILLING_PROFILE_KEY } from "@/lib/api/billing-settings";
import { PAYMENT_METHOD_KEY } from "@/lib/api/payment-method";
import { FALLBACK_COUNTRY_RULES, normalizeTaxNumber, ruleFor, useGeneralRules } from "@/lib/general-rules";
import { intervalSuffix, periodTotals } from "@/lib/billing-terms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SubscriptionCard } from "./_components/subscription-card";
import { DiscountEndingCards } from "./_components/discount-ending-card";
import { PaymentMethodCard } from "./_components/payment-method-card";
import { InvoiceDetailsCard, checkInvoiceDetails, detailsOf, type InvoiceDetailsValues } from "./_components/invoice-details-card";
import { InvoicesCard } from "./_components/invoices-card";
import { KeyedByBusiness } from "@/components/dashboard/keyed-by-business";
import { PRICE_CHANGE_KEY, usePriceChange } from "@/hooks/use-price-change";
import { chunkOrNothing } from "@/lib/lazy-chunk";
import { approvalReturnedByRedirect } from "@/lib/price-approval-return";

const DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const TITLE = "Billing";
const DESCRIPTION = "Your subscription, how you pay, and your invoices.";

const PriceChangeNotice = dynamic(chunkOrNothing(() => import("@/components/billing/price-change-notice").then((m) => m.PriceChangeNotice)), { ssr: false });

/**
 * Settings > Billing (template T5, as drawn in the Console prototype): Subscription, Payment method, Invoice details and Invoices, then Save and Cancel subscription.
 *
 * "Subscription", never "plan". The trial note lives here and in the account menu, not in a header badge. Buy Peaks opens the existing Peaks page. Cancel subscription
 * is the owner's, with one confirm that says what stops and when, and runs through the existing billing engine. A Shopify-billed subscription is shown as Shopify's.
 */
/** The page is keyed by the business, so a switch gives the invoice-details form a fresh start: nothing typed for one business is saved to another. */
export default function BillingPage() {
  return (
    <KeyedByBusiness>
      <BillingPageBody />
    </KeyedByBusiness>
  );
}

function BillingPageBody() {
  const queryClient = useQueryClient();
  const { formatDate, formatDateOrNull, formatNumber } = useLocale();
  const date = (iso: string | null | undefined) => (iso ? formatDate(iso, DATE) : "");
  // for a SENTENCE: null when the date cannot be shown, so the clause is dropped (never "until Zone not set")
  const dateIn = (iso: string | null | undefined) => formatDateOrNull(iso, DATE);
  const { org: authOrg, business: authBusiness, isLoading: authLoading } = useAuth();
  const cardQ = useSubscriptionCard();
  const summaryQ = useBillingSummary();
  const ordersQ = useBillingOrders();
  const orgQ = useDashboardOrg();
  const profileQ = useBillingProfile();
  const invoicesQ = useInvoices();
  const priceQ = usePriceChange();
  const rulesQ = useGeneralRules();
  const saveProfile = useSaveBillingProfile();
  const cancel = useCancelSubscription();
  const abilities = useRoleAbilities();
  const manageNote = roleNote(abilities, "manage", "change invoice details");
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const arriveAtAddedBusiness = useAddedBusinessArrival();

  // Every billing read moves together: a new purchase against a stale total is worse than showing neither.
  const refreshBilling = useCallback(() => {
    for (const key of ["/v1/dashboard/org", SUBSCRIPTION_CARD_KEY, BILLING_SUMMARY_KEY, BILLING_ORDERS_KEY, INVOICES_KEY, BILLING_PROFILE_KEY, PAYMENT_METHOD_KEY, PRICE_CHANGE_KEY]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [queryClient]);

  // Reconcile-on-return: Stripe embedded Checkout redirects back to ?checkout=success&session_id=cs_… the instant the session completes, often BEFORE the async webhook has
  // activated the subscription. Confirm the session server-side so it is live on THIS load (idempotent against the webhook), then strip the params so a refresh can't re-fire it.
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
    // A business bought for another workspace: the payment creates it. Wait until `/confirm` says activated (or the webhook has made it), then switch into it; never before.
    const addedBusiness = params.get("addedBusiness");
    if (isObjectIdHex(addedBusiness)) {
      // ★THE PARAMS STAY UNTIL THE ARRIVAL HAS FINISHED (a reload during the wait still arrives). Switching business remounts this page (KeyedByBusiness) and the new page reads the same params,
      //  so a marker per session id (sessionStorage) says it is already running or done: it never confirms the payment a second time.
      const key = sessionId ?? addedBusiness;
      const store = sessionStore();
      const claim = claimArrival(store, key);
      if (claim === "skip") return;
      if (claim === "clean") {
        stripParams();
        return;
      }
      void arriveAtAddedBusiness({ businessId: addedBusiness, sessionId }).finally(() => {
        finishArrival(store, key);
        stripParams();
        refreshBilling();
      });
      return;
    }
    // ★A PRICE APPROVAL IS NOT "your subscription is now active": the notice says it is waiting until the api says approved
    const approval = approvalReturnedByRedirect();
    void (async () => {
      try {
        if (sessionId) {
          const res = await api.post<{ activated: boolean; tier?: string }>("/v1/billing/confirm", { sessionId });
          if (!approval) toast.success(res?.activated ? "Payment confirmed. Your subscription is now active." : "Payment received. Activating your subscription…", res?.activated ? undefined : { description: "This can take a few seconds to reflect." });
        } else if (!approval) {
          toast.success("Payment received. Activating your subscription…");
        }
      } catch {
        // Best-effort: the webhook remains the backstop. Never alarm the buyer.
      } finally {
        refreshBilling();
        stripParams();
      }
    })();
  }, [refreshBilling, arriveAtAddedBusiness]);

  // The invoice details form: opened on what is saved, and never overwritten by a refetch while the person is typing.
  const [details, setDetails] = useState<InvoiceDetailsValues>({ legalName: "", taxNumber: "", billingEmail: "" });
  const [detailsErrors, setDetailsErrors] = useState<Partial<Record<keyof InvoiceDetailsValues, string>>>({});
  const detailsDirty = useRef(false);
  const detailsRef = useRef(details);
  detailsRef.current = details;
  // ★THE SAVED BASELINE IS THE PUT'S OWN ANSWER until the refetch lands: Save is not offered again for what was just saved, and a refetch that arrives while the person types never overwrites it.
  const [baseline, setBaseline] = useState<InvoiceDetailsValues | null>(null);
  useEffect(() => {
    if (!profileQ.data) return;
    setBaseline(null);
    if (!detailsDirty.current) setDetails(detailsOf(profileQ.data));
  }, [profileQ.data]);
  const saved = baseline ?? detailsOf(profileQ.data);
  const country = profileQ.data?.tax.country ?? null;
  // ★THE RULES FAILED: the four countries are still known (a static list), so the number can still be entered; the api checks the save
  const rules = rulesQ.data ?? (rulesQ.isError ? FALLBACK_COUNTRY_RULES : undefined);
  const rule = ruleFor(rules, country);
  // a country with no rule here (Germany, France, ...): a free VAT number field, saved as `vatId`
  const freeVat = !!country && !!rules && !rule;
  const changed =
    details.legalName.trim() !== saved.legalName.trim() ||
    details.billingEmail.trim() !== saved.billingEmail.trim() ||
    normalizeTaxNumber(country ?? "", details.taxNumber) !== normalizeTaxNumber(country ?? "", saved.taxNumber);

  const save = () => {
    const found = checkInvoiceDetails(details, country, rules, saved);
    setDetailsErrors(found);
    if (Object.keys(found).length > 0) return;
    const body: { legalName?: string; taxNumber?: string; vatId?: string; billingEmail?: string } = {};
    if (details.legalName.trim() !== saved.legalName.trim()) body.legalName = details.legalName.trim();
    if (details.billingEmail.trim() !== saved.billingEmail.trim()) body.billingEmail = details.billingEmail.trim();
    if (normalizeTaxNumber(country ?? "", details.taxNumber) !== normalizeTaxNumber(country ?? "", saved.taxNumber)) body[freeVat ? "vatId" : "taxNumber"] = normalizeTaxNumber(country ?? "", details.taxNumber);
    const sent = details;
    saveProfile.mutate(body, {
      onSuccess: (response) => {
        // the baseline is what the api saved; the form follows it only when nothing was typed since Save, and "dirty" clears only now that the baseline is applied
        const applied = detailsOf(response);
        setBaseline(applied);
        const untouched = detailsRef.current.legalName === sent.legalName && detailsRef.current.taxNumber === sent.taxNumber && detailsRef.current.billingEmail === sent.billingEmail;
        if (untouched) {
          setDetails(applied);
          detailsDirty.current = false;
        }
        toast.success("Invoice details saved");
      },
      onError: (e) => {
        const message = e instanceof ApiError ? e.message : "Could not save. Try again in a moment.";
        // the api's own words about the number (the state it must match) belong beside it
        if (/GSTIN|VAT|GST\/HST|tax number/i.test(message)) setDetailsErrors({ taxNumber: message });
        else toast.error(message);
      },
    });
  };

  const header = <PageHeader title={TITLE} description={DESCRIPTION} />;
  // ★NO BUSINESS OR ORG OPEN (once sign-in has settled): the card read is disabled, so it would stay "pending" for ever. Say so, in the page's own words, instead of a spinner.
  if (!authLoading && (!authOrg?._id || !authBusiness?._id)) {
    return (
      <PageShell width="narrow">
        {header}
        <EmptyState title="Pick a business" text="Billing belongs to a business. Open one to see its subscription and invoices." />
      </PageShell>
    );
  }
  // ★LOADING IS A READ IN FLIGHT (`isLoading`), not "pending": a disabled query is pending for ever and would spin for ever
  if (cardQ.isLoading || authLoading) {
    return (
      <PageShell width="narrow">
        {header}
        <div className="flex justify-center py-12" role="status" aria-label="Loading billing">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
        </div>
      </PageShell>
    );
  }
  // A failed read is an error, never "no subscription": shown IN the subscription's own place. The rest of the page (invoice details, invoices) has its own reads and still draws.
  const card = cardQ.data ?? null;
  const orders = ordersQ.data ?? [];
  // A failed read is an error with a way to retry, never an empty list or a card that reads as "no add-ons" / "no payment method"
  const readFailed = (summaryQ.isError && !summaryQ.data) || (ordersQ.isError && !ordersQ.data);
  const noTaxNumber = !!rule && !rule.taxId;
  // ★A SHOPIFY-BILLED SUBSCRIPTION IS CANCELLED IN SHOPIFY: this page offers no "Cancel subscription" for it (the card says where). A web-billed add-on beside it cancels from its OWN row on the card.
  //  The confirm names the exact line being cancelled: the add-on the api targets, else the subscription itself.
  const canCancelHere = !!card?.cancelProductKey && card.billedBy !== "shopify";
  // ★THE CONFIRM FOLLOWS THE TARGET: an add-on's own words and its own end date, or the base subscription's (what it covers, its renewal date). One line's date is never read from the other.
  const cancelAddOn = card?.cancelProductKey ? card.addOns.find((x) => x.productKey === card.cancelProductKey) ?? null : null;
  const cancelTargetName = card ? cancelAddOn?.name ?? card.plan.name : "";
  const cancelEnd = cancelAddOn ? cancelAddOn.endsAt : card?.plan.renewsAt ?? null;
  const cancelNote = canCancelHere && !card!.canCancel ? "Only the owner can cancel the subscription." : null;

  const change = priceQ.data ?? null;
  // the page's own cancel, offered beside a change that cancelling avoids: only for the line it cancels, and only to who may
  const cancelOffer = change && canCancelHere && card.canCancel && card.cancelProductKey
    ? { productKey: card.cancelProductKey, label: cancelAddOn ? `Cancel ${cancelAddOn.name}` : "Cancel subscription", open: () => setConfirming(true) }
    : undefined;

  return (
    <PageShell width="narrow">
      {header}
      <div className="grid gap-4 sm:gap-6">
        {/* ★A FAILED READ IS SAID, never "nothing is changing" */}
        {change ? (
          <PriceChangeNotice key={change.id} change={change} cancel={cancelOffer} onChanged={() => void priceQ.refetch()} />
        ) : priceQ.isError ? (
          <ErrorState what="changes to your price" onRetry={() => void priceQ.refetch()} />
        ) : null}
        {readFailed ? (
          <ErrorState
            what={summaryQ.isError && !summaryQ.data ? "your billing summary" : "your orders"}
            onRetry={() => {
              if (summaryQ.isError) void summaryQ.refetch();
              if (ordersQ.isError) void ordersQ.refetch();
            }}
          />
        ) : null}
        {card ? (
          <>
            <DiscountEndingCards summary={summaryQ.data} />
            <SubscriptionCard approved={change?.state === "approved" ? change : undefined} card={card} summary={summaryQ.data} selfServeExtensionUsed={!orgQ.data || orgQ.data.subscription?.selfServeExtensionUsed === true /* ★UNKNOWN UNTIL THE ORG READ LOADS: the button stays hidden rather than offering an extension that may already be used */} onChange={() => setUpgradeOpen(true)} onChanged={refreshBilling} />
            <PaymentMethodCard fallbackGateway={summaryQ.data?.paymentMethod?.gateway ?? null} fallbackStatus={summaryQ.data?.paymentMethod?.status ?? null} shopify={card.billedBy === "shopify"} />
          </>
        ) : cardQ.isError ? (
          <ErrorState what="your subscription" onRetry={() => void cardQ.refetch()} />
        ) : null}
        <InvoiceDetailsCard
          query={profileQ}
          value={details}
          errors={detailsErrors}
          taxLabel={profileQ.data?.tax.label ?? null}
          noTaxNumber={noTaxNumber}
          freeVat={freeVat}
          notice={profileQ.data?.tax.notice ?? null}
          readOnly={manageNote !== null}
          onChange={(next) => {
            detailsDirty.current = true;
            setDetails(next);
            setDetailsErrors({});
          }}
        />
        <InvoicesCard query={invoicesQ} />

        {/* The confirmations a purchase produces IMMEDIATELY: a tax invoice legally cannot exist until the first charge (a trial's first charge is weeks out), and without
            these the table above is empty after a purchase that definitely happened. Drawn only when there are some. */}
        {ordersQ.isError && !ordersQ.data ? null : orders.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Orders</CardTitle>
              <CardDescription>Confirmations of changes to your subscription. Your tax invoice is issued separately, when a payment is actually taken.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-2">
                {orders.map((o) => (
                  <li key={o._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{o.lines.map((l) => l.name).join(" + ") || o.tier}</p>
                      <p className="text-xs text-muted-foreground">
                        {date(o.issuedAt)} · {o.orderNumber}
                        {o.firstChargeAt && dateIn(o.firstChargeAt) ? ` · first charge ${dateIn(o.firstChargeAt)}` : ""}
                      </p>
                    </div>
                    <span className="text-sm font-medium tabular-nums">
                      {periodTotals(o)
                        .map((t) => `${safeMoney(t.amount, o.currency, formatNumber)}${intervalSuffix(t.interval)}`)
                        .join(" + ")}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={saveProfile.isPending || !changed || manageNote !== null} onClick={save}>
            {saveProfile.isPending ? "Saving" : "Save"}
          </Button>
          {canCancelHere ? (
            <Button variant="ghost" disabled={!card.canCancel || cancel.isPending} title={cancelNote ?? undefined} onClick={() => setConfirming(true)}>
              {cancelAddOn ? `Cancel ${cancelAddOn.name}` : "Cancel subscription"}
            </Button>
          ) : null}
          {cancelNote ? <span className="text-xs text-muted-foreground">{cancelNote}</span> : null}
        </div>
      </div>

      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title={`Cancel ${cancelTargetName || "your subscription"}?`}
        what={
          cancelAddOn
            ? `This add-on ends: nothing more is charged for it, and what it adds stops. Your subscription and your data stay as they are.`
            : "This line ends and Peakhour pauses what it covers: nothing more is charged, the shopper assistant stops answering and nothing new is published. Your data and settings are kept."
        }
        stops={
          cancelEnd && dateIn(cancelEnd)
            ? cancelAddOn
              ? `You keep the add-on until ${dateIn(cancelEnd)}, the end of what you have paid for. Then it stops.`
              : `You keep everything until ${dateIn(cancelEnd)}, the end of what you have paid for. Then it stops.`
            : "At the end of the period you have paid for."
        }
        cost="Nothing more is charged after that date."
        destructive
        confirmLabel="Yes, cancel it"
        cancelLabel={cancelAddOn ? "Keep the add-on" : "Keep my subscription"}
        pending={cancel.isPending}
        onConfirm={() =>
          cancel.mutate(undefined, {
            onSuccess: (r) => {
              toast.success(cancelAddOn ? "Your add-on is cancelled" : "Your subscription is cancelled", { description: r.endsAt && dateIn(r.endsAt) ? `You keep it until ${dateIn(r.endsAt)}.` : "It ends at the end of the period you have paid for." });
              refreshBilling();
            },
            // The api's sentence says why (billed by Shopify, a payment still settling) and where to go.
            onError: (err: Error) => toast.error("Could not cancel", { description: err.message || "Try again or contact support." }),
          })
        }
      />

      <UpgradePlanDialog open={upgradeOpen} onOpenChange={setUpgradeOpen} onPurchased={refreshBilling} />
    </PageShell>
  );
}
