"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { Button } from "@/components/ui/button";
import { BatchStartEntry, LatestBatchLink } from "@/components/studio/batch-start";
import { MakeHeaderActions, MakePage } from "@/components/studio/make-page";
import { useRememberMakeView, useShortlistCount } from "@/hooks/use-studio-flow";
import { useStudioAvailability } from "@/hooks/use-studio";
import { useAuth } from "@/providers/auth-provider";
import { handOff, peekHandOff, type HandOff } from "@/lib/studio-easy";
import { EASY_COPY as C } from "@/lib/studio-easy-copy";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { STUDIO_PATHS } from "@/lib/studio-flow";

// The simple page loads after the header paints, so Advanced does not carry it.
const EasyMake = dynamic(() => import("@/components/studio/easy/easy-page").then((m) => m.EasyMake), { ssr: false, loading: () => <LoadingState shape="split" label={C.loading} /> });

const subscribeNever = () => () => {};

/** An address made for the four-step page (Drive's "Make variations", a bookmarked start) still opens it, with everything it carried. */
const isAdvancedLink = (p: URLSearchParams) => p.has("start") || p.has("reference");

export function SimpleMakeRoute() {
  const router = useRouter();
  const params = useSearchParams();
  const availability = useStudioAvailability();
  const remember = useRememberMakeView();
  // Decided once, when the choice is first known: a later change (the person's own press on "Advanced") must not pull the page away from under the link.
  const [chosen, setChosen] = useState<boolean | null>(null);
  if (chosen === null && !availability.loading) setChosen(availability.advancedMake);
  // A return from connecting an account lands here to finish the post, whatever this person usually opens. ★Latched: the confirmation below takes the word off the address.
  const [returned, setReturned] = useState(false);
  // (a link to one ad's Edit screen is also for this page)
  if (!returned && (params.has("integration") || params.has("edit"))) setReturned(true);
  const toAdvanced = isAdvancedLink(params) || (chosen === true && !returned);
  const choosing = chosen === null && !toAdvanced && !returned;
  useEffect(() => {
    if (!toAdvanced) return;
    const qs = params.toString();
    router.replace(qs ? `${STUDIO_PATHS.advanced}?${qs}` : STUDIO_PATHS.advanced);
  }, [toAdvanced, params, router]);
  const { data: shortlist } = useShortlistCount();

  if (toAdvanced || choosing) return <LoadingState shape="split" label={C.loading} />;
  return (
    <PageShell>
      <PageHeader
        title={C.title}
        description={C.description}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={STUDIO_PATHS.shortlist}>{shortlist ? `Shortlist · ${shortlist}` : "Shortlist"}</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link
                href={`${STUDIO_PATHS.advanced}?from=simple`}
                onClick={() => remember(true)}
              >
                {C.advanced}
              </Link>
            </Button>
          </>
        }
      />
      <OAuthConnectResult />
      <EasyMake />
    </PageShell>
  );
}

export function AdvancedMakeRoute() {
  const params = useSearchParams();
  const { business } = useAuth();
  const fromSimple = params.get("from") === "simple";
  const remember = useRememberMakeView();
  // Read in the browser only, once the business is known: `undefined` until then, so the brief never starts blank and is filled afterwards.
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  const businessId = business?._id;
  const [start, setStart] = useState<HandOff | null | undefined>(undefined);
  if (start === undefined && fromSimple && mounted && businessId) setStart(peekHandOff(businessId));
  // ★Used once: a reload must never fill the form again and save over what was edited here.
  useEffect(() => {
    if (start !== undefined && businessId) handOff(businessId, null);
  }, [start, businessId]);
  return (
    <PageShell>
      <PageHeader
        title={C.title}
        description={STUDIO_COPY.make.description}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={STUDIO_PATHS.home} onClick={() => remember(false)}>
                {C.simple}
              </Link>
            </Button>
            <MakeHeaderActions />
            <LatestBatchLink />
            <BatchStartEntry />
          </>
        }
      />
      {fromSimple && start === undefined ? <LoadingState shape="split" label="Loading Make" /> : <MakePage startPlan={fromSimple ? start : null} />}
    </PageShell>
  );
}
