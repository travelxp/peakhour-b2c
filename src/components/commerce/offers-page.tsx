"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { TabsStrip, type TabItem } from "@/components/console/tabs-strip";
import { CommerceGate, ConnectStore, isNoStore } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { CampaignIdeas } from "@/components/commerce/offers-campaign-ideas";
import { WaitingIdeas } from "@/components/commerce/offers-ideas";
import { OfferList } from "@/components/commerce/offers-running";
import { useOffers } from "@/hooks/use-commerce-offers";
import { useOffersEngine } from "@/hooks/use-offers-engine";
import { useCommerceRecommendations } from "@/hooks/use-commerce-recommendations";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { CAMPAIGN_IDEA_TYPES, isEndedOffer, parseTab, skipHeadline, skipNotice, type OffersData } from "@/lib/api/commerce-offers";

/** The header's one action: the Offers Engine switch lives on Pricing, so this says its state and goes there. */
export function OffersHeaderActions() {
  const engine = useOffersEngine();
  const on = engine.data ? engine.data.offersEngine === "on" : null;
  return (
    <Button asChild variant="outline">
      <Link href="/dashboard/commerce/pricing">
        Offers Engine
        {on !== null && <StatusPill tone={on ? "ok" : "med"}>{on ? "On" : "Off"}</StatusPill>}
      </Link>
    </Button>
  );
}

export function OffersPage() {
  return (
    <CommerceGate name="Offers">
      <StoreRequired what="Offers">
        <OffersBody />
      </StoreRequired>
    </CommerceGate>
  );
}

function OffersBody() {
  const { business } = useAuth();
  const store = useActiveStore();
  // ★a fresh body per business and store: a picked idea, an open confirm or a typed code never outlives a switch
  return <OffersContent key={`${business?._id ?? ""}:${store.merchantId ?? ""}`} />;
}

function OffersContent() {
  const q = useOffers();
  if (q.data === undefined) {
    if (q.isPending) return <LoadingState shape="split" label="Loading offers" />;
    if (isNoStore(q.error)) return <ConnectStore what="Offers" />;
    return <ErrorState what="your offers" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  }
  return <Loaded data={q.data} />;
}

function Loaded({ data }: { data: OffersData }) {
  const params = useSearchParams();
  const tab = parseTab(params?.get("tab"));
  const recs = useCommerceRecommendations();
  const access = useCommerceAccess();
  const canDecide = data.canDecide && access.canDecide;

  const waitingIds = useMemo(() => new Set(data.waiting.map((w) => w.id)), [data.waiting]);
  const campaignIdeas = useMemo(
    () => (recs.data?.items ?? []).filter((r) => CAMPAIGN_IDEA_TYPES.has(r.type) && !waitingIds.has(r.id)),
    [recs.data, waitingIds],
  );
  const running = data.offers.filter((o) => !isEndedOffer(o));
  const ended = data.offers.filter(isEndedOffer);

  const tabs: TabItem[] = [
    { key: "waiting", label: "Ideas waiting", count: data.waiting.length },
    { key: "running", label: "Running", count: running.length },
    // a failed read of the ideas is "?", never 0
    { key: "campaign", label: "Campaign ideas", count: recs.isError ? "?" : recs.isPending ? "…" : campaignIdeas.length },
    { key: "ended", label: "Ended", count: ended.length },
  ];

  return (
    <div className="flex flex-col gap-4">
      <SkipBanner skip={data.engineSkip} timezone={data.timezone} />
      <TabsStrip tabs={tabs} pinnedTitle="Offers" label="Offers sections" />
      {tab === "waiting" && <WaitingIdeas ideas={data.waiting} codeWriting={data.codeWriting} canDecide={canDecide} />}
      {tab === "running" && <OfferList offers={running} ended={false} canDecide={canDecide} codeWriting={data.codeWriting} timezone={data.timezone} />}
      {tab === "ended" && <OfferList offers={ended} ended canDecide={canDecide} codeWriting={data.codeWriting} timezone={data.timezone} />}
      {tab === "campaign" &&
        (recs.isError ? (
          <ErrorState what="campaign ideas" reason="This is a problem reading them, not an empty list." onRetry={() => void recs.refetch()} />
        ) : recs.isPending ? (
          <LoadingState shape="list" label="Loading campaign ideas" />
        ) : (
          <CampaignIdeas ideas={campaignIdeas} />
        ))}
    </div>
  );
}

/** When the engine did not run: one notice, the reason in plain words, and the one link that fixes it. */
export function SkipBanner({ skip, timezone }: { skip: OffersData["engineSkip"]; timezone: string | null }) {
  if (!skip) return null;
  const n = skipNotice(skip.reason);
  const headline = skipHeadline(skip.day, new Date(), timezone, (ymd) => {
    try {
      return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
    } catch {
      return ymd;
    }
  });
  return (
    <div role="status" data-slot="engine-skip" className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
      <span className="min-w-0 flex-1"><b>{headline}</b> {n.text}</span>
      {n.link && <Button asChild size="sm" variant="outline"><Link href={n.link.href}>{n.link.label}</Link></Button>}
    </div>
  );
}
