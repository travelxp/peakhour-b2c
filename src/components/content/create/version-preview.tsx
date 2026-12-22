"use client";

import { ChannelPreview, type PreviewMedia } from "@/components/content/channel-preview";
import { mimeOfUrl, timeToUtc, type PageVersion } from "@/lib/content-create-versions";
import { whenLabel } from "@/lib/content-needs-ok";
import { useOptionalAuth } from "@/providers/auth-provider";
import type { Session } from "./use-create-session";

const URL_IN_TEXT = /https?:\/\/[^\s)]+/i;

/** The first address in the words, as the card an app draws under it (the domain; the page's own title is not known here). */
function linkOf(text: string): { url: string; domain: string; title: string | null } | null {
  const m = URL_IN_TEXT.exec(text);
  if (!m) return null;
  try {
    const u = new URL(m[0]);
    return { url: u.href, domain: u.hostname.replace(/^www\./, ""), title: null };
  } catch {
    return null;
  }
}

/**
 * The version as its channel will show it, from the shared channel preview (the one Needs your OK uses): the account it goes out from, the planned time on the team clock,
 * the words, hashtags, first comment, the link card and the real pictures and video. Nothing here can be typed in; Edit is the other half.
 */
export function VersionPreview({ s, v }: { s: Session; v: PageVersion }) {
  const auth = useOptionalAuth();
  const business = auth?.business?.name?.trim() || "Your business";
  // LinkedIn goes out as the chosen Page (or the person); every other app as the business's account
  const li = v.platform === "linkedin" ? s.linkedin.options.find((o) => o.value === s.linkedin.active) : undefined;
  const text = v.original ? s.text : v.text;
  const thread = v.platform === "x" && v.thread ? v.thread.filter((t) => t.trim()) : [];
  const media: PreviewMedia[] = v.mediaUrls.map((url) => ({ url, kind: mimeOfUrl(url).startsWith("video") ? "video" : "image", alt: null }));
  const when = whenLabel(timeToUtc(v.time, s.zone.id), s.zone.id);
  return (
    <div data-slot="version-preview">
      <ChannelPreview
        channel={v.platform}
        accountName={li?.label ?? business}
        whenLabel={when}
        text={text}
        parts={thread.length > 0 ? [text, ...thread] : undefined}
        hashtags={v.hashtags}
        firstComment={v.firstComment}
        link={linkOf(text)}
        media={media}
      />
    </div>
  );
}
