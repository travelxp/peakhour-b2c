"use client";

import type * as React from "react";
import { ErrorState, LoadingState, type LoadingShape } from "@/components/console/page-states";
import { PreviewBanner } from "./preview-banner";

/** What the boundary reads of a query: a plain query, or an infinite one with a `select` (the Decisions screen). */
export interface BoundaryQuery<T> {
  isError: boolean;
  error: Error | null;
  data: T | undefined;
  refetch: () => unknown;
}

/**
 * Loading, error and preview handling shared by the Growth v2 screens, on the Console's shared page states.
 *
 * - A real failure (anything but 501 NOT_BUILT) shows "Couldn't load {what}" with Try again. The hooks never turn one into sample data.
 * - A preview result wears the "Preview data" banner above the screen.
 */
export function QueryBoundary<T extends { preview: boolean; row?: string }>({
  query,
  children,
  what = "this screen",
  shape = "tiles",
}: {
  query: BoundaryQuery<T>;
  children: (result: T) => React.ReactNode;
  /** What failed, for "Couldn't load {what}." */
  what?: string;
  shape?: LoadingShape;
}) {
  // ★ONLY WHEN THERE IS NOTHING TO SHOW: a refetch (or a next page) that fails leaves the loaded data on screen.
  if (query.isError && !query.data) {
    return <ErrorState what={what} reason="Your numbers are fine. We just couldn't fetch them." onRetry={() => void query.refetch()} />;
  }
  if (!query.data) return <LoadingState shape={shape} label="Loading" />;
  return (
    <div className="grid gap-4">
      {query.data.preview ? <PreviewBanner row={query.data.row} /> : null}
      {children(query.data)}
    </div>
  );
}
