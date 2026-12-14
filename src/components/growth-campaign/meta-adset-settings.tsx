"use client";

import * as React from "react";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { StatusPill } from "@/components/console/status-pill";
import type { CampaignChanges } from "@/lib/campaign-edit";
import { cn } from "@/lib/utils";
import { LiveFieldEditor } from "./live-field-editors";
import { AD_SET_FIELD_LEGEND, adSetCurrent, adSetEditProblem, adSetFields, fieldWords, type AdSetEdits } from "./meta-adset-edit";
import { META_OUTSIDE_PEAKHOUR } from "./meta-insights";
import { SMALL_BTN_CLS } from "./setting-editors/parts";
import type { CampaignDetail, MetaAdSetRow } from "./use-campaign-detail";

/**
 * The Settings tab's "Ad set · <name>" sections of a running Instagram and Facebook campaign (RV-B4): each ad set's own budget, start, end, countries and ages. A change is held with
 * the page's other changes and goes out with its ONE "Review and save"; nothing here saves by itself. An ad set made outside Peakhour is listed read-only (the api refuses it).
 */
export function MetaAdSetSettings({ detail, edits, setEdits, money, extraRows }: { detail: CampaignDetail; edits: AdSetEdits; setEdits: React.Dispatch<React.SetStateAction<AdSetEdits>>; money: (n: number) => string; extraRows?: (adSet: { id: string; name: string }) => React.ReactNode }) {
  const sets = detail.adSets ?? [];
  if (sets.length === 0) return null;
  return (
    <div className="space-y-3" data-slot="meta-adset-settings">
      {sets.map((s) => <AdSetSection key={s.id} adSet={s} extraRows={extraRows} edits={edits[s.id] ?? {}} timezone={detail.timezone} money={money} onChange={(f, v) => setEdits((all) => ({ ...all, [s.id]: { ...(all[s.id] ?? {}), [f]: v as never } }))} onUndo={(fs) => setEdits((all) => { const next = { ...(all[s.id] ?? {}) }; for (const f of fs) delete next[f]; return { ...all, [s.id]: next }; })} />)}
    </div>
  );
}

function AdSetSection({ adSet, extraRows, edits, timezone, money, onChange, onUndo }: { extraRows?: (adSet: { id: string; name: string }) => React.ReactNode; adSet: MetaAdSetRow; edits: CampaignChanges; timezone?: string; money: (n: number) => string; onChange: (f: keyof CampaignChanges, v: unknown) => void; onUndo: (fields: Array<keyof CampaignChanges>) => void }) {
  const [open, setOpen] = React.useState<keyof CampaignChanges | null>(null);
  const cur = adSetCurrent(adSet);
  const fields = adSetFields(adSet);
  const problem = adSetEditProblem(edits, cur);
  const was = (f: keyof CampaignChanges) => cur[f as keyof typeof cur];
  const isChanged = (f: keyof CampaignChanges) => edits[f] !== undefined && JSON.stringify(edits[f]) !== JSON.stringify(was(f));
  return (
    <section aria-label={`Ad set ${adSet.name}`} className="space-y-1" data-ad-set-id={adSet.id}>
      <h3 className="flex flex-wrap items-center gap-2 font-display text-sm font-semibold">Ad set · {adSet.name}<StatusPill tone={adSet.status === "active" ? "ok" : "med"}>{adSet.status === "active" ? "Running" : adSet.status.charAt(0).toUpperCase() + adSet.status.slice(1)}</StatusPill></h3>
      {adSet.outside ? (
        <p className="rounded-lg border px-3 py-2.5 text-sm text-muted-foreground">{META_OUTSIDE_PEAKHOUR}</p>
      ) : (
        <div className="divide-y rounded-lg border">
          {fields.map((f) => {
            const editing = open === f;
            const changed = isChanged(f);
            return (
              <div key={f} className={cn("grid gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_auto]", changed && "bg-brand-soft/60")}>
                <span className="text-muted-foreground">{(AD_SET_FIELD_LEGEND[f] ?? String(f)).replace(/ \(.*$/, "")}</span>
                <span className="min-w-0 space-y-0.5">
                  <b className="block font-medium">{fieldWords(f, edits[f] !== undefined ? edits[f] : was(f), money)}</b>
                  {editing && (
                    <span className="flex flex-wrap items-start gap-2 pt-1">
                      <fieldset className="grid gap-1 border-0 p-0">
                        <legend className="sr-only">{`${AD_SET_FIELD_LEGEND[f] ?? String(f)} for ad set ${adSet.name}`}</legend>
                        <LiveFieldEditor channel="meta" field={f} bounds={f === "ageMin" || f === "ageMax" ? { min: 13, max: 65, integer: true } : undefined} value={edits[f] !== undefined ? edits[f] : was(f)} clearableEnd={false} onChange={(v) => onChange(f, v)} />
                      </fieldset>
                      <SdkButton aria-label={`Meta done with ${(AD_SET_FIELD_LEGEND[f] ?? String(f)).replace(/ \(.*$/, "").toLowerCase()} of ad set ${adSet.name}`} className={SMALL_BTN_CLS} onClick={() => setOpen(null)}>Done</SdkButton>
                    </span>
                  )}
                  {changed && <span className="block text-micro text-muted-foreground">Was {fieldWords(f, was(f), money)}</span>}
                </span>
                <span className="flex flex-wrap items-start gap-1.5 sm:justify-end">
                  {!editing && <SdkButton aria-label={`Meta change ${(AD_SET_FIELD_LEGEND[f] ?? String(f)).replace(/ \(.*$/, "").toLowerCase()} of ad set ${adSet.name}`} className={SMALL_BTN_CLS} onClick={() => setOpen(f)}>Change</SdkButton>}
                  {changed && <SdkButton aria-label={`Meta undo ${(AD_SET_FIELD_LEGEND[f] ?? String(f)).replace(/ \(.*$/, "").toLowerCase()} of ad set ${adSet.name}`} className="text-sm underline" onClick={() => onUndo([f])}>Undo</SdkButton>}
                </span>
              </div>
            );
          })}
          {extraRows?.({ id: adSet.id, name: adSet.name })}
        </div>
      )}
      {!adSet.outside && adSet.dailyBudget === undefined && adSet.lifetimeBudget === undefined && <p className="text-micro text-muted-foreground">This ad set has no budget of its own; its campaign holds it.</p>}
      {!adSet.outside && adSet.finerGeo && <p className="text-micro text-muted-foreground">This ad set targets specific cities or regions. Change where it runs in Meta Ads Manager; you can still change the ages here.</p>}
      {!adSet.outside && <p className="text-micro text-muted-foreground">Days are in your ad account&rsquo;s time zone{timezone ? ` (${timezone})` : ""}. Raising a budget is checked against your weekly spending limit; lowering it never is.</p>}
      {problem && Object.keys(edits).length > 0 && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    </section>
  );
}
