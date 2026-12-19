"use client";

import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ChannelPreview } from "@/components/content/channel-preview";
import type { NeedsOkChannel, NeedsOkRow } from "@/hooks/use-needs-ok";
import { effectiveAt, whenLabel } from "@/lib/content-needs-ok";
import { PreviewSide } from "./preview-side";

const TAB = "inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-2.5 py-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[selected]:border-primary data-[selected]:font-semibold data-[selected]:text-foreground";

/** "Exactly what goes out": a tab per channel, each with its preview, attached media and checks. Its own file: it sits below the fold, so the detail loads it on demand. */
export default function PreviewSection({ row, current, onTab, zone, now, accountName }: { row: NeedsOkRow; current: NeedsOkChannel; onTab: (channel: string) => void; zone: string; now: Date; accountName: string }) {
  return (
      <section className="flex flex-col gap-2" aria-label="Exactly what goes out">
        <h3 className="text-[0.8125rem] font-semibold">Exactly what goes out</h3>
        <Tabs value={current.channel} onValueChange={(v) => onTab(String(v))}>
          <TabsList aria-label="Preview by channel" className="flex gap-0.5 overflow-x-auto border-b">
            {row.channels.map((c) => (
              <TabsTab key={c.channel} value={c.channel} className={TAB}>
                <ChannelLogo channel={c.channel} size={14} showName />
                {c.chosen ? null : <span className="text-micro font-normal text-muted-foreground">· not posting</span>}
              </TabsTab>
            ))}
          </TabsList>
          {row.channels.map((c) => (
            <TabsPanel key={c.channel} value={c.channel} className="pt-3">
              {c.channel === current.channel ? (
                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
                  <ChannelPreview
                    channel={c.channel}
                    accountName={accountName}
                    whenLabel={whenLabel(effectiveAt(c, now) ?? c.at, zone, now)}
                    text={c.text}
                    hook={c.hook}
                    hashtags={c.hashtags}
                    firstComment={c.firstComment}
                    link={c.link}
                    media={c.media}
                  />
                  <PreviewSide c={c} />
                </div>
              ) : null}
            </TabsPanel>
          ))}
        </Tabs>
      </section>
  );
}
