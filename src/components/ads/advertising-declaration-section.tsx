"use client";

import { AdvertisingDeclarationCard } from "@/components/ads/advertising-declaration-card";
import { useAdvertisingDeclarationStatus } from "@/hooks/use-advertising-declaration-status";
import { declarationWhyLine } from "@/lib/ads-declaration-gate";

/**
 * DC-2: the declaration at the TOP of the Ads hub, above the channel tabs, because it governs every channel and the autonomous
 * creates, and a Meta-only business must be able to find it. While the api says a create would be refused it leads with what
 * to do and why; otherwise it is the card alone. `id` is the banner's anchor.
 */
export function AdvertisingDeclarationSection() {
  const { state, needsConfirming } = useAdvertisingDeclarationStatus();
  return (
    <section id="advertising-declaration" className="scroll-mt-4 space-y-2">
      {needsConfirming ? (
        <div role="status">
          <h2 className="text-base font-semibold">Confirm your advertising declaration</h2>
          <p className="text-sm text-muted-foreground">{declarationWhyLine(state)} New ads can&apos;t run until you do.</p>
        </div>
      ) : null}
      <AdvertisingDeclarationCard />
    </section>
  );
}
