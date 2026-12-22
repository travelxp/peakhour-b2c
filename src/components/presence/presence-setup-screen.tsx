"use client";

import { PresenceFrame } from "@/components/presence/presence-frame";
import { PresenceSetupPage } from "@/components/presence/presence-setup-steps";

/** The setup path as its own page (`/dashboard/presence/setup`), inside the same Presence frame as every other page. */
export function PresenceSetupScreen() {
  return (
    <PresenceFrame title="Set up Presence" description="Find out if you are already listed, prepare your listing, create it and get it checked." showConnect>
      {(scope) => <PresenceSetupPage scope={scope} />}
    </PresenceFrame>
  );
}
