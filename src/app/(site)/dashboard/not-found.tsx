"use client";

import dynamic from "next/dynamic";

/**
 * The Console's 404: "We couldn't find that page". The page itself (the guess, the five places, the search and the report) lives in
 * components/dashboard/not-found-body.tsx and is loaded only when a link misses, so it is not part of what every dashboard page downloads.
 */
const Body = dynamic(() => import("@/components/dashboard/not-found-body").then((m) => m.DashboardNotFoundBody), {
  loading: () => (
    <div className="mx-auto w-full max-w-2xl py-10">
      <h1 className="font-display text-2xl font-semibold">We couldn&apos;t find that page</h1>
    </div>
  ),
});

export default function DashboardNotFound() {
  return <Body />;
}
