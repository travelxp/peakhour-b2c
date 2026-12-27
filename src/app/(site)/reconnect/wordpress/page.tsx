import { Suspense } from "react";
import { FlowCard, FlowPage } from "@/components/marketing/flow/flow-kit";
import { WordpressReconnectPageBody } from "./_components/wordpress-reconnect-page";

/**
 * /reconnect/wordpress?site=<id>
 * Landing the WordPress plugin's "Reconnect on Peakhour.ai" link points at, after
 * a reinstalled-but-already-claimed site files a pending reconnect. The signed-in
 * owner enters the pairing code shown in their plugin to re-establish the link.
 * With `&move=1` it is instead the page that confirms a site move ("Site moved").
 * Wrapped in Suspense because the client component reads useSearchParams.
 */
export default function WordpressReconnectPage() {
  return (
    <Suspense
      fallback={
        <FlowPage>
          <FlowCard>
            <h1 className="sr-only">Reconnect your WordPress site</h1>
            <p role="status" className="py-8 text-center text-sm text-muted-foreground">
              Loading…
            </p>
          </FlowCard>
        </FlowPage>
      }
    >
      <WordpressReconnectPageBody />
    </Suspense>
  );
}
