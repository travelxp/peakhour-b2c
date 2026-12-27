"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/providers/auth-provider";
import { useCommerceStores } from "@/hooks/use-commerce-stores";
import { resolveActiveStore, storeKeyFor, withStore, type CommerceStore } from "@/lib/commerce-store";
import { LoadingScreen } from "@/components/molecules/loading-screen";

interface ActiveStore {
  /** The business's stores, primary first. */
  stores: CommerceStore[];
  /** The store the commerce pages show. */
  store: CommerceStore | null;
  /** Sent as `?merchantId=` only when the business has two or more stores. */
  merchantId: string | undefined;
  pick: (merchantId: string) => void;
  /** `path` naming the active store, when there is one to name. */
  path: (path: string) => string;
}

const NONE: ActiveStore = {
  stores: [],
  store: null,
  merchantId: undefined,
  pick: () => {},
  path: (p) => p,
};

const ActiveStoreContext = createContext<ActiveStore>(NONE);

/**
 * Which store the commerce pages show (see lib/commerce-store.ts). Mounted by
 * the commerce layout; a commerce hook used anywhere else gets NONE, which
 * sends no store and so reads what it always read.
 */
export function ActiveStoreProvider({ children }: { children: ReactNode }) {
  const { business } = useAuth();
  const businessId = business?._id;
  const { data: stores = [], isSuccess, isError } = useCommerceStores();
  // Picks made on this page, per business; before one is made, the pick saved
  // in localStorage (a per-viewer convenience: it can be empty or throw, and the
  // primary store is then the answer).
  const [picked, setPicked] = useState<Record<string, string>>({});
  // ★A LINK NAMES ITS STORE (`?store=<merchantId>`: Home reads every store of the business, an Inbox order belongs to one). Read from the router's own params, so a CLIENT-SIDE navigation (a Home link
  // click, no page load) applies it too. When it names one of this business's stores it is the pick (and is kept as the pick); a name that is not one of the stores is ignored.
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const linkedStore = params?.get("store") ?? null;
  const linked = linkedStore && stores.some((x) => x.merchantId === linkedStore) ? linkedStore : null;
  const saved = businessId ? (picked[businessId] ?? readSaved(businessId)) : null;

  const apply = useCallback(
    (merchantId: string) => {
      if (!businessId) return;
      setPicked((prev) => ({ ...prev, [businessId]: merchantId }));
      try {
        localStorage.setItem(storeKeyFor(businessId), merchantId);
      } catch {
        /* the pick still holds for this page */
      }
    },
    [businessId],
  );

  /** The current address without `store` (and the rest as it is), or null when it has none. */
  const withoutStore = useCallback((): string | null => {
    const q = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    if (!q.has("store")) return null;
    q.delete("store");
    const rest = q.toString();
    return `${pathname ?? ""}${rest ? `?${rest}` : ""}`;
  }, [pathname]);

  // ★THE LINK'S STORE IS A ONE-TIME NAME, NOT A STANDING CHOICE: once applied it leaves the address (when the link carries no `order` or `item` that still depends on it; the page that consumes those drops `store`
  // with them), so a later pick and a refresh keep the merchant's own choice.
  useEffect(() => {
    if (!linked || !businessId) return;
    apply(linked);
    if (params?.has("order") || params?.has("item")) return;
    const next = withoutStore();
    if (next) router.replace(next, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the link's store (or the business) changes
  }, [linked, businessId]);

  /** The merchant's own pick: it also takes a stale `?store=` off the address, so a refresh does not undo it. */
  const pick = useCallback(
    (merchantId: string) => {
      apply(merchantId);
      const next = withoutStore();
      if (next) router.replace(next, { scroll: false });
    },
    [apply, withoutStore, router],
  );

  const value = useMemo<ActiveStore>(() => {
    const { store, merchantId } = resolveActiveStore(stores, saved);
    return { stores, store, merchantId, pick, path: (p) => withStore(p, merchantId) };
  }, [stores, saved, pick]);

  // ★NOTHING BELOW RUNS UNTIL THE STORE IS KNOWN. Every commerce query reads
  // the picked store; rendered before the list arrives, each would fetch the
  // primary store, show it with no picker to say so, then refetch the picked
  // one, and an action approved in between would carry a mismatched store.
  // Holding the pages here, rather than disabling each query, keeps their
  // loading states honest (a disabled query is not "loading" in react-query).
  // A failed list (an older api) settles too: no store is then named.
  const settled = !businessId || isSuccess || isError;
  if (!settled) return <LoadingScreen message="Loading your store…" />;

  return <ActiveStoreContext.Provider value={value}>{children}</ActiveStoreContext.Provider>;
}

function readSaved(businessId: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(storeKeyFor(businessId));
  } catch {
    return null;
  }
}

export function useActiveStore(): ActiveStore {
  return useContext(ActiveStoreContext);
}
