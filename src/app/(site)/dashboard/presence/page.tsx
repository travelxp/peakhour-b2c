import type { Metadata } from "next";
import { PresenceOverview } from "@/components/presence/presence-overview";

export const metadata: Metadata = { title: "Presence" };

/** Presence home (T1). Gated on `presence.nav` inside the frame. The listing, reviews and requests are their own pages in the sidebar. */
export default function PresencePage() {
  return <PresenceOverview />;
}
