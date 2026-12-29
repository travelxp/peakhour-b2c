"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePauseNotice } from "@/hooks/use-pause-notice";
import { HOME_ROUTE } from "@/lib/nav-home";

/** One line on every page but Home while Peakhour's team has paused this account's automatic work (approved 2026-12-29). Home carries the whole notice. It cannot be closed. */
export function PauseStrip() {
  const pathname = usePathname();
  const { data } = usePauseNotice();
  if (data?.state !== "paused" || pathname === HOME_ROUTE) return null;
  return (
    <div role="status" data-slot="pause-strip" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-warning/40 bg-warning/10 px-4 py-2 text-sm sm:px-6">
      <span>
        <b className="font-semibold">Automatic work is paused by Peakhour.</b> Anything you press yourself still works.
      </span>
      <Link href={HOME_ROUTE} prefetch={false} className="font-medium underline underline-offset-2">
        See what this means
      </Link>
    </div>
  );
}
