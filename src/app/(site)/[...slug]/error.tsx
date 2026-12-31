"use client";

import { useEffect } from "react";
import { ErrorFallback } from "@/components/molecules/error-fallback";

/**
 * A CMS page that could not be read (`lib/marketing-pages` throws on a failed
 * read, 2026-12-31). ★The error is not passed to the fallback: it would print the
 * message, and a visitor gets words about the page, not about our server.
 */
export default function CmsPageError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("[app/cms-page-error]", error);
  }, [error]);

  return (
    <div className="container mx-auto p-6 md:p-10">
      <ErrorFallback title="This page didn’t load" description="Please reload the page in a moment." />
    </div>
  );
}
