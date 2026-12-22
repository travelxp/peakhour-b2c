"use client";

import { ChannelPreview, type PreviewMedia } from "@/components/content/channel-preview";
import { mimeOfUrl, timeToUtc, versionWords, type PageVersion } from "@/lib/content-create-versions";
import { whenLabel } from "@/lib/content-needs-ok";
import { useOptionalAuth } from "@/providers/auth-provider";
import type { Session } from "./use-create-session";

/**
 * The version as its channel will show it, from the shared channel preview (the one Needs your OK uses): the account it goes out from, the planned time on the team clock,
 * the words, hashtags, first comment, the link card and the real pictures and video. Nothing here can be typed in; Edit is the other half.
 */
export function VersionPreview({ s, v }: { s: Session; v: PageVersion }) {
  const auth = useOptionalAuth();
  const business = auth?.business?.name?.trim() || "Your business";
  // LinkedIn goes out as the chosen Page (or the person); every other app as the business's account
  const li = v.platform === "linkedin" ? s.linkedin.options.find((o) => o.value === s.linkedin.active) : undefined;
  // ★the words and tags are built by the SAME function the commit uses (`versionWords`), so the preview shows exactly what is sent. A post is never cut into parts here: the parts are the merchant's own.
  const words = versionWords(v.platform, { text: v.original ? s.text : v.text, thread: v.thread, hashtags: v.hashtags });
  const media: PreviewMedia[] = v.mediaUrls.map((url) => ({ url, kind: mimeOfUrl(url).startsWith("video") ? "video" : "image", alt: null }));
  const when = whenLabel(timeToUtc(v.time, s.zone.id), s.zone.id);
  return (
    <div data-slot="version-preview">
      <ChannelPreview
        channel={v.platform}
        accountName={li?.label ?? business}
        whenLabel={when}
        text={words.text}
        parts={words.parts ?? [words.text]}
        firstComment={v.firstComment}
        // no link card: a Create post never carries a link of its own (the payload has none), and the app draws its own card from an address in the words
        media={media}
        fold
      />
    </div>
  );
}
