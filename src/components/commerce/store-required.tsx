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
  if (useNoStore()) return <ConnectStore what={what} />;
  return <>{children}</>;
}

/**
 * True only when the store list has ARRIVED and names no storefront. While it loads, or when it failed, this is false: the page then shows its own
 * states and nothing is hidden on a guess. The api answers a request that names no store from the primary storefront: with neither, every read says NO_STORE_CONNECTED.
 */
export function useNoStore(): boolean {
  const { data } = useCommerceStores();
  const { merchantId } = useActiveStore();
  return !!data && !merchantId && !data.some((s) => s.primary);
}

/** Header actions that act on a store (the date window, Open Products, a sync, a brief, New promo): with no store they do nothing, so they are not drawn. */
export function WhenStore({ children }: { children: ReactNode }) {
  return useNoStore() ? null : <>{children}</>;
}
