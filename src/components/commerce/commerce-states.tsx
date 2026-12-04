"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState, type LoadingShape } from "@/components/console/page-states";
import { FeatureGate } from "@/components/upgrade/feature-gate";

/** The api answers a store-less business with NO_STORE_CONNECTED (a 4xx): that is "connect a store", not a failed read. */
export function isNoStore(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "NO_STORE_CONNECTED" || code === "NO_STORE";
}

export function ConnectStore({ what }: { what: string }) {
  return (
    <EmptyState
      title="Connect a store"
      text={`${what} lights up once a Shopify or WooCommerce store is connected to this business.`}
      action={
        <Button asChild size="sm">
          <Link href="/dashboard/integrations">Connect a store</Link>
        </Button>
      }
    />
  );
}

/** Every Commerce page body sits behind the Commerce feature (the sidebar entry's own gate). */
export function CommerceGate({ children, name = "Commerce", feature = "commerce.nav" }: { children: ReactNode; name?: string; feature?: string }) {
  return (
    <FeatureGate feature={feature} featureName={name}>
      {children}
    </FeatureGate>
  );
}

/**
 * One read, four honest states (rule E1): loading, no store, a failed read with Try again (never an empty list), and the data.
 * `what` completes "Couldn't load ...".
 */
export function ReadGate<T>({ query, what, shape = "list", children }: { query: Pick<UseQueryResult<T>, "data" | "isPending" | "isError" | "error" | "refetch">; what: string; shape?: LoadingShape; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isPending) return <LoadingState shape={shape} label={`Loading ${what}`} />;
  if (isNoStore(query.error)) return <ConnectStore what={what.charAt(0).toUpperCase() + what.slice(1)} />;
  return <ErrorState what={what} reason="Nothing was changed." onRetry={() => void query.refetch()} />;
}
