"use client";

import * as React from "react";
import { DateInput } from "@ui-sdk/react/date-input";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { NumberInput, NumberInputControl } from "@ui-sdk/react/number-input";
import { LINKEDIN_BID_MODES, isLinkedInBidding, type BiddingChoice, type CampaignChanges, type LinkedInBidding } from "@/lib/campaign-edit";
import type { SettingBounds, SettingOption, SettingsChannelKey } from "@/lib/channel-settings-spec";
import { AGENT_CHANNEL, ChoiceSelect, INPUT_CLS } from "./setting-editors/parts";

const NUM_CLS = "h-8 w-28 rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring";
const DATE_CLS = "inline-flex h-8 items-center gap-0.5 rounded-md border bg-background px-2 text-sm focus-within:ring-2 focus-within:ring-ring";

const FIELD_NAME: Record<keyof CampaignChanges, string> = { name: "campaign name", dailyBudget: "daily budget", lifetimeBudget: "total budget", endDate: "end date", startDate: "start date", countries: "countries", ageMin: "youngest age", ageMax: "oldest age", network: "networks", bidding: "bidding" };

/** A live field's control name: `<channel> <field>`, e.g. "Google daily budget". */
export const liveName = (channel: SettingsChannelKey, f: keyof CampaignChanges) => `${AGENT_CHANNEL[channel]} ${FIELD_NAME[f]}`;

/** The editor for one field a running campaign lets Peakhour change. Built from ui-sdk parts; every control is named by its channel and field. */
export function LiveFieldEditor({ channel, field, value, onChange, clearableEnd, options, bounds }: { options?: SettingOption[]; /** The spec row's bounds, passed through to numeric fields (age: whole numbers, 13 to 65). */ bounds?: SettingBounds; channel: SettingsChannelKey; field: keyof CampaignChanges; value: unknown; onChange: (v: unknown) => void; clearableEnd?: boolean }) {
  const name = liveName(channel, field);
  if (field === "name") {
    return <Field className="grid gap-1"><FieldLabel className="sr-only">{name}</FieldLabel><Input value={(value as string | undefined) ?? ""} className={INPUT_CLS} onValueChange={(v) => onChange(v)} /></Field>;
  }
  if (field === "startDate" || field === "endDate") {
    return (
      <Field className="grid gap-1">
        <FieldLabel className="sr-only">{name}</FieldLabel>
        <DateInput value={(value as string | null | undefined) ?? null} className={DATE_CLS} onValueChange={(v) => onChange(typeof v === "string" && v ? v : field === "endDate" && clearableEnd ? null : undefined)} />
      </Field>
    );
  }
  if (field === "network") {
    // The options are the spec row's own (never a list here). Search stays on: it is added back if a change drops it.
    const on = Array.isArray(value) ? (value as string[]) : ["search"];
    return <ChoiceSelect multiple label={name} items={options ?? []} value={on} onChange={(v) => onChange(v.includes("search") ? v : ["search", ...v])} />;
  }
  if (field === "bidding") {
    if (channel === "linkedin") {
      const l = isLinkedInBidding(value) ? value : undefined;
      if (!l) return <span className="text-muted-foreground">LinkedIn has not reported this campaign&rsquo;s bidding, so it is changed in LinkedIn Campaign Manager.</span>;
      return (
        <span className="flex flex-wrap items-start gap-2">
          <ChoiceSelect label={`${AGENT_CHANNEL[channel]} bidding mode`} items={options && options.length > 0 ? options : LINKEDIN_BID_MODES} value={l.mode}
            onChange={(v) => onChange({ mode: v as LinkedInBidding["mode"], ...(v !== "MAXIMUM_DELIVERY" && l.amount !== undefined ? { amount: l.amount } : {}) })} />
          {l.mode !== "MAXIMUM_DELIVERY" && (
            <Field className="grid gap-1">
              <FieldLabel className="sr-only">{`${AGENT_CHANNEL[channel]} bid amount`}</FieldLabel>
              <NumberInput value={l.amount ?? null} min={0.01} onValueChange={(v) => onChange({ mode: l.mode, ...(typeof v === "number" ? { amount: v } : {}) })}><NumberInputControl className={NUM_CLS} /></NumberInput>
            </Field>
          )}
        </span>
      );
    }
    const b = value as BiddingChoice | undefined;
    if (!b) return <span className="text-muted-foreground">Google has not reported this campaign&rsquo;s bidding, so it is changed in Google Ads.</span>;
    return (
      <span className="flex flex-wrap items-start gap-2">
        <ChoiceSelect label={`${AGENT_CHANNEL[channel]} bidding strategy`} items={options ?? []} value={b.strategy}
          onChange={(v) => onChange({ ...b, strategy: v as BiddingChoice["strategy"], ...(v === "MAXIMIZE_CONVERSIONS" ? { target: undefined } : {}) })} />
        {b.strategy !== "MAXIMIZE_CONVERSIONS" && (
          <Field className="grid gap-1">
            <FieldLabel className="sr-only">{`${AGENT_CHANNEL[channel]} target value`}</FieldLabel>
            <NumberInput value={b.target ?? null} min={0} onValueChange={(v) => onChange({ ...b, target: typeof v === "number" ? v : undefined })}><NumberInputControl className={NUM_CLS} /></NumberInput>
          </Field>
        )}
      </span>
    );
  }
  if (field === "countries") {
    const list = (value as string[] | undefined) ?? [];
    return (
      <Field className="grid gap-1">
        <FieldLabel className="sr-only">{name}</FieldLabel>
        <Input value={list.join(", ")} placeholder="IN, GB" className={INPUT_CLS} onValueChange={(v) => onChange(v.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean))} />
      </Field>
    );
  }
  return (
    <Field className="grid gap-1">
      <FieldLabel className="sr-only">{name}</FieldLabel>
      <NumberInput value={typeof value === "number" ? value : null} min={bounds?.min ?? 0} max={bounds?.max} step={1} onValueChange={(v) => { if (typeof v !== "number") return onChange(undefined); if (bounds?.integer && !Number.isInteger(v)) return; if ((bounds?.min !== undefined && v < bounds.min) || (bounds?.max !== undefined && v > bounds.max)) return; onChange(v); }}><NumberInputControl className={NUM_CLS} /></NumberInput>
    </Field>
  );
}
