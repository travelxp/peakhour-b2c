"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { ItemGone } from "@/components/console/item-gone";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { Toolbar } from "@/components/console/toolbar";
import { ApproveRecButton, RejectRecButton, RoleNotice } from "@/components/commerce/approve-rec-button";
import { CommerceGate, ConnectStore, isNoStore } from "@/components/commerce/commerce-states";
import { useCommercePrice } from "@/hooks/use-commerce-price";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useLocale } from "@/hooks/use-locale";
import { useOffersEngine } from "@/hooks/use-offers-engine";
import { usePricer, usePricerBrief, useMarkdownTests, useStartMarkdownTest, type PricingPlan, type PricingProposal } from "@/hooks/use-commerce-pricer";
import { useCommerceRecommendations, useDecideRecommendation } from "@/hooks/use-commerce-recommendations";
import { useSkipSuggestion, useStopTest } from "@/hooks/use-commerce-console";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { DECIDER_REASON, ROLE_NOTICE, SAFETY_REASON } from "@/lib/commerce-decide";
import { agentBudgetSentence, refusalSentence } from "@/lib/api/commerce-console";
import { useActiveStore } from "@/providers/active-store-provider";
import { emptyPlanCopy, partialPlanCopy } from "@/lib/pricing-empty-copy";
import { acceptTests, chainsOf, COST_NOTE, leftOutLines, decisionLine, decisionWords, outcomeHeading, planFacts, proposalNotes, showWaiting, startOutcome, testLine, unitsLine, ungroupedWaiting, waitingRows, headlineNote, headlineOf, type StartOutcome, type TestRow } from "@/lib/markdown-test";

// ★BELOW THE FOLD AND SELDOM OPENED: loaded after the page, so the route's first load stays under its budget
const TaxCard = dynamic(() => import("@/components/commerce/tax-card").then((m) => m.TaxCard), { loading: () => <LoadingState shape="table" label="Loading" /> });
const PaymentFeeCard = dynamic(() => import("@/components/commerce/payment-fee-card").then((m) => m.PaymentFeeCard), { loading: () => <LoadingState shape="table" label="Loading" /> });

type Brief = ReturnType<typeof usePricerBrief>;
const BriefContext = createContext<Brief | null>(null);

/** Holds the paid pricing brief so the button in the page header and its answer in the body share one state. */
export function PricingProvider({ children }: { children: ReactNode }) {
  const brief = usePricerBrief();
  return <BriefContext.Provider value={brief}>{children}</BriefContext.Provider>;
}

/** The owner's monthly Peaks budget for the pricing agent is used up (api 402 AGENT_BUDGET_REACHED): the api's sentence and the way to raise it. No Retry: asking again cannot help. */
export function BudgetReached({ sentence }: { sentence: string }) {
  return (
    <div role="status" data-slot="budget-reached" className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3.5 text-sm">
      <span className="min-w-0 flex-1">{sentence}</span>
      <Link href="/dashboard/settings/autonomy" className="text-sm underline-offset-2 hover:underline">Change in Settings › Autonomy</Link>
    </div>
  );
}

function useBrief() {
  const ctx = useContext(BriefContext);
  if (!ctx) throw new Error("PricingProvider is missing");
  return ctx;
}

export function PricingHeaderActions() {
  const brief = useBrief();
  const plan = usePricer();
  const price = useCommercePrice("pricerBrief");
  return (
    <PriceButton price={price} disabled={brief.isPending || !plan.data || plan.data.proposals.length === 0} onClick={() => brief.mutate()}>
      {brief.isPending ? "Writing…" : "Get pricing brief"}
    </PriceButton>
  );
}

/** The Offers Engine switch moved to Offers (CM-OFFERS): one line here, so nobody hunts for it. */
export const OFFERS_MOVED_LINE = "The Offers Engine switch is now on the Offers page.";
function OffersMovedBanner() {
  // only when the Offers page has the switch to show: the old card's own condition (the read answered)
  if (useOffersEngine().data === undefined) return null;
  return (
    <p data-slot="offers-moved" className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
      {OFFERS_MOVED_LINE}{" "}
      <Link href="/dashboard/commerce/offers#offers-engine" className="underline underline-offset-2">Go to Offers</Link>
    </p>
  );
}

export function PricingPage() {
  return (
    <CommerceGate name="Pricing">
      <OffersMovedBanner />
      <TaxCard />
      <PaymentFeeCard />
      <PricingBody />
    </CommerceGate>
  );
}

/** Recommendation types the Pricer owns (mirrors the api's RECOMMENDATION_AGENT). */
const PRICER_REC_TYPES = new Set(["dead_stock_recovery", "aov_increase", "margin_protect"]);

const TONE: Record<string, StatusTone> = { success: "ok", info: "info", caution: "high", neutral: "med" };

type PricingTab = "suggested" | "running" | "finished";

function PricingBody() {
  const plan = usePricer();
  const tests = useMarkdownTests();
  const brief = useBrief();
  const [tab, setTab] = useState<PricingTab>("suggested");
  const [q, setQ] = useState("");

  const testRows = acceptTests(tests.data);
  const chains = useMemo(() => (testRows ? chainsOf(testRows) : []), [testRows]);
  const running = chains.filter((c) => c.running);
  const finished = chains.filter((c) => !c.running);
  const unread = tests.isPending || tests.isError || !testRows;

  if (plan.isPending) return <LoadingState shape="split" label="Loading your pricing" />;
  if (!plan.data) {
    if (isNoStore(plan.error)) return <ConnectStore what="Pricing" />;
    const budget = agentBudgetSentence(plan.error);
    if (budget) return <BudgetReached sentence={budget} />;
    return <ErrorState what="your pricing plan" reason="Nothing was changed." onRetry={() => void plan.refetch()} />;
  }
  const data = plan.data;
  const g = data.guardrails;
  const testsStatus = 404 === ((tests.error as { status?: number } | null)?.status ?? 0) || 501 === ((tests.error as { status?: number } | null)?.status ?? 0);

  return (
    <div className="flex flex-col gap-4">
      {brief.isError && agentBudgetSentence(brief.error) && <BudgetReached sentence={agentBudgetSentence(brief.error)!} />}
      {brief.isError && !agentBudgetSentence(brief.error) && <ErrorState what="the pricing brief" reason={`${(brief.error as { message?: string } | null)?.message ?? "It did not finish."} You were not charged for an answer you did not get.`} onRetry={() => brief.mutate()} />}
      {brief.data && (
        <section className="flex flex-col gap-1.5 rounded-lg border bg-card px-4 py-3.5">
          <h2 className="font-display text-[0.9375rem] font-semibold">Pricing brief</h2>
          <p className="whitespace-pre-wrap text-sm">{brief.data.brief}</p>
        </section>
      )}

      <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-display text-[0.9375rem] font-semibold">Your limits</h2>
          <Link href="/dashboard/settings/autonomy" className="ml-auto text-sm underline-offset-2 hover:underline">Change in Settings › Autonomy</Link>
        </div>
        <TileGrid>
          <Tile label="Biggest discount" value={g.maxDiscountPct != null ? `${g.maxDiscountPct}%` : undefined} na={g.maxDiscountPct == null ? "Not set" : undefined} source="no test goes further" />
          <Tile label="Margin floor" value={g.marginFloorPct != null ? `${g.marginFloorPct}%` : undefined} na={g.marginFloorPct == null ? "Not set" : undefined} source={g.marginFloorPct != null ? "a test stops below it, after discount, tax and channel fees; shipping not counted yet" : "a test stops only below cost"} />
          <Tile label="Products on markdown at once" value={g.maxOnMarkdown != null ? String(g.maxOnMarkdown) : undefined} na={g.maxOnMarkdown == null ? "No limit set" : undefined} source="a test never goes over this" />
          <Tile label="Tests running now" value={unread ? undefined : String(running.length)} na={tests.isPending ? "Loading" : unread ? "Couldn't read your tests" : undefined} source="one test covers a few slow products" />
        </TileGrid>
        <span className="text-micro text-muted-foreground">Read only here, so there is one place to change it.</span>
      </section>

      <Toolbar
        chips={[
          { key: "suggested", label: "Suggested", count: data.proposals.length },
          { key: "running", label: "Running", count: unread ? "?" : running.length },
          { key: "finished", label: "Finished", count: unread ? "?" : finished.length },
        ]}
        value={tab}
        onChange={(k) => setTab(k as PricingTab)}
        search={tab === "suggested" ? { value: q, onChange: setQ, placeholder: "Search products…" } : undefined}
      />

      {tab === "suggested" ? (
        <Suggested plan={data} query={q} />
      ) : tests.isPending ? (
        <LoadingState shape="table" label="Loading your tests" />
      ) : tests.isError && !testsStatus ? (
        <ErrorState what="your tests" reason="A test you started may still be running." onRetry={() => void tests.refetch()} />
      ) : (
        <TestsTable chains={tab === "running" ? running : finished} kind={tab} />
      )}
    </div>
  );
}

export function Suggested({ plan, query }: { plan: PricingPlan; query: string }) {
  const money = useCommerceMoney();
  const start = useStartMarkdownTest();
  const skip = useSkipSuggestion();
  const platform = useActiveStore().store?.platform ?? null;
  const [confirm, setConfirm] = useState(false);
  const [outcome, setOutcome] = useState<StartOutcome | null>(null);
  const facts = planFacts(plan);
  const partial = partialPlanCopy(plan);
  const leftOut = leftOutLines(facts);
  const { canDecide, canAct } = useCommerceAccess();
  const q = query.trim().toLowerCase();
  const all = plan.proposals;
  const proposals = q ? all.filter((p) => (p.title ?? "").toLowerCase().includes(q)) : all;

  const onStart = useCallback(() => {
    setOutcome(null);
    start.mutate(
      all,
      {
        onSuccess: (answer) => {
          const o = startOutcome(answer, platform);
          setOutcome(o);
          if (o.kind === "started") toast.success("Price test started");
        },
      },
    );
  }, [start, all, platform]);

  const lo = all.length ? Math.min(...all.map((p) => p.suggestedDiscountPct)) : 0;
  const hi = all.length ? Math.max(...all.map((p) => p.suggestedDiscountPct)) : 0;
  const floor = plan.guardrails.marginFloorPct;

  return (
    <div className="flex flex-col gap-3">
      {outcome && (
        <div role="status" className="rounded-lg border bg-muted/40 p-4 text-sm">
          <p className="font-medium">{outcomeHeading(outcome)}</p>
          <p className="mt-1 text-muted-foreground">{outcome.message}</p>
          <p className="mt-2 text-micro"><Link href="/dashboard/activity" className="underline">What Peakhour has done</Link></p>
        </div>
      )}
      {all.length === 0 ? (
        <>
          <EmptyState title="No price test to suggest" text={emptyPlanCopy(plan)} />
          {leftOut.map((line) => <p key={line} className="text-micro text-muted-foreground">{line}</p>)}
        </>
      ) : (
        <>
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium">{headlineOf(all.length, facts)}</p>
            <p className="text-micro text-muted-foreground">{headlineNote(all.length, facts)}</p>
            {partial && <p className="text-micro text-muted-foreground">{partial}</p>}
            {leftOut.map((line) => <p key={line} className="text-micro text-muted-foreground">{line}</p>)}
          </div>
          {proposals.length === 0 ? (
            <EmptyState title="No products match your search" />
          ) : (
            <QueueSplit
              strict
              renderUnlisted={() => <ItemGone what="price test" />}
              held={all}
              listLabel="Suggested price tests"
              items={proposals}
              itemKey={(p: PricingProposal) => p.sourceProductId}
              renderItem={(p: PricingProposal) => (
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2"><b className="line-clamp-1 font-semibold">{p.title || "Untitled product"}</b><span className="ml-auto text-micro text-muted-foreground">{p.suggestedDiscountPct}% off</span></span>
                  <span className="block text-micro text-muted-foreground">{p.stock ?? "?"} in stock · {p.unitsSold} sold</span>
                </span>
              )}
              renderDetail={(p: PricingProposal) => {
                const notes = proposalNotes(p, platform);
                return (
                  <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="font-display text-[0.9375rem] font-semibold">{p.title || "Untitled product"}</h2>
                      <span className="ml-auto text-sm text-muted-foreground">{money(p.currentPriceMinor, p.currency)} now</span>
                    </div>
                    <BreakdownTable
                      caption="This product's markdown"
                      rowKey={(r: { k: string }) => r.k}
                      rows={[{ k: "1", discount: p.suggestedDiscountPct, now: p.currentPriceMinor, next: p.newPriceMinor, frees: p.recoveredCapitalMinor }]}
                      columns={[
                        { key: "discount", header: "Discount", numeric: true, render: (r) => `${r.discount}%` },
                        { key: "now", header: "Price now", numeric: true, render: (r) => money(r.now, p.currency) },
                        { key: "next", header: "Test price", numeric: true, render: (r) => money(r.next, p.currency) },
                        { key: "frees", header: "Capital freed", numeric: true, render: (r) => money(r.frees, p.currency) },
                        { key: "m0", header: "Margin now", numeric: true, render: () => (p.currentMarginPct == null ? "Not known" : `${p.currentMarginPct}%`) },
                        { key: "m1", header: "Margin at test price", numeric: true, render: () => (p.resultingMarginPct == null ? "Not known" : `${p.resultingMarginPct}%`) },
                      ]}
                    />
                    {p.reason && <p className="text-sm text-muted-foreground">{p.reason}</p>}
                    {notes.route && <p className="text-micro text-muted-foreground">{notes.route}</p>}
                    {notes.needsCost && <p className="text-micro text-warning-on-tint">{COST_NOTE}</p>}
                    {notes.referenceNote && <p className="text-micro text-muted-foreground">{notes.referenceNote}</p>}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" disabled={skip.isPending || !canAct} title={canAct ? undefined : SAFETY_REASON} onClick={() => skip.mutate(p.sourceProductId, { onSuccess: () => toast.success("Left out of the test", { description: "It will not be suggested again for now." }), onError: (e) => toast.error("Couldn't update", { description: refusalSentence(e, "Nothing was changed.") }) })}>Not now</Button>
                      <span className="text-micro text-muted-foreground">Leaves this product out of the test.</span>
                    </div>
                  </section>
                );
              }}
            />
          )}
          <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
            <p className="text-sm">The test covers all {all.length} suggested {all.length === 1 ? "product" : "products"} at once. Similar products are left at full price to compare. {floor != null ? `A step stops before it would go below your ${floor}% margin floor.` : ""}</p>
            <div className="flex flex-wrap items-center gap-2">
              {/* Starting a test is free: the route has no meter (no Peaks are used). */}
              <PriceButton price={0} disabled={start.isPending || !canDecide} title={canDecide ? undefined : DECIDER_REASON} onClick={() => setConfirm(true)}>{start.isPending ? "Starting…" : "Start this test"}</PriceButton>
              <span className="text-micro text-muted-foreground">Prices are in your store&apos;s currency. Nothing changes until you confirm.</span>
              {canDecide ? null : <p className="w-full text-micro text-muted-foreground">{ROLE_NOTICE}</p>}
            </div>
          </section>
          <ConfirmAction
            open={confirm}
            onOpenChange={setConfirm}
            title="Start this price test?"
            what={`${all.length} ${all.length === 1 ? "product goes" : "products go"} on markdown on your store now, ${lo === hi ? `${lo}% off` : `${lo}% to ${hi}% off`}. Shoppers see the new prices straight away.`}
            where="On your store, for the products listed"
            stops={`Peakhour reviews it after the first week, then every week. You can undo any change from Activity.${floor != null ? ` It will not go below your ${floor}% margin floor.` : ""}`}
            cost="No Peaks are used"
            confirmLabel="Start test"
            onConfirm={onStart}
            pending={start.isPending}
          />
        </>
      )}
      {showWaiting(plan) && <Waiting facts={facts} />}
      <Promotions />
    </div>
  );
}

function Waiting({ facts }: { facts: ReturnType<typeof planFacts> }) {
  const rows = waitingRows(facts);
  const loose = ungroupedWaiting(facts);
  if (rows.length === 0 && loose.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <h2 className="font-display text-[0.9375rem] font-semibold">Why the rest are waiting</h2>
      <p className="text-micro text-muted-foreground">Most slow stock is better handled another way than a discount.</p>
      {rows.map((r) => (
        <div key={r.route}>
          <p className="text-sm font-medium">{r.label} <span className="font-normal tabular-nums text-muted-foreground">· {r.count}</span></p>
          {r.says && <p className="text-micro text-muted-foreground">{r.says}</p>}
          {r.products.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-micro text-muted-foreground">
              {r.products.map((w, i) => (
                <li key={`${w.sourceProductId || w.productId || w.title}-${i}`}><span className="text-foreground">{w.title}</span>{w.reason ? `: ${w.reason}` : ""}</li>
              ))}
              {r.count > r.products.length && <li>and {r.count - r.products.length} more</li>}
            </ul>
          )}
        </div>
      ))}
      {loose.length > 0 && (
        <ul className="space-y-0.5 text-micro text-muted-foreground">
          {loose.map((w, i) => (
            <li key={`${w.sourceProductId || w.productId || w.title}-${i}`}><span className="text-foreground">{w.title}</span>{w.reason ? `: ${w.reason}` : ""}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ★`PRICES_KEPT` IS A STOP THAT HAPPENED: the merchant's own prices were kept, and the api's sentence says which
const stopRefused = (e: unknown) =>
  (e as { code?: string }).code === "PRICES_KEPT"
    ? toast.warning("Test stopped", { description: (e as Error).message })
    : toast.error("Couldn't stop the test", { description: refusalSentence(e as Parameters<typeof refusalSentence>[0], "Open Activity to see what is still live.") });

export function TestsTable({ chains, kind }: { chains: ReturnType<typeof chainsOf>; kind: "running" | "finished" }) {
  const stop = useStopTest();
  // The api's stop route needs an owner or admin, which is what canDecide means.
  const { canDecide } = useCommerceAccess();
  const [stopping, setStopping] = useState<string | null>(null);
  const rows = chains.flatMap((c) => c.tests.map((t) => ({ ...t, chainRoot: c.rootId })));
  if (rows.length === 0) {
    return <EmptyState title={kind === "running" ? "No test is running" : "No finished tests yet"} text={kind === "running" ? "A test you start appears here with its weekly result." : "Tests appear here once they end, with what Peakhour decided."} />;
  }
  return (
    <div className="flex flex-col gap-2">
      <BreakdownTable
        caption={kind === "running" ? "Running tests" : "Finished tests"}
        rowKey={(t: TestRow) => t.campaignId}
        rows={rows}
        columns={[
          { key: "step", header: "Step", render: (t: TestRow) => `Step ${t.step} · ${t.depthPct}% off`, sortValue: (t: TestRow) => t.step },
          { key: "cohort", header: "On markdown", numeric: true, sortValue: (t: TestRow) => t.cohortSize, render: (t: TestRow) => `${t.cohortSize} ${t.cohortSize === 1 ? "product" : "products"}` },
          { key: "holdout", header: "Kept at full price", numeric: true, sortValue: (t: TestRow) => t.holdoutSize, render: (t: TestRow) => t.holdoutSize },
          { key: "day", header: "Where it is", render: (t: TestRow) => testLine(t).split(",")[0] },
          {
            key: "units",
            header: "Units sold",
            numeric: true,
            sortValue: (t: TestRow) => unitsLine(t).sort,
            render: (t: TestRow) => {
              const u = unitsLine(t);
              return (
                <span className="flex flex-col gap-0.5">
                  <span>{u.value}</span>
                  {u.against && <span className="text-micro text-muted-foreground">{u.against}</span>}
                </span>
              );
            },
          },
          ...(kind === "running"
            ? [{ key: "stop", header: "", render: (t: TestRow) => <Button size="sm" variant="outline" disabled={stop.isPending || !canDecide} title={canDecide ? undefined : DECIDER_REASON} onClick={() => setStopping(t.campaignId)}>Stop test</Button> }]
            : []),
          {
            key: "result",
            header: "Result so far",
            render: (t: TestRow) => {
              const w = decisionWords(t);
              const reason = decisionLine(t);
              return (
                <span className="flex flex-col gap-0.5">
                  <StatusPill tone={TONE[w.tone] ?? "med"}>{w.label}</StatusPill>
                  {reason && <span className="text-micro text-muted-foreground">{reason}</span>}
                </span>
              );
            },
          },
        ]}
      />
      <ConfirmAction
        open={stopping !== null}
        onOpenChange={(o) => !o && setStopping(null)}
        title="Stop this test?"
        what="The products on markdown go back to their normal prices on your store now."
        where="On your store, for the products in this test"
        stops="Nothing else changes. You can start a new test any time."
        cost="No Peaks are used"
        confirmLabel="Stop test"
        destructive
        pending={stop.isPending}
        onConfirm={() => stopping && stop.mutate(stopping, { onSuccess: () => toast.success("Test stopped", { description: "Prices are back to normal." }), onError: (e) => stopRefused(e) })}
      />
      {kind === "running" && <p className="text-micro text-muted-foreground">A running test is judged each week by Peakhour. Undo a price change from Activity.</p>}
    </div>
  );
}

export function Promotions() {
  const { data } = useCommerceRecommendations();
  const decide = useDecideRecommendation();
  const { formatNumber } = useLocale();
  const promos = (data?.items ?? []).filter((r) => PRICER_REC_TYPES.has(r.type));
  if (promos.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
      <h2 className="font-display text-[0.9375rem] font-semibold">Promotions to decide</h2>
      <ul className="flex flex-col">
        {promos.map((r) => {
          const range = r.expectedRevenueRange;
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-2.5 border-t py-2 text-sm first:border-t-0">
              <span className="flex min-w-44 flex-1 flex-col gap-px">
                <span className="font-semibold">{r.title} · {r.suggestedDiscount}% off</span>
                <span className="text-micro text-muted-foreground">{r.reasonSummary}{range ? ` · estimated lift ${formatNumber(range.min, { style: "currency", currency: range.currency, maximumFractionDigits: 0 })} to ${formatNumber(range.max, { style: "currency", currency: range.currency, maximumFractionDigits: 0 })}` : ""}</span>
              </span>
              <ApproveRecButton rec={r} decide={decide} />
              <RejectRecButton rec={r} decide={decide} withReason />
              <RoleNotice />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
