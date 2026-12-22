"use client";

import { useCallback, useRef } from "react";
import Link from "next/link";
import { Lightbulb } from "lucide-react";
import { type PostIdea } from "@/lib/api/creative";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/molecules/empty-state";
import { QueryError } from "@/components/dashboard/query-error";
import { useQuery } from "@tanstack/react-query";
import { commerceStoresQuery } from "@/hooks/use-commerce-stores";
import { useAuth } from "@/providers/auth-provider";
import { useStudioAvailability, usePostIdeas } from "@/hooks/use-studio";
import { UNDO_WINDOW_MS, useIdeaNotNow } from "@/hooks/use-idea-not-now";
import { capabilityState, ideasFeedStatus, STUDIO_ROUTES, type IdeasFeedStatus } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { IdeaCard } from "./idea-card";

const C = STUDIO_COPY.ideas;

export { UNDO_WINDOW_MS };

/**
 * The feed, drawn from what it is told (UX spec S1). Free of data fetching so every state can be rendered and tested on its own:
 * loading skeletons, offline, error (never an empty list), the two empty states, and the cards with their banner.
 */
export function IdeasFeedView({
  status,
  ideas,
  previewsComingSoon,
  storeConnected,
  onRetry,
  onNotNow,
  announcement = "",
  locale,
}: {
  status: IdeasFeedStatus;
  ideas: PostIdea[];
  previewsComingSoon: boolean;
  /** false = no store is connected (the empty state then says so); true or undefined = plain empty. */
  storeConnected?: boolean;
  onRetry: () => void;
  onNotNow: (idea: PostIdea) => void;
  /** Polite live-region text ("Idea hidden."). */
  announcement?: string;
  locale?: string;
}) {
  return (
    <section aria-labelledby="studio-ideas-title" className="space-y-4">
      <h2 id="studio-ideas-title" tabIndex={-1} className="text-lg font-semibold outline-none">
        {C.sectionTitle}
      </h2>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {status === "loading" && (
        <div aria-busy="true" aria-label={C.loading} className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 rounded-lg" />
          ))}
        </div>
      )}
      {status === "offline" && <QueryError what={C.error.what} kind="offline" />}
      {status === "error" && <QueryError what={C.error.what} onRetry={onRetry} />}
      {status === "ready" && ideas.length === 0 && storeConnected === false && (
        <EmptyState
          icon={Lightbulb}
          title={C.notConnected.title}
          description={C.notConnected.description}
          action={{ label: C.notConnected.action, href: "/dashboard/integrations" }}
        />
      )}
      {status === "ready" && ideas.length === 0 && storeConnected !== false && (
        <EmptyState
          icon={Lightbulb}
          title={C.empty.title}
          description={C.empty.description}
          action={{ label: C.startFromScratch, href: STUDIO_ROUTES.new }}
        />
      )}
      {status === "ready" && ideas.length > 0 && (
        <>
          {previewsComingSoon && <p className="rounded-md bg-muted px-3 py-2 text-sm">{C.previewsOpenSoon}</p>}
          <div className="grid gap-4 md:grid-cols-2">
            {ideas.map((idea, i) => (
              <IdeaCard key={idea.id} idea={idea} index={i} onNotNow={onNotNow} locale={locale} />
            ))}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">{C.footerNote}</p>
            <Button asChild variant="outline" className="h-11">
              <Link href={STUDIO_ROUTES.new}>{C.startFromScratch}</Link>
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Studio home's feed: the ideas query plus "Not now" with undo (see {@link useIdeaNotNow}).
 */
export function IdeasFeed() {
  const ideas = usePostIdeas();
  const availability = useStudioAvailability();
  const status = ideasFeedStatus(ideas);
  const list = ideas.data?.ideas;

  // Connected stores are read only to tell "no ideas" from "no store", and only when the list is empty.
  const empty = status === "ready" && list?.length === 0;
  const { isAuthenticated, business } = useAuth();
  const stores = useQuery(commerceStoresQuery(business?._id, isAuthenticated && empty));
  const storeConnected = empty && stores.data ? stores.data.length > 0 : undefined;
  // An empty list is not "no ideas" until we know whether a store is connected: wait for that read instead of flashing the wrong words.
  const waitingForStores = empty && stores.isPending && stores.fetchStatus === "fetching";

  const rootRef = useRef<HTMLDivElement>(null);
  const onHide = useCallback((_idea: PostIdea, next: PostIdea | undefined) => {
    // Focus moves to the next card's primary button, so a keyboard user is not dropped at the top of the page.
    requestAnimationFrame(() => {
      const els = rootRef.current?.querySelectorAll<HTMLElement>("[data-idea-make]") ?? [];
      const target = next ? Array.from(els).find((el) => el.dataset.ideaMake === next.id) : undefined;
      // The last card has no neighbour: focus the section heading rather than let focus fall to the page.
      (target ?? rootRef.current?.querySelector<HTMLElement>("#studio-ideas-title"))?.focus();
    });
  }, []);
  const { hidden, announcement, onNotNow } = useIdeaNotNow(list, ideas.data?.coolingDays, onHide);

  return (
    <div ref={rootRef}>
      <IdeasFeedView
        status={waitingForStores ? "loading" : status}
        ideas={(list ?? []).filter((i) => !hidden.has(i.id))}
        previewsComingSoon={!availability.loading && capabilityState(availability, "previews") === "coming_soon"}
        storeConnected={storeConnected}
        onRetry={() => void ideas.refetch()}
        onNotNow={onNotNow}
        announcement={announcement}
      />
    </div>
  );
}
