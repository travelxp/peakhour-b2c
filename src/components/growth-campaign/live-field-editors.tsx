"use client";

import * as React from "react";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { DateInput } from "@ui-sdk/react/date-input";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { NumberInput, NumberInputControl } from "@ui-sdk/react/number-input";
import { CheckIcon } from "lucide-react";
import { BIDDING_WORDS } from "@/lib/api/campaign-edit";
import type { BiddingChoice, CampaignChanges, NetworkChoice } from "@/lib/campaign-edit";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";
import { AGENT_CHANNEL, ChoiceSelect, INPUT_CLS } from "./setting-editors/parts";

const NUM_CLS = "h-8 w-28 rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring";
const DATE_CLS = "inline-flex h-8 items-center gap-0.5 rounded-md border bg-background px-2 text-sm focus-within:ring-2 focus-within:ring-ring";

const FIELD_NAME: Record<keyof CampaignChanges, string> = { name: "campaign name", dailyBudget: "daily budget", lifetimeBudget: "total budget", endDate: "end date", startDate: "start date", countries: "countries", ageMin: "youngest age", ageMax: "oldest age", network: "networks", bidding: "bidding" };

/** A live field's control name: `<channel> <field>`, e.g. "Google daily budget". */
export const liveName = (channel: SettingsChannelKey, f: keyof CampaignChanges) => `${AGENT_CHANNEL[channel]} ${FIELD_NAME[f]}`;

/** The editor for one field a running campaign lets Peakhour change. Built from ui-sdk parts; every control is named by its channel and field. */
export function LiveFieldEditor({ channel, field, value, onChange, clearableEnd }: { channel: SettingsChannelKey; field: keyof CampaignChanges; value: unknown; onChange: (v: unknown) => void; clearableEnd?: boolean }) {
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
    const n = (value as NetworkChoice | undefined) ?? { searchPartners: false, displayNetwork: false };
    const box = (key: keyof NetworkChoice, what: string, label: string) => (
      <Field className="inline-flex items-center gap-1.5">
        <Checkbox checked={n[key]} onCheckedChange={(c) => onChange({ ...n, [key]: c === true })} className="inline-flex size-4 items-center justify-center rounded border bg-background data-[checked]:bg-primary data-[checked]:text-primary-foreground">
          <CheckboxIndicator aria-hidden="true"><CheckIcon className="size-3" /></CheckboxIndicator>
        </Checkbox>
        <FieldLabel className="text-sm font-normal">{label}</FieldLabel>
        <span className="sr-only">{`${AGENT_CHANNEL[channel]} ${what}`}</span>
      </Field>
    );
    return <span className="flex flex-wrap items-center gap-3">{box("searchPartners", "search partners", "Search partners")}{box("displayNetwork", "display network", "Display network")}</span>;
  }
  if (field === "bidding") {
    const b = value as BiddingChoice | undefined;
    if (!b) return <span className="text-muted-foreground">Google has not reported this campaign&rsquo;s bidding, so it is changed in Google Ads.</span>;
    return (
      <span className="flex flex-wrap items-start gap-2">
        <ChoiceSelect label={name} items={Object.entries(BIDDING_WORDS).map(([v, label]) => ({ value: v, label }))} value={b.strategy}
          onChange={(v) => onChange({ ...b, strategy: v as BiddingChoice["strategy"], ...(v === "MAXIMIZE_CONVERSIONS" ? { target: undefined } : {}) })} />
        {b.strategy !== "MAXIMIZE_CONVERSIONS" && (
          <Field className="grid gap-1">
            <FieldLabel className="sr-only">{`${AGENT_CHANNEL[channel]} bidding target`}</FieldLabel>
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
      <NumberInput value={typeof value === "number" ? value : null} min={0} onValueChange={(v) => onChange(typeof v === "number" ? v : undefined)}><NumberInputControl className={NUM_CLS} /></NumberInput>
    </Field>
  );
}
