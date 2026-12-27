"use client";

import Link from "next/link";
import { CONNECT_A_CHANNEL } from "@/lib/content-nav";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { CREATE_ORDER, versionName } from "@/lib/content-create-versions";
import { formatWall } from "@/lib/zoned-time";
import type { ChannelKey } from "@/lib/channel-connection";
import type { Session } from "./use-create-session";

const WORD = { draft: "Not scheduled", scheduled: "Scheduled", published: "Published", failed: "Did not go out" } as const;

/**
 * The short "Where and when" card: a line per version with its time (the time is changed on the version's own tab), the channels that have no version with Add (or Add anyway
 * when the fit says skip).
 */
export function WhereCard({ s, onAdd, onOpen }: { s: Session; onAdd: (channel: string) => void; onOpen: (platform: string) => void }) {
  const has = new Set(s.all.map((v) => v.platform));
  // Two different questions, two different lists. "Not in this post" is about THIS post: the channel is connected and has no version yet. A channel that cannot be posted to
  // is a fact about the connection, said in the connection's words (`CONNECTION_WORDS`, the same on every page), with the way to fix it.
  const missing = CREATE_ORDER.filter((c) => s.connected.includes(c) && !has.has(c));
  const cannot = CREATE_ORDER.filter((c) => !s.connected.includes(c)).map((c) => s.connections?.[c as ChannelKey]).filter((x): x is NonNullable<typeof x> => !!x);
  return (
    <aside aria-label="Where and when" className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-display text-base font-semibold">Where and when</h2>
      {s.all.length === 0 && <p className="text-sm text-muted-foreground">Write the post and the channel it goes to shows here.</p>}
      <ul className="space-y-2">
        {s.all.map((v) => (
          <li key={v.platform} className="flex items-center gap-2 text-sm">
            <ChannelLogo channel={v.platform} size={16} />
            <button type="button" onClick={() => onOpen(v.platform)} className="min-w-0 flex-1 text-left hover:underline">
              <span className="block font-medium">{versionName(v.platform)}</span>
              <span className="block text-xs text-muted-foreground">
                {v.state === "draft" ? (v.time ? (formatWall(v.time, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) ?? WORD.draft) : WORD.draft) : WORD[v.state]}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {missing.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Connected, not in this post</p>
          <ul className="space-y-1.5">
            {missing.map((c) => {
              const row = s.fit.rows.find((r) => r.channel === c);
              const skip = row?.band === "grey";
              return (
                <li key={c} className="flex items-center gap-2 text-sm">
                  <ChannelLogo channel={c} size={16} />
                  <span className="min-w-0 flex-1">{versionName(c)}</span>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => onAdd(c)} aria-label={`${skip ? "Add anyway" : "Add"} ${versionName(c)}`}>
                    {skip ? "Add anyway" : "Add"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {cannot.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Cannot post here yet</p>
          <ul className="space-y-1.5">
            {cannot.map((c) => (
              <li key={c.channel} className="flex items-center gap-2 text-sm">
                <ChannelLogo channel={c.channel} size={16} />
                <span className="min-w-0 flex-1">{versionName(c.channel)}<span className="block text-xs text-muted-foreground">{c.words}</span></span>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" asChild><Link href={CONNECT_A_CHANNEL}>Open Connected accounts</Link></Button>
        </div>
      )}
    </aside>
  );
}
