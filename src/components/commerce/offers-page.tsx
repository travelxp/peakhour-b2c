"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { TabsStrip, type TabItem } from "@/components/console/tabs-strip";
import { CommerceGate, ConnectStore, isNoStore } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { CampaignIdeas } from "@/components/commerce/offers-campaign-ideas";
import { OffersEngineCard } from "@/components/commerce/offers-engine-card";
import { OfferComposer } from "@/components/commerce/offers-composer";
import { cleanSay } from "@/lib/offer-say";
import { WaitingIdeas } from "@/components/commerce/offers-ideas";
import { OfferList } from "@/components/commerce/offers-running";
import { useGetCampaignIdeas, useOffers, useWaitingIdea } from "@/hooks/use-commerce-offers";
import { ItemGone } from "@/components/console/item-gone";
import { useOffersEngine } from "@/hooks/use-offers-engine";
import { useCommerceRecommendations, useRecommendation } from "@/hooks/use-commerce-recommendations";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { ApiError } from "@/lib/api";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";
import { CAMPAIGN_IDEA_TYPES, IDEAS_NOT_AVAILABLE, endedWithin, ideasAnswerNotice, ideasFailureNotice, isEndedOffer, parseTab, skipHeadline, skipNotice, type IdeasNotice, type OffersData } from "@/lib/api/commerce-offers";

/** The header: "Describe your own offer" (opens the composer) and "Get campaign ideas", priced on the button. The Offers Engine switch is its own card on the page. */
export function OffersHeaderActions() {
  const { business } = useAuth();
  const store = useActiveStore();
  // ★a fresh header per business and store: an open confirm or the last answer never outlives a switch
  return <HeaderInner key={`${business?._id ?? ""}:${store.merchantId ?? ""}`} />;
}

function HeaderInner() {
  return (
    <div className="flex flex-col items-end gap-1.5 max-sm:items-start">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline">
          <Link href="?tab=describe" scroll={false}>Describe your own offer</Link>
        </Button>
        <GetCampaignIdeas />
      </div>
    </div>
  );
}

/**
 * ★OF-B 2026-12-23: THE NOTICE MUST NOT SET THE HEADER'S WIDTH. The page header's actions track is `shrink-0` (see PageHeader), so a `basis-full` sentence here sized the whole track to
 * the sentence on one line ("Everything Peakhour found is already waiting..."), pushed the page wider than the screen and broke the layout. The notice is capped to a readable
 * measure, wraps, and breaks an unbroken token. A test pins each class.
 */
export const IDEAS_NOTICE_CLASS = "basis-full max-w-sm min-w-0 wrap-break-word text-sm";

/**
 * "Get campaign ideas": the price comes from the api (the gate's own rate-card row), and a press asks first because it spends Peaks (E4). No price row means the
 * press is not offered, never "free". An editor, admin or owner may press; the api is the authority and says why in a typed answer, shown here in plain words.
 */
export function GetCampaignIdeas() {
  const offers = useOffers();
  const ideas = useGetCampaignIdeas();
  const access = useCommerceAccess();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<IdeasNotice | null>(null);

  const price = offers.data?.campaignIdeasPeaks;
  const priced = typeof price === "number";
  const locked = !access.canAct;
  const cardShown = useOffersEngine().data !== undefined;
  const why = locked
    ? "Only an editor, admin or owner can ask for campaign ideas."
    : offers.isError
      ? "Couldn't read the price, so this is off. Reload the offers to try again."
      : offers.data && !priced
        ? IDEAS_NOT_AVAILABLE
        : undefined;

  const run = () => {
    setNotice(null);
    ideas.mutate(undefined, {
      onSuccess: (answer) => {
        const n = ideasAnswerNotice(answer);
        setNotice(n);
        if (answer.created > 0) {
          toast.success(n.text);
          router.replace(`${pathname}?tab=campaign`, { scroll: false });
        }
      },
      onError: (e) => setNotice(ideasFailureNotice(e)),
    });
  };

  return (
    <>
      <PriceButton price={priced ? price : undefined} disabled={locked || !priced || ideas.isPending} title={why} aria-describedby={why ? "ideas-why" : undefined} onClick={() => setConfirming(true)}>
        {ideas.isPending ? "Writing…" : "Get campaign ideas"}
      </PriceButton>
      {why && !locked && <span id="ideas-why" className="basis-full text-micro text-muted-foreground">{why}</span>}
      {notice && (
        <p role="status" data-slot="ideas-notice" className={IDEAS_NOTICE_CLASS} data-tone={notice.tone}>
          {notice.text}
          {notice.link && (cardShown || !notice.link.href.includes("#offers-engine")) && <> <Link href={notice.link.href} className="underline underline-offset-2">{notice.link.label}</Link></>}
        </p>
      )}
      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title="Get campaign ideas?"
        what="Peakhour reads your sales and stock and writes a set of campaign ideas for your store."
        where="In Offers, under Campaign ideas"
        stops="Nothing reaches your store or your customers until you approve an idea."
        cost={priced ? price : undefined}
        confirmLabel="Get campaign ideas"
        onConfirm={run}
        pending={ideas.isPending}
      />
    </>
  );
}

export function OffersPage() {
  return (
    <CommerceGate name="Offers">
      <StoreRequired what="Offers">
        <div id="offers-engine" className="scroll-mt-24">
          <OffersEngineCard />
        </div>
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
  const pathname = usePathname();
  const router = useRouter();
  // ★A STARTING SENTENCE (`?say=`, from Home's offer ideas, 2026-12-23): kept here, then taken out of the address, so a reload does not refill a box the merchant emptied and the sentence is not left in history.
  // It fills the box and sends nothing. A newer `say` replaces the kept one (the composer is keyed by it, so it starts from the new sentence).
  const sayParam = params?.get("say") ?? null;
  const [say, setSay] = useState(() => cleanSay(sayParam));
  // a newer `say` is taken while rendering (React's "adjust state when a prop changes"), not in the effect: setState in an effect re-renders twice
  const [seenSay, setSeenSay] = useState(sayParam);
  if (sayParam !== null && sayParam !== seenSay) {
    setSeenSay(sayParam);
    setSay(cleanSay(sayParam));
  }
  const query = params?.toString() ?? "";
  useEffect(() => {
    if (sayParam === null) return;
    const next = new URLSearchParams(query);
    next.delete("say");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [sayParam, query, pathname, router]);
  const [showAllEnded, setShowAllEnded] = useState(false);
  const recs = useCommerceRecommendations();
  const access = useCommerceAccess();
  const canDecide = data.canDecide && access.canDecide;

  const waitingIds = useMemo(() => new Set(data.waiting.map((w) => w.id)), [data.waiting]);
  const campaignIdeas = useMemo(
    () => (recs.data?.items ?? []).filter((r) => CAMPAIGN_IDEA_TYPES.has(r.type) && !waitingIds.has(r.id)),
    [recs.data, waitingIds],
  );
  // ★A LINK NAMES ITS IDEA (`?item=`): Ideas waiting and Campaign ideas both open it. The lists hold the newest ones only, so an idea outside them is read by id and shown MARKED AT THE TOP;
  // while that read is out nothing says "gone"; a read that fails says so with a retry; an idea that is not there (decided, or another store's) is the ItemGone of Needs your OK.
  const itemParam = params?.get("item") ?? null;
  const wantedWaiting = tab === "waiting" ? itemParam : null;
  const missingWaiting = !!wantedWaiting && !data.waiting.some((w) => w.id === wantedWaiting);
  const oneWaiting = useWaitingIdea(wantedWaiting, missingWaiting);
  const waitingIdeas = missingWaiting && oneWaiting.data?.idea ? [oneWaiting.data.idea, ...data.waiting] : data.waiting;
  const wantedCampaign = tab === "campaign" ? itemParam : null;
  const missingCampaign = !!wantedCampaign && !recs.isPending && !recs.isError && !campaignIdeas.some((c) => c.id === wantedCampaign);
  const oneCampaign = useRecommendation(wantedCampaign, missingCampaign);
  // ★THE BY-ID ANSWER MEETS THE LIST'S OWN RULES (a campaign type, and not one already in Waiting): an idea the list would never show is not shown because a link names it
  const foundCampaign = missingCampaign ? oneCampaign.data?.items.find((r) => r.id === wantedCampaign && CAMPAIGN_IDEA_TYPES.has(r.type) && !waitingIds.has(r.id)) : undefined;
  const waitingGone = missingWaiting && oneWaiting.error instanceof ApiError && oneWaiting.error.status === 404;
  const waitingFailed = missingWaiting && oneWaiting.isError && !waitingGone;
  const campaignList = foundCampaign ? [foundCampaign, ...campaignIdeas] : campaignIdeas;
  const running = data.offers.filter((o) => !isEndedOffer(o));
  const allEnded = data.offers.filter(isEndedOffer);
  // Ended starts with the last 30 days; the rest is one press away, never hidden
  const recentEnded = endedWithin(allEnded, COMMERCE_WINDOW_DAYS);
  const ended = showAllEnded ? allEnded : recentEnded;

  const tabs: TabItem[] = [
    { key: "waiting", label: "Ideas waiting", count: data.waiting.length },
    { key: "running", label: "Running", count: running.length },
    // a failed read of the ideas is "?", never 0
    { key: "campaign", label: "Campaign ideas", count: recs.isError ? "?" : recs.isPending ? "…" : campaignIdeas.length },
    { key: "ended", label: showAllEnded ? "Ended" : `Ended, last ${COMMERCE_WINDOW_DAYS} days`, count: ended.length },
    { key: "describe", label: "Describe your own" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <SkipBanner skip={data.engineSkip} timezone={data.timezone} />
      <TabsStrip tabs={tabs} pinnedTitle="Offers" label="Offers sections" />
      {tab === "waiting" &&
        (missingWaiting && oneWaiting.isPending ? (
          <LoadingState shape="list" label="Loading that idea" />
        ) : (
          <>
            {waitingFailed ? <ErrorState what="that idea" reason="It could not be read just now. Nothing was changed." onRetry={() => void oneWaiting.refetch()} /> : null}
            {/* no waiting ideas at all and the linked one is not there: say so, not the empty state (with ideas, the queue's own ItemGone says it) */}
            {waitingGone && waitingIdeas.length === 0 ? (
              <ItemGone what="idea" />
            ) : (
              <WaitingIdeas ideas={waitingIdeas} codeWriting={data.codeWriting} canDecide={canDecide} timezone={data.timezone} />
            )}
          </>
        ))}
      {tab === "running" && <OfferList offers={running} ended={false} canDecide={canDecide} codeWriting={data.codeWriting} timezone={data.timezone} />}
      {tab === "ended" && (
        <>
          <p className="text-micro text-muted-foreground" data-slot="ended-window">
            {showAllEnded ? "Showing every offer that has ended." : `Showing offers that ended in the last ${COMMERCE_WINDOW_DAYS} days.`}
            {allEnded.length > recentEnded.length && (
              <> <button type="button" className="underline underline-offset-2" onClick={() => setShowAllEnded((v) => !v)}>{showAllEnded ? `Show the last ${COMMERCE_WINDOW_DAYS} days` : `Show all ${allEnded.length}`}</button></>
            )}
          </p>
          <OfferList offers={ended} ended canDecide={canDecide} codeWriting={data.codeWriting} timezone={data.timezone} />
        </>
      )}
      {tab === "describe" && <OfferComposer key={say} initialText={say} />}
      {tab === "campaign" &&
        (recs.isError ? (
          <ErrorState what="campaign ideas" reason="This is a problem reading them, not an empty list." onRetry={() => void recs.refetch()} />
        ) : recs.isPending ? (
          <LoadingState shape="list" label="Loading campaign ideas" />
        ) : missingCampaign && oneCampaign.isPending ? (
          <LoadingState shape="list" label="Loading that idea" />
        ) : (
          <>
            {missingCampaign && oneCampaign.isError ? <ErrorState what="that idea" reason="It could not be read just now. Nothing was changed." onRetry={() => void oneCampaign.refetch()} /> : null}
            {missingCampaign && !oneCampaign.isError && !foundCampaign ? <ItemGone what="idea" /> : null}
            <CampaignIdeas ideas={campaignList} focusId={foundCampaign || campaignIdeas.some((c) => c.id === wantedCampaign) ? wantedCampaign : null} />
          </>
        ))}
    </div>
  );
}

/** When the engine did not run: one notice, the reason in plain words, and the one link that fixes it. */
export function SkipBanner({ skip, timezone }: { skip: OffersData["engineSkip"]; timezone: string | null }) {
  const cardShown = useOffersEngine().data !== undefined;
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
      {n.link && (cardShown || !n.link.href.includes("#offers-engine")) && <Button asChild size="sm" variant="outline"><Link href={n.link.href}>{n.link.label}</Link></Button>}
    </div>
  );
}
