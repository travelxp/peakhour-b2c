"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { LoadingState } from "@/components/console/page-states";
import { needsSetup } from "@/lib/presence-setup";
import { useSetupVerification, useSetupView } from "@/hooks/use-presence-setup";
import type { PresenceScope } from "@/hooks/use-presence-scope";

// ★THE STEPS ARE A SEPARATE CHUNK: most visits never see them (a business that is set up draws the Overview), so the Overview's first load does not carry them.
const PresenceSetup = dynamic(() => import("@/components/presence/presence-setup-steps").then((m) => m.PresenceSetup), { loading: () => <LoadingState shape="tiles" label="Loading Presence" /> });

/**
 * The ONE branch the Overview takes: when the business has no connected listing, or the place made here is not verified yet, the setup screens are drawn
 * in place of the Overview body. Anything else, and any read that fails, draws the Overview as it always did.
 */
export function PresenceSetupGate({ scope, children }: { scope: PresenceScope; children: ReactNode }) {
  const network = scope.panelNetwork;
  const viewQ = useSetupView(network, scope.panelsReady);
  const wantsCheck = !!viewQ.data?.steps.verification && !!viewQ.data.place && !viewQ.data.verified;
  const vQ = useSetupVerification(network, wantsCheck);
  if (viewQ.isPending && scope.panelsReady) return <LoadingState shape="tiles" label="Loading Presence" />;
  if (wantsCheck && vQ.isPending) return <LoadingState shape="tiles" label="Loading Presence" />;
  // ★A CHECK THAT COULD NOT BE READ NEVER HIDES A LISTING THAT IS CONNECTED: an unreadable answer is not "not verified yet". When no listing is connected, the setup
  // screens still decide (below), because the Overview has nothing to show then.
  const c = viewQ.data?.connection;
  if (wantsCheck && vQ.isError && c?.state === "connected" && c.managedCount > 0) return <>{children}</>;
  const verified = viewQ.data?.verified ? true : wantsCheck ? (vQ.isSuccess ? vQ.data.verification?.state === "verified" : null) : null;
  if (!needsSetup(viewQ.data, verified)) return <>{children}</>;
  return <PresenceSetup network={network} view={viewQ.data!} />;
}

