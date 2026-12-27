import type { Metadata } from "next";
import { PresenceSetupScreen } from "@/components/presence/presence-setup-screen";

export const metadata: Metadata = { title: "Set up Presence" };

/** Set up Presence: find what is already showing, prepare the listing, create it and get it checked. Gated on `presence.nav` inside the frame. */
export default function PresenceSetupRoute() {
  return <PresenceSetupScreen />;
}
