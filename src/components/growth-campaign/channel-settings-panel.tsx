"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@ui-sdk/react/button";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { useChannelSettingsSpec } from "@/hooks/use-channel-settings-spec";
import { FLAG_WORDS, SETTINGS_CHANNEL_ORDER, groupedRows, type ChannelSpec, type SettingRow, type SettingValue, type SettingsChannelKey } from "@/lib/channel-settings-spec";
import { rowBlockedReason, rowForGoal } from "@/lib/meta-goal-rules";
import { ownValue, settingValue } from "@/lib/channel-setting-values";
import { activeChannels, type CampaignPlan } from "@/lib/api/campaign-plan";
import { placesLimits } from "@/lib/places-limits";
import { cn } from "@/lib/utils";
import { SettingEditor, controlName } from "./setting-editors";
import { XBudgetHint } from "./x-budget-hint";
import { SMALL_BTN_CLS } from "./setting-editors/parts";
import { SpecChecked } from "./spec-checked";

const TAB_CLS = "inline-flex items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[selected]:border-primary data-[selected]:text-foreground";

function FlagPills({ row }: { row: SettingRow }) {
  // "Check" was a note to the builders (confirm against the docs); a merchant is never shown it.
  return <>{row.flags.filter((f) => f !== "check").map((f) => <StatusPill key={f} tone={FLAG_WORDS[f].tone}>{FLAG_WORDS[f].text}</StatusPill>)}</>;
}

function SettingLine({ row: given, channel, plan, money, onSetting }: { row: SettingRow; channel: SettingsChannelKey; plan: CampaignPlan; money: (n: number) => string; onSetting: (channel: SettingsChannelKey, key: string, value: SettingValue | undefined) => void }) {
  const params = useSearchParams();
  const ref = React.useRef<HTMLDivElement>(null);
  const target = params?.get("setting") === given.key && params?.get("tab") === channel;
  const [open, setOpen] = React.useState(target);
  // A Fix link from the Started page names this row: it opens its editor and scrolls to it.
  React.useEffect(() => { if (target) ref.current?.scrollIntoView?.({ block: "center" }); }, [target]);
  // The plan's goal decides what Instagram and Facebook can do: a row the goal cannot use says why, and an option it cannot use is not listed.
  const row = rowForGoal(channel, given, plan.brief.goal);
  const blocked = rowBlockedReason(channel, row.key, plan.brief.goal, channel === "meta" && !!plan.channelSettings.meta?.boost_post);
  const own = ownValue(plan, channel, row);
  // A row with a link (Tracking, Audiences) keeps the link beside Change: it is still a setting the plan sends.
  const editable = row.availability === "editable" && !blocked;
  return (
    <div ref={ref} data-setting-key={row.key} className={cn("grid gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_auto]", target && "bg-brand-soft/60")}>
      <span className="text-muted-foreground">{row.label}</span>
      <span className="min-w-0 space-y-1">
        <b className="block font-medium">{settingValue(plan, channel, row, money)}</b>
        {channel === "x" && row.key === "budget" && <XBudgetHint plan={plan} />}
        {row.availability !== "editable" && <SettingEditor row={row} channel={channel} value={undefined} onChange={() => undefined} />}
        {blocked && <span className="block text-muted-foreground">{blocked}</span>}
        {/* A blocked row that still holds a value (saved before the goal or the post changed) cannot be edited, but it can be given back to the plan, or it would stay and be refused at Start. */}
        {blocked && own !== undefined && <Button aria-label={controlName(channel, row, "reset")} className={SMALL_BTN_CLS} onClick={() => onSetting(channel, row.key, undefined)}>Go back to the plan&rsquo;s own</Button>}
        {row.availability === "editable" && row.also && !open && !blocked && <span className="block text-muted-foreground">Also: {row.also}</span>}
        {open && editable && (
          <span className="block space-y-2 pt-1">
            <SettingEditor row={row} channel={channel} value={own} currency={plan.currency} places={row.type === "locations" ? placesLimits(plan, channel) : undefined} onChange={(v) => onSetting(channel, row.key, v)} onClear={() => onSetting(channel, row.key, undefined)} />
            <span className="flex gap-2">
              <Button aria-label={controlName(channel, row, "done")} className={SMALL_BTN_CLS} onClick={() => setOpen(false)}>Done</Button>
              {own !== undefined && <Button aria-label={controlName(channel, row, "reset")} className={SMALL_BTN_CLS} onClick={() => onSetting(channel, row.key, undefined)}>Go back to the plan&rsquo;s own</Button>}
            </span>
          </span>
        )}
      </span>
      <span className="flex flex-wrap items-start gap-1.5 sm:justify-end">
        <FlagPills row={row} />
        {row.link && <Button render={<Link href={row.link.href} />} className={SMALL_BTN_CLS}>{row.link.label}</Button>}
        {editable && !open && <Button aria-label={controlName(channel, row, "change")} className={SMALL_BTN_CLS} onClick={() => setOpen(true)}>Change</Button>}
      </span>
    </div>
  );
}

function ChannelPane({ spec, plan, money, onSetting, status }: { spec: ChannelSpec; plan: CampaignPlan; money: (n: number) => string; onSetting: (channel: SettingsChannelKey, key: string, value: SettingValue | undefined) => void; status: string }) {
  return (
    <div className="space-y-4 pt-3">
      <div className="flex items-center gap-2 text-sm">
        <ChannelLogoStack channels={spec.logos} />
        <b>{spec.label}</b>
        <span className="text-muted-foreground">· {status}</span>
      </div>
      <SpecChecked spec={spec} />
      {groupedRows(spec).map((g) => (
        <div key={g.title} className="space-y-1">
          <h3 className="font-display text-sm font-semibold">{g.title}</h3>
          <div className="divide-y rounded-lg border">
            {g.rows.map((r) => <SettingLine key={r.key} row={r} channel={spec.key} plan={plan} money={money} onSetting={onSetting} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Every channel setting, one tab per channel. The rows, their types and their words come from the api (`GET /v1/growth/plans/settings-spec`); an editable
 * row opens its type's editor (setting-editors/index.tsx) and writes `plan.channelSettings`. A read-only or not-offered row shows why instead.
 */
export function ChannelSettingsPanel({ plan, money, onSetting }: { plan: CampaignPlan; money: (n: number) => string; onSetting: (channel: SettingsChannelKey, key: string, value: SettingValue | undefined) => void }) {
  const params = useSearchParams();
  const { spec, isPending, isError, refetch } = useChannelSettingsSpec();
  const asked = params?.get("tab");
  const [current, setCurrent] = React.useState<SettingsChannelKey>((SETTINGS_CHANNEL_ORDER as readonly string[]).includes(asked ?? "") ? (asked as SettingsChannelKey) : "meta");
  const on = new Set(activeChannels(plan));
  const channels = SETTINGS_CHANNEL_ORDER.filter((k) => spec[k]);
  return (
    <details id="plan-settings" open className="scroll-mt-20 rounded-lg border bg-card">
      <summary className="cursor-pointer px-4 py-3 text-base font-semibold">
        Every channel setting <span className="text-sm font-normal text-muted-foreground">· every setting the channel offers is listed here</span>
      </summary>
      <div className="space-y-2 border-t px-4 pb-4">
        <p className="pt-3 text-sm text-muted-foreground">
          One tab per channel, grouped the way the channel groups its settings. <StatusPill tone="lock">Locked after start</StatusPill> the channel will not allow a change once it runs · <StatusPill tone="learn">Restarts learning</StatusPill> the channel re-optimises for about a week.
        </p>
        {isPending && <LoadingState shape="list" label="Loading the settings" />}
        {isError && <ErrorState what="the channel settings" onRetry={refetch} />}
        {channels.length > 0 && (
          <Tabs value={spec[current] ? current : channels[0]} onValueChange={(v) => setCurrent(v as SettingsChannelKey)}>
            {/* ★STICKY (owner 2026-12-04): the channel tabs stay under the page header while a long channel scrolls. */}
            <TabsList aria-label="Channel" data-sticky="channel-tabs" className="sticky top-12 z-10 flex flex-wrap gap-1 border-b bg-card">
              {channels.map((k) => {
                const s = spec[k]!;
                return (
                  <TabsTab key={k} value={k} className={TAB_CLS}>
                    <ChannelLogoStack channels={s.logos} size={14} />
                    {s.label}
                    <span className="text-micro text-muted-foreground">{!s.available ? "not yet" : on.has(k) ? "on" : "off"}</span>
                  </TabsTab>
                );
              })}
            </TabsList>
            {channels.map((k) => {
              const s = spec[k]!;
              const status = !s.available ? (s.unavailableReason ?? "Not in Peakhour yet") + " · the settings it will have" : on.has(k) ? "On in this plan" : "Off in this plan · the settings it gets if you turn it on";
              return <TabsPanel key={k} value={k}><ChannelPane spec={s} plan={plan} money={money} onSetting={onSetting} status={status} /></TabsPanel>;
            })}
          </Tabs>
        )}
      </div>
    </details>
  );
}
