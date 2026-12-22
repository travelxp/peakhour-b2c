"use client";

import { Suspense } from "react";
import { ChannelOverviewPage } from "@/components/content/channel-overview-page";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { LearnVoiceButton } from "./_components/learn-voice-button";
import { PageSwitcher } from "./_components/page-switcher";
import { useLinkedInIdentity } from "./_components/composer-identity";

/** LinkedIn (Content > Channels): the shared channel page, with LinkedIn's own settings: which Page replies go out as, and "Learn your voice again". */
export default function LinkedInPage() {
  return (
    <>
      <Suspense fallback={null}>
        <OAuthConnectResult />
      </Suspense>
      <ChannelOverviewPage channel="linkedin" settings={<LinkedInSettings />} />
    </>
  );
}

function LinkedInSettings() {
  const identity = useLinkedInIdentity();
  const pages = identity.data?.pages ?? [];
  return (
    <>
      {pages.length > 1 ? (
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">
            <b className="block font-medium">Replies and boosts are about</b>
            <span className="block text-xs text-muted-foreground">You manage {pages.length} Pages. This decides which Page Comments and Growth answer as, so a reply never goes out as the wrong Page.</span>
          </span>
          <PageSwitcher identity={identity.data} />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
        <span className="min-w-0 flex-1">
          <b className="block font-medium">Your voice</b>
          <span className="block text-xs text-muted-foreground">Reads your published posts again and writes a new voice card. Every LinkedIn draft uses it.</span>
        </span>
        <LearnVoiceButton />
      </div>
    </>
  );
}
