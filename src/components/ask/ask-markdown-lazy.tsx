"use client";

import { lazy, Suspense } from "react";

const AskMarkdown = lazy(() => import("./ask-markdown"));

/** The answer text while the markdown renderer loads (and the whole text if it ever fails to): plain, in the same box, so nothing jumps. */
export function AskText({ text, className }: { text: string; className?: string }) {
  return (
    <Suspense fallback={<div className={className}><span className="whitespace-pre-wrap">{text}</span></div>}>
      <AskMarkdown text={text} className={className} />
    </Suspense>
  );
}
