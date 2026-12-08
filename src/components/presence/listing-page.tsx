"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PresenceFrame } from "@/components/presence/presence-frame";
import { PublishingStatus } from "@/components/presence/publishing-status";
import { ListingPanel } from "@/components/presence/listing-panel";
import { EditListingCard } from "@/components/presence/edit/edit-listing-card";
import { PhotosCard } from "@/components/presence/edit/photos-card";
import { PostsCard } from "@/components/presence/edit/posts-card";
import { ServicesCard } from "@/components/presence/edit/services-card";
import { DetailsCard } from "@/components/presence/edit/details-card";
import { LinksCard } from "@/components/presence/edit/links-card";
import { useEditCapabilities, useListingChanges } from "@/hooks/use-presence-edit";
import { useListingQuery } from "@/hooks/use-presence-listing";
import type { PresenceScope } from "@/hooks/use-presence-scope";
import { requestStatus } from "@/lib/presence-edit";
import { primaryEntry } from "@/lib/presence-panels";
import { waitingCount } from "@/lib/presence-console";

const REQUESTS = "/dashboard/presence/requests";

function Body({ scope }: { scope: PresenceScope }) {
  const { panelLocation: location, panelNetwork: network, fallbackLabel } = scope;
  const listingQ = useListingQuery(location, network);
  const entry = primaryEntry(listingQ.data);
  const caps = useEditCapabilities();
  const changes = useListingChanges(listingQ.data?.listing?.id);
  const waiting = caps.data && entry && changes.data ? waitingCount(changes.data.items, (c) => requestStatus(c, entry.label, caps.data.can, entry.publishing ?? null)) : 0;
  const label = entry?.label ?? fallbackLabel ?? "your listing";
  const key = `${location ?? ""}|${network ?? ""}`;

  if (!scope.listingOn) {
    return <Card className="p-4 text-sm text-muted-foreground">{label} has no listing to show here. Its reviews are in Reviews.</Card>;
  }

  return (
    <>
      {waiting > 0 ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-sm">
          <span>
            {waiting === 1 ? "1 change is" : `${waiting} changes are`} waiting for your approval.
          </span>
          <Button asChild size="sm">
            <Link href={REQUESTS}>Review in Requests</Link>
          </Button>
        </div>
      ) : null}

      {scope.editOn || scope.photosOn ? <PublishingStatus location={location} network={network} /> : null}

      <ListingPanel location={location} network={network} label={fallbackLabel} />

      {scope.editOn ? (
        <div id="edit-listing">
          <EditListingCard location={location} network={network} request={null} />
        </div>
      ) : null}

      {scope.photosOn ? (
        <div id="photos-card">
          <PhotosCard key={`photos|${key}`} location={location} network={network} />
        </div>
      ) : null}

      {scope.editOn ? (
        <>
          <PostsCard key={`posts|${key}`} location={location} network={network} />
          <ServicesCard key={`services|${key}`} location={location} network={network} />
          <DetailsCard key={`details|${key}`} location={location} network={network} />
          <LinksCard key={`links|${key}`} location={location} network={network} />
        </>
      ) : null}

      <Card className="p-4">
        <p className="text-sm font-medium">Changes go to Requests first</p>
        <p className="text-sm text-muted-foreground">
          Each form above ends in Send for approval. Nothing reaches {label} until you approve it in Requests.
        </p>
      </Card>
    </>
  );
}

/** Presence › Listing (T5): what Google shows, and the forms that prepare changes. Every change becomes a request; nothing goes straight to Google. */
export function ListingPage() {
  return (
    <PresenceFrame
      title="Listing"
      width="narrow"
      description="What your listing shows about your business. You prepare changes here, then send them as a request. Nothing is sent until you approve it in Requests."
      actions={
        <Button asChild variant="outline">
          <Link href={REQUESTS}>Open Requests</Link>
        </Button>
      }
    >
      {(scope) => <Body scope={scope} />}
    </PresenceFrame>
  );
}
