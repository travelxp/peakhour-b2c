"use client";

import type { ReactNode } from "react";
import { ConnectStore } from "@/components/commerce/commerce-states";
import { useCommerceStores } from "@/hooks/use-commerce-stores";
import { useActiveStore } from "@/providers/active-store-provider";

/**
 * A business with no storefront sees "Connect a store" instead of a page of failed reads, and none of those reads is sent.
 * A failed or older store list answers nothing about the store, so the page goes on and shows its own states.
 */
export function StoreRequired({ what, children }: { what: string; children: ReactNode }) {
  const { data } = useCommerceStores();
  const { merchantId } = useActiveStore();
  // The api answers a request that names no store from the primary storefront: with neither, every read says NO_STORE_CONNECTED.
  if (data && !merchantId && !data.some((s) => s.primary)) return <ConnectStore what={what} />;
  return <>{children}</>;
}
