"use client";

import { toast } from "sonner";
import { CREATE_ORDER, asComposeChannel, isLocked, versionName } from "@/lib/content-create-versions";
import type { Session } from "./use-create-session";

/**
 * "Write for" on the original's tab: the channel the post is written for, any channel Create can post to that is connected (one connection rule, `s.connected`). Switching keeps the words and
 * checks them again for the new channel (length, links, a photo). A channel that already has a version in this post is greyed out and says so; a sent original cannot change channel.
 */
export function WriteFor({ s }: { s: Session }) {
  const o = s.original;
  if (!o) return null;
  const locked = isLocked(o.state);
  const taken = new Set(s.versions.map((v) => v.platform));
  // every connected channel, and the original's own even when it is no longer connected (so the box never shows a channel it is not on)
  const options = CREATE_ORDER.filter((c) => c === o.platform || s.connected.includes(c));
  const busy = s.busy !== "idle" || s.viewerNote !== null;
  const hint = locked ? "A sent post cannot change channel." : s.versions.length > 0 ? "Channels that already have a version are greyed out." : "Change it any time. Your words stay and are checked for the new channel.";
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="write-for" className="font-medium">Write for</label>
      <select
        id="write-for"
        value={o.platform}
        disabled={locked || busy || options.length < 2}
        onChange={(e) => {
          const c = asComposeChannel(e.target.value);
          if (!c || c === o.platform) return;
          const notes = s.problems({ ...o, platform: c }).length;
          s.setOriginalChannel(c);
          toast.info(s.text.trim() ? `Kept your words for ${versionName(c)}. ${notes > 0 ? `${notes} ${notes === 1 ? "note" : "notes"} to check.` : "They fit."}` : `Writing for ${versionName(c)}.`);
        }}
        className="h-9 rounded-md border bg-background px-2"
      >
        {options.map((c) => {
          const used = c !== o.platform && taken.has(c);
          return <option key={c} value={c} disabled={used}>{versionName(c)}{used ? " · has a version" : ""}</option>;
        })}
      </select>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </div>
  );
}
