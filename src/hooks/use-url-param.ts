"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * One value kept in the address (`?filter=news`), so a filtered view can be linked to and survives a reload (Console rule E7: filters are kept in the address).
 * The default is never written to the URL. Changing it drops `?item=` so a different list does not open on a row it no longer has.
 */
export function useUrlParam(name: string, fallback: string): [string, (next: string) => void] {
  const params = useSearchParams();
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const value = params?.get(name) ?? fallback;
  const set = useCallback(
    (next: string) => {
      const p = new URLSearchParams(params?.toString() ?? "");
      if (next === fallback) p.delete(name);
      else p.set(name, next);
      p.delete("item");
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router, name, fallback],
  );
  return [value, set];
}
