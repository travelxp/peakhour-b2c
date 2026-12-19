"use client";

import type { ReactNode } from "react";
import { PageHeader, PageShell, type PageShellWidth } from "@/components/dashboard/page-shell";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { FeatureGate } from "@/components/upgrade/feature-gate";
import { NetworkConnectCard } from "@/components/presence/network-connect-card";
import { NameAskPanel } from "@/components/presence/name-ask-panel";
import { usePresenceScope, type PresenceScope } from "@/hooks/use-presence-scope";

/** Said, not dropped: a network whose connection status could not be read is not in the choices, and nothing else would say why. */
export function UnreadableNote({ networks }: { networks: readonly { label: string }[] }) {
  if (networks.length === 0) return null;
  return (
    <p className="text-sm text-muted-foreground" role="status">
      We couldn&rsquo;t check whether {networks.map((n) => n.label).join(", ")} is connected just now, so it is left out of the choices below. Reload to try again.
    </p>
  );
}

/** The connect cards, the network and listing choices and "Is this your business?". Every Presence sub-page shows it under its header. */
function ScopeBar({ scope, showConnect, listingNote, hideListingSwitcher }: { scope: PresenceScope; showConnect: boolean; listingNote?: string; hideListingSwitcher: boolean }) {
  const { capsQ, networks, unreadable, panelsReady, netSwitcher, switcher } = scope;
  return (
    <>
      {showConnect && networks.map((n) => <NetworkConnectCard key={n.network} network={n} />)}
      {capsQ.isError && !capsQ.data ? <ErrorState what="the networks you can connect" onRetry={() => void capsQ.refetch()} /> : null}
      <UnreadableNote networks={unreadable} />
      {panelsReady && netSwitcher ? (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="presence-network" className="text-sm font-medium">
            Network
          </label>
          <select id="presence-network" className="h-9 rounded-md border bg-background px-2 text-sm" value={netSwitcher.value} onChange={(e) => scope.chooseNetwork(e.target.value)}>
            {netSwitcher.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="text-micro text-muted-foreground">Everything below is for this network. Figures are never added across networks.</span>
        </div>
      ) : null}
      {panelsReady && switcher && !hideListingSwitcher ? (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="presence-location" className="text-sm font-medium">
            Listing
          </label>
          <select id="presence-location" className="h-9 rounded-md border bg-background px-2 text-sm" value={switcher.value} onChange={(e) => scope.chooseLocation(e.target.value)}>
            {switcher.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="text-micro text-muted-foreground">{listingNote ?? "Everything below is for this one listing. Figures are never added across listings."}</span>
        </div>
      ) : null}
      {showConnect ? networks.map((n) => <NameAskPanel key={n.network} network={n} />) : null}
    </>
  );
}

/**
 * The frame of every Presence page: the Presence gate (`presence.nav`), the shared page frame and header, and the network and listing the page is about.
 * `children` is called once the capabilities and connection statuses have settled, with that scope.
 */
export function PresenceFrame({
  title,
  description,
  actions,
  width = "standard",
  showConnect = false,
  listingNote,
  hideListingSwitcher = false,
  children,
}: {
  title: string;
  description: ReactNode;
  actions?: ReactNode;
  width?: PageShellWidth;
  /** The connect cards and the name question: on Home only, so they are not repeated on every sub-page. */
  showConnect?: boolean;
  /** Replaces the listing helper line on a page where some blocks are not per listing. */
  listingNote?: string;
  /** The page draws its own shop choice (the Overview has "All N shops"), so the listing select is left out. */
  hideListingSwitcher?: boolean;
  children: (scope: PresenceScope) => ReactNode;
}) {
  const scope = usePresenceScope();
  return (
    <FeatureGate feature="presence.nav" featureName="Presence" mode="hide">
      <PageShell width={width}>
        <PageHeader title={title} description={description} actions={actions} />
        <ScopeBar scope={scope} showConnect={showConnect} listingNote={listingNote} hideListingSwitcher={hideListingSwitcher} />
        {scope.capsQ.isPending || !scope.panelsReady ? (
          <LoadingState shape="tiles" label="Loading Presence" />
        ) : !showConnect && !scope.aboutNetwork ? (
          <EmptyState
            title="Connect your listing first"
            text="This page shows your listing once a network is connected."
            action={
              <Button asChild size="sm">
                <Link href="/dashboard/presence">Connect on Presence</Link>
              </Button>
            }
          />
        ) : (
          children(scope)
        )}
      </PageShell>
    </FeatureGate>
  );
}
