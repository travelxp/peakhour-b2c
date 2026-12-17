"use client";

import { Suspense, useEffect, useState } from "react";
import { ChannelOverviewPage } from "@/components/content/channel-overview-page";
import { XPostingCard } from "@/components/integrations/x-posting-card";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { MentionsList } from "./_components/mentions-list";

const MENTIONS_ID = "x-mentions";

/**
 * X (Content > Channels): the shared channel page. Writing is Create's X version. The link price and the links switch stay here, in X's settings.
 *
 * ★MENTIONS STAY ON THIS PAGE FOR NOW. Content > Comments cannot send an X reply yet, so the Mentions list and its reply drawer are a closed block here and
 * the waiting line opens it. Follow-up: when Comments can reply on X, move the list into the X filter there and delete this block.
 */
export default function XPage() {
  return (
    <>
      <Suspense fallback={null}>
        <OAuthConnectResult />
      </Suspense>
      <ChannelOverviewPage channel="x" settings={<XPostingCard />} extra={<Mentions />} commentsLink={{ label: "Mentions on X", href: `#${MENTIONS_ID}` }} />
    </>
  );
}

function Mentions() {
  const [open, setOpen] = useState(false);
  // The waiting line's link (#x-mentions) opens the block, on arrival and each time it is followed.
  useEffect(() => {
    const follow = () => {
      if (window.location.hash === `#${MENTIONS_ID}`) setOpen(true);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  return (
    <details id={MENTIONS_ID} open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="rounded-lg border bg-card">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">Mentions on X</summary>
      <div className="border-t p-4">{open ? <MentionsList /> : null}</div>
    </details>
  );
}
