"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Search, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportThisButton } from "@/components/support/report-this-button";
import { useAuth } from "@/providers/auth-provider";
import { getLinkOwner } from "@/lib/api/link-owner";
import { openCommandMenu } from "@/lib/dashboard-events";
import { NOT_FOUND_DESTINATIONS, OWNER_LOOKUP_PATH, guessDestination } from "@/lib/dashboard-not-found";

/**
 * The Console's 404: "We couldn't find that page". The sidebar stays. A guess first (the link matched against the pages we know and the pages
 * that moved), then search, then the same five places for every link. A link to a thing in ANOTHER business of the organisation says so and
 * offers to switch; the thing itself being gone is its own page's message, not this one.
 */
export function DashboardNotFoundBody() {
  const path = usePathname() ?? "";
  const { business, businesses, switchBusiness } = useAuth();
  const guess = guessDestination(path);
  const [switching, setSwitching] = useState(false);
  const [switchFailed, setSwitchFailed] = useState(false);

  // Asked only for the links that name one thing by id, and never blocks the page: until it answers (or if it cannot) the page reads as an ordinary 404.
  const owner = useQuery({ queryKey: ["link-owner", path, business?._id], queryFn: () => getLinkOwner(path), enabled: OWNER_LOOKUP_PATH.test(path) && !!business?._id, staleTime: 60_000, retry: false });
  const found = owner.data?.match ? owner.data : null;
  const other = found && businesses.some((b) => b._id === found.businessId) ? found : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 py-10">
      <div>
        <h1 className="font-display text-2xl font-semibold">We couldn&apos;t find that page</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">It may have moved, or the link may be old. Nothing is lost: your work is where you left it.</p>
      </div>

      {other ? (
        <section aria-label="This belongs to another business" className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
          <div className="min-w-52 flex-1">
            <div className="text-[15px] font-semibold">It belongs to another business.</div>
            <p className="mt-0.5 text-sm text-muted-foreground">You are in {business?.name ?? "this business"}.</p>
          </div>
          <Button
            disabled={switching}
            onClick={async () => {
              setSwitching(true);
              setSwitchFailed(false);
              try {
                await switchBusiness(other.businessId, { announce: true });
                window.location.assign(path);
              } catch {
                setSwitching(false);
                setSwitchFailed(true);
              }
            }}
          >
            {switching ? "Switching…" : `Switch to ${other.businessName}`} <span className="font-normal opacity-75">· free</span>
          </Button>
          {switchFailed && (
            <p role="alert" className="basis-full text-sm text-destructive-on-tint">
              We couldn&apos;t switch to {other.businessName}. Nothing was changed. Try again.
            </p>
          )}
        </section>
      ) : (
        guess && (
          <section aria-label="Were you looking for this?" className="rounded-xl border bg-card">
            <div className="flex items-baseline justify-between gap-2 border-b px-4 py-2.5">
              <h2 className="text-[15px] font-semibold">Were you looking for this?</h2>
              <span className="text-xs text-muted-foreground">closest to the link you opened</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 px-4 py-3.5">
              <Star aria-hidden className="size-4 shrink-0 text-warning" />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-medium">{guess.where}</div>
                <div className="text-sm text-muted-foreground">{guess.why}</div>
              </div>
              <Button asChild>
                <Link href={guess.href}>Open it</Link>
              </Button>
            </div>
          </section>
        )
      )}

      <section aria-label="Or find it yourself" className="flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold">Or find it yourself</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={openCommandMenu}
            className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border bg-card px-3 text-left text-sm text-muted-foreground hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Search aria-hidden className="size-4 shrink-0" />
            <span className="truncate">Search pages, products, posts…</span>
          </button>
          <Button type="button" variant="outline" onClick={openCommandMenu}>
            Search
          </Button>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {NOT_FOUND_DESTINATIONS.map((d) => (
            <li key={d.href}>
              <Link href={d.href} className="flex h-full flex-col rounded-lg border bg-card px-3.5 py-2.5 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                <span className="text-sm font-medium">{d.label}</span>
                <span className="text-xs text-muted-foreground">{d.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        Came from a link inside Peakhour? Tell us it&apos;s broken and we&apos;ll fix it. Free.
        <ReportThisButton variant="outline" message={`A link inside Peakhour led to a page that was not found: ${path}`} path={path} />
      </p>
    </div>
  );
}
