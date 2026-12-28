"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { openFeedback, type RaiseRequest } from "@/lib/dashboard-events";

/**
 * A "Raise a ticket" link from outside the Console: `?raise=<kind>&about=<code>` opens the dialog once, then both leave the address bar,
 * so a reload or Back does not open it again. Without `raise` this does nothing.
 */
export function RaiseFromLink() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const done = useRef(false);

  useEffect(() => {
    const raise = params.get("raise");
    if (raise === null || done.current) return;
    done.current = true;
    const about = params.get("about") ?? undefined;
    // After the commit's other effects, so the header's dialog host is listening.
    setTimeout(() => openFeedback({ kind: raise as RaiseRequest["kind"], about }), 0);
    const rest = new URLSearchParams(params.toString());
    rest.delete("raise");
    rest.delete("about");
    const qs = rest.toString();
    router.replace(qs ? `${pathname}?${qs}` : (pathname ?? "/dashboard/support"), { scroll: false });
  }, [params, pathname, router]);

  return null;
}
