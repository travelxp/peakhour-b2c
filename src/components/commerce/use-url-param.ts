"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** One query parameter as state that lives in the address (so a filter survives a reload and a link). The default is kept out of the URL. */
export function useUrlParam(key: string, fallback: string): [string, (next: string) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const value = params?.get(key) ?? fallback;
  const set = useCallback(
    (next: string) => {
      const p = new URLSearchParams(params?.toString() ?? "");
      if (next === fallback) p.delete(key);
      else p.set(key, next);
      // A new filter or page starts the list over: the selected item belonged to the old one.
      if (key !== "item") p.delete("item");
      const q = p.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [params, router, pathname, key, fallback],
  );
  return [value, set];
}
