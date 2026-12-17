"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { channelName } from "@/lib/channel-catalogue";
import { CONTENT_NEEDS_OK } from "@/lib/content-nav";
import { CREATE_ORDER } from "@/lib/content-create-versions";
import type { Session } from "./use-create-session";

const WORD = { draft: "Not scheduled", scheduled: "Scheduled", published: "Published", failed: "Did not go out" } as const;

/**
 * The short "Where and when" card: a line per version with its time (the time is changed on the version's own tab), the channels that have no version with Add (or Add anyway
 * when the fit says skip), and the articles written for blogs, which are reviewed in Needs your OK.
 */
export function WhereCard({ s, onAdd, onOpen }: { s: Session; onAdd: (channel: string) => void; onOpen: (platform: string) => void }) {
  const has = new Set(s.all.map((v) => v.platform));
  const missing = CREATE_ORDER.filter((c) => s.connected.includes(c) && !has.has(c));
  return (
    <aside aria-label="Where and when" className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-display text-base font-semibold">Where and when</h2>
      {s.all.length === 0 && <p className="text-sm text-muted-foreground">Write the post and the channel it goes to shows here.</p>}
      <ul className="space-y-2">
        {s.all.map((v) => (
          <li key={v.platform} className="flex items-center gap-2 text-sm">
            <ChannelLogo channel={v.platform} size={16} />
            <button type="button" onClick={() => onOpen(v.platform)} className="min-w-0 flex-1 text-left hover:underline">
              <span className="block font-medium">{channelName(v.platform)}</span>
              <span className="block text-xs text-muted-foreground">
                {v.state === "draft" ? (v.time ? new Date(v.time).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : WORD.draft) : WORD[v.state]}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {missing.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Not added</p>
          <ul className="space-y-1.5">
            {missing.map((c) => {
              const row = s.fit.rows.find((r) => r.channel === c);
              const skip = row?.band === "grey";
              return (
                <li key={c} className="flex items-center gap-2 text-sm">
                  <ChannelLogo channel={c} size={16} />
                  <span className="min-w-0 flex-1">{channelName(c)}</span>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => onAdd(c)} aria-label={`${skip ? "Add anyway" : "Add"} ${channelName(c)}`}>
                    {skip ? "Add anyway" : "Add"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {s.articles.length > 0 && (
        <div className="space-y-1 border-t pt-3 text-sm">
          {s.articles.map((a) => (
            <p key={a.channel}>
              {channelName(a.channel)} article written. <Link href={CONTENT_NEEDS_OK} className="font-medium underline underline-offset-4">Review it in Needs your OK</Link>
            </p>
          ))}
        </div>
      )}
    </aside>
  );
}
