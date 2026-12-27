import { MakeFinalBar } from "@/components/studio/make-final";
import { StudioGate } from "@/components/studio/studio-gate";
import { StudioNoPlanProvider } from "@/components/studio/studio-quote";
import { StudioToolbar } from "@/components/studio/studio-toolbar";

/**
 * What every Studio screen shares (UX spec 2.2): the settings gear and running-jobs strip, and the Make final bar. The bar shows when
 * something is waiting to be made final, so the count and the price are the same on the ideas, the plan's neighbours, a creative and the
 * Shortlist. The strip shows while Studio is making something, wherever in Studio the merchant is.
 *
 * Studio is guarded here as well as in the nav (Blueprint CB-0e): without the `studio.nav` feature every Studio address shows one plain page.
 *
 * A business with no active plan sees the plan link where every price line would be (A1): the provider reads that once for all of them.
 */
export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return (
    <StudioGate>
      <StudioNoPlanProvider>
        <StudioToolbar />
        {children}
        <MakeFinalBar />
      </StudioNoPlanProvider>
    </StudioGate>
  );
}
