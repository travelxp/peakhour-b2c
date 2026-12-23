"use client";

import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/providers/auth-provider";
import { growthApi } from "@/lib/api/growth";

/**
 * The one read behind "can the numbers be believed?", shared by the health panel and the Connected accounts page's Google notice,
 * so both ask once (same key) and a retry on one refreshes the other.
 */
export function useMeasurementHealthQuery() {
  const { business } = useAuth();
  return useQuery({
    // Business in the key for the same reason every other business-scoped hook
    // pins it: the route is business-scoped server-side, and a key that does not
    // say which business is one cache clear away from showing another's.
    queryKey: ["measurement-health", business?._id ?? "none"],
    queryFn: () => growthApi.measurementHealth(),
    // ⚠️🚫★★NOT UNTIL THERE IS A BUSINESS TO ASK ABOUT. The dashboard shell
    // renders its children while the active business is still resolving, so
    // without this the query fires under the key `"none"`, 403s, and retries —
    // twice per page, on both pages, and a second time when the business
    // arrives. The route makes three live Google calls; it is the last one in
    // the product to enter speculatively.
    enabled: Boolean(business?._id),
    // ⏸LONGER THAN THE OTHER GROWTH QUERIES. Three live Google calls sit behind
    // this, and a measurement fault is a thing that takes days to appear and
    // days to fix — not a figure worth refetching on every navigation.
    staleTime: 30 * 60_000,
    // ⚠️AND `gcTime` HAS TO SAY SO TOO. It defaults to five minutes, so a
    // half-hour `staleTime` on its own buys nothing: leave the page for six
    // minutes, come back, and the entry has been collected — the three Google
    // calls run again on a cache that was documented as still warm.
    gcTime: 60 * 60_000,
  });
}
