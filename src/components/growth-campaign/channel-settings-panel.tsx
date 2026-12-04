"use client";

import * as React from "react";
import Link from "next/link";
import { TabsStrip } from "@/components/console/tabs-strip";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSearchParams } from "next/navigation";
import { CHANNEL_SETTINGS_SPEC, FLAG_WORDS, SETTINGS_CHANNEL_ORDER, type ChannelSettingsSpec, type SettingRow, type SettingsChannelKey } from "@/lib/channel-settings-spec";
import { overrideKey, settingValue } from "@/lib/channel-setting-values";
import { activeChannels, type CampaignPlan } from "@/lib/api/campaign-plan";

function FlagPills({ row }: { row: SettingRow }) {
  return (
    <>
      {row.flags?.map((f) => (
        <StatusPill key={f} tone={FLAG_WORDS[f].tone}>{FLAG_WORDS[f].text}</StatusPill>
      ))}
    </>
  );
}

function ChannelPane({ spec, plan, money, onOverride, status }: { spec: ChannelSettingsSpec; plan: CampaignPlan; money: (n: number) => string; onOverride: (key: string, value: string) => void; status: string }) {
  const [editing, setEditing] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  return (
    <div role="tabpanel" aria-label={`${spec.label} settings`} className="space-y-4 pt-3">
      <div className="flex items-center gap-2 text-sm">
        <ChannelLogoStack channels={spec.logos} />
        <b>{spec.label}</b>
        <span className="text-muted-foreground">· {status}</span>
      </div>
      {spec.groups.map((g) => (
        <div key={g.title} className="space-y-1">
          <h3 className="font-display text-sm font-semibold">{g.title}</h3>
          <div className="divide-y rounded-lg border">
            {g.rows.map((r) => {
              const k = overrideKey(spec.key, r.key);
              const open = editing === k;
              const offered = r.availability === "editable";
              return (
                <div key={r.key} className="grid gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
                  <span className="text-muted-foreground">{r.label}</span>
                  <span className="min-w-0 space-y-0.5">
                    <b className="block font-medium">{settingValue(plan, spec.key, r, money)}</b>
                    {r.reason && <span className="block text-muted-foreground">{r.reason}</span>}
                    {r.also && !r.reason && <span className="block text-muted-foreground">Also: {r.also}</span>}
                    {open && (
                      <span className="flex gap-2 pt-1">
                        <Input aria-label={`New value for ${r.label}`} value={draft} onChange={(e) => setDraft(e.target.value)} className="h-8" />
                        <Button size="sm" onClick={() => { onOverride(k, draft); setEditing(null); }}>Done</Button>
                        <Button size="sm" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                      </span>
                    )}
                  </span>
                  <span className="flex flex-wrap items-start gap-1.5 sm:justify-end">
                    <FlagPills row={r} />
                    {r.link && (
                      <Button asChild size="sm" variant="outline"><Link href={r.link.href}>{r.link.label}</Link></Button>
                    )}
                    {offered && !r.flags?.includes("locked") && !r.link && !open && (
                      <Button size="sm" variant="outline" onClick={() => { setDraft(plan.overrides[k] ?? ""); setEditing(k); }}>Change</Button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Every channel setting, one tab per channel (the prototype's `.chtabs`). Each channel's list comes from `channel-settings-spec`;
 * a channel off in this plan, or not in Peakhour yet, is listed too. The tab bar stays at the top while the section scrolls.
 */
export function ChannelSettingsPanel({ plan, money, onOverride }: { plan: CampaignPlan; money: (n: number) => string; onOverride: (key: string, value: string) => void }) {
  const params = useSearchParams();
  const on = new Set(activeChannels(plan));
  const tabs = SETTINGS_CHANNEL_ORDER.map((k) => {
    const spec = CHANNEL_SETTINGS_SPEC[k];
    return { key: k, label: spec.label, icon: <ChannelLogoStack channels={spec.logos} size={14} />, count: !spec.available ? "not yet" : on.has(k) ? "on" : "off" };
  });
  const asked = params?.get("tab");
  const current: SettingsChannelKey = (SETTINGS_CHANNEL_ORDER as readonly string[]).includes(asked ?? "") ? (asked as SettingsChannelKey) : "meta";
  const spec = CHANNEL_SETTINGS_SPEC[current];
  const status = !spec.available ? "Not in Peakhour yet · the settings it will have" : on.has(current) ? "On in this plan" : "Off in this plan · the settings it gets if you turn it on";
  return (
    <details open className="rounded-lg border bg-card">
      <summary className="cursor-pointer px-4 py-3 text-base font-semibold">
        Every channel setting <span className="text-sm font-normal text-muted-foreground">· every setting the channel offers can be changed here</span>
      </summary>
      <div className="space-y-2 border-t px-4 pb-4">
        <p className="pt-3 text-sm text-muted-foreground">
          One tab per channel, grouped the way the channel groups its settings. <StatusPill tone="lock">Locked after start</StatusPill> the channel will not allow a change once it runs · <StatusPill tone="learn">Restarts learning</StatusPill> the channel re-optimises for about a week · <StatusPill tone="high">Check</StatusPill> confirm against the channel&rsquo;s docs before building.
        </p>
        <TabsStrip label="Channel" pinnedTitle="Channel settings" tabs={tabs} />
        <ChannelPane spec={spec} plan={plan} money={money} onOverride={onOverride} status={status} />
      </div>
    </details>
  );
}
