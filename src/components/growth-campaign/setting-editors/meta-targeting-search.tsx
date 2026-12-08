"use client";

import * as React from "react";
import { CheckIcon } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator, ComboboxList } from "@ui-sdk/react/combobox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { useMetaTargetingSearch, TARGETING_SEARCH_MIN } from "@/hooks/use-meta-targeting-search";
import type { MetaTargetingItem, MetaTargetingKind } from "@/lib/api/meta-ads";
import { audienceText } from "@/lib/meta-targeting-values";
import { INPUT_CLS, ITEM_CLS, POPUP_CLS, SMALL_BTN_CLS } from "./parts";

/** What a failed search tells the merchant, by the api's code. `retry` is offered only where trying again can help. */
export function searchFailure(err: unknown): { text: string; retry: boolean } {
  const code = (err as { code?: string } | null)?.code;
  if (code === "META_NOT_CONNECTED" || code === "NO_BUSINESS") return { text: "Meta Ads is not connected for this business. Connect it in Connected accounts to search.", retry: false };
  if (code === "CAPABILITY_SCOPE_MISSING" || code === "CAPABILITY_DISABLED") return { text: "Meta has not shared targeting search with Peakhour. Reconnect Meta Ads and allow it.", retry: false };
  if (code === "NEEDS_REAUTH") return { text: "Your Meta connection needs to be reconnected before you can search.", retry: false };
  if (code === "RATE_LIMITED") return { text: "Meta is busy. Try again in a minute.", retry: true };
  return { text: "Meta could not search just now.", retry: true };
}

/**
 * Finds interests, behaviours or places in Meta's own catalogue as you type. Picking one hands the result to `onPick`; what is saved is the caller's to build.
 * Every control is named by `label`; the results show name, where it sits in Meta's tree, and the audience Meta estimates.
 */
export function MetaTargetingSearch({ kind, label, onPick, disabled, placeholder }: { kind: MetaTargetingKind; label: string; onPick: (item: MetaTargetingItem) => void; disabled?: boolean; placeholder?: string }) {
  const [typed, setTyped] = React.useState("");
  const { query, ready, waiting } = useMetaTargetingSearch(kind, typed);
  const data = ready && !query.isError ? query.data?.items : undefined;
  const truncated = ready && !query.isError && query.data?.truncated === true;
  const byValue = React.useMemo(() => new Map<string, MetaTargetingItem>((data ?? []).map((i) => [`${i.kind}:${i.id}`, i])), [data]);
  const options = React.useMemo(() => [...byValue].map(([value, i]) => ({ value, label: i.name })), [byValue]);
  const searching = ready && (waiting || query.isFetching);
  const failure = ready && query.isError ? searchFailure(query.error) : null;
  return (
    <Combobox items={options} filter={false} disabled={disabled} value={null}
      onQueryChange={(q) => setTyped(q)}
      onValueChange={(v) => { const hit = typeof v === "string" ? byValue.get(v) : undefined; if (hit) onPick(hit); }}>
      <Field className="grid gap-1">
        <FieldLabel className="sr-only">{label}</FieldLabel>
        <ComboboxInput placeholder={placeholder ?? "Search Meta"} className={INPUT_CLS} />
      </Field>
      <ComboboxContent className={POPUP_CLS}>
        {!ready ? <div data-slot="targeting-hint" className="px-2 py-1.5 text-muted-foreground">Type at least {TARGETING_SEARCH_MIN} letters</div> : null}
        {searching ? <div role="status" data-slot="targeting-loading" className="px-2 py-1.5 text-muted-foreground">Searching</div> : null}
        {failure && !searching ? (
          <div role="alert" data-slot="targeting-error" className="space-y-1 px-2 py-1.5">
            <span className="block">{failure.text}</span>
            {failure.retry ? <Button aria-label={`Retry ${label}`} className={SMALL_BTN_CLS} onClick={() => void query.refetch()}>Retry</Button> : null}
          </div>
        ) : null}
        {ready && !searching && !failure && options.length === 0 ? <div data-slot="targeting-empty" className="px-2 py-1.5 text-muted-foreground">No matches</div> : null}
        {truncated && !searching ? <div data-slot="targeting-truncated" className="px-2 py-1.5 text-micro text-muted-foreground">Showing the first results; type more to narrow</div> : null}
        <ComboboxEmpty>{() => null}</ComboboxEmpty>
        <ComboboxList>
          {(s) => (s.items as Array<{ value: string; label: string }>).map((o) => {
            const it = byValue.get(o.value);
            const size = audienceText(it?.audienceSize);
            const where = it?.path?.length ? it.path.join(" > ") : null;
            return (
              <ComboboxItem key={o.value} value={o.value} label={o.label} className={ITEM_CLS}>
                <span>
                  {o.label}
                  {where || size ? <span className="block text-micro text-muted-foreground">{[where, size].filter(Boolean).join(" · ")}</span> : null}
                </span>
                <ComboboxItemIndicator><CheckIcon aria-hidden="true" className="size-4" /></ComboboxItemIndicator>
              </ComboboxItem>
            );
          })}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
