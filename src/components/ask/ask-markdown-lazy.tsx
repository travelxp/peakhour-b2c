"use client";

import { lazy, Suspense } from "react";

const loadMarkdown = () => import("./ask-markdown");
const AskMarkdown = lazy(loadMarkdown);
// Started as soon as the Ask code is, in parallel with the page, so the renderer is usually there before the first answer streams in (the fallback below is the same text, unformatted).
if (typeof window !== "undefined") void loadMarkdown().catch(() => undefined);

/** The answer text while the markdown renderer loads (and the whole text if it ever fails to): plain, in the same box, so nothing jumps. */
export function AskText({ text, className }: { text: string; className?: string }) {
  return (
    <Suspense fallback={<div className={className}><span className="whitespace-pre-wrap">{text}</span></div>}>
      <AskMarkdown text={text} className={className} />
    </Suspense>
  );
}
