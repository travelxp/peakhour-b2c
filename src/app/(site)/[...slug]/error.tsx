"use client";

import { useEffect } from "react";
import { ErrorFallback } from "@/components/molecules/error-fallback";

/**
 * A CMS page that could not be read (`lib/marketing-pages` throws on a failed
 * read, 2026-12-31). ★The error is not passed to the fallback: it would print the
 * message, and a visitor gets words about the page, not about our server.
 *
 * ★NO `loading.tsx` OR `<Suspense>` MAY SIT ABOVE THIS PAGE (in this folder, in
 * `(site)`, or in the site layout). With one, Next sends the shell and its 200
 * before the read has failed, and a search engine indexes the fallback as the
 * page. Without one the failed read answers 500, which is retried.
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
