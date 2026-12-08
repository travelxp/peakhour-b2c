"use client";

import * as React from "react";
import Link from "next/link";
import { CheckIcon } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator, ComboboxList } from "@ui-sdk/react/combobox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { useMetaTargetingSearch, TARGETING_SEARCH_MIN } from "@/hooks/use-meta-targeting-search";
import type { MetaTargetingItem, MetaTargetingKind } from "@/lib/api/meta-ads";
import { audienceText } from "@/lib/meta-targeting-values";
import { navLabel } from "@/lib/nav-copy";
import { INPUT_CLS, ITEM_CLS, POPUP_CLS, SMALL_BTN_CLS } from "./parts";

const ACCOUNTS_HREF = "/dashboard/integrations";

/** What a failed search tells the merchant, by the api's code. `retry` is offered only where trying again can help; `link` points at where the fix is. */
export function searchFailure(err: unknown): { text: string; retry: boolean; link?: { href: string; label: string } } {
  const code = (err as { code?: string } | null)?.code;
  const accounts = { href: ACCOUNTS_HREF, label: navLabel(ACCOUNTS_HREF) };
  if (code === "META_NOT_CONNECTED" || code === "NO_BUSINESS") return { text: "Meta Ads is not connected for this business. Connect it to search.", retry: false, link: accounts };
  if (code === "CAPABILITY_DISABLED") return { text: "Meta Ads is switched off for your account. Switch it on to search.", retry: false, link: accounts };
  if (code === "CAPABILITY_SCOPE_MISSING") return { text: "Meta has not shared targeting search with Peakhour. Reconnect Meta Ads and allow it.", retry: false, link: accounts };
  if (code === "NEEDS_REAUTH") return { text: "Your Meta connection needs to be reconnected before you can search.", retry: false, link: accounts };
  if (code === "RATE_LIMITED") return { text: "Meta is busy. Try again in a few seconds.", retry: true };
  if (code === "SEARCH_FAILED") return { text: "Meta couldn't search for that. Try different words.", retry: false };
  return { text: "Meta could not search just now.", retry: true };
}

/** True from now until `untilMs` (0: not cooling). */
function useCooling(untilMs: number): boolean {
  const [cooling, setCooling] = React.useState(false);
  React.useEffect(() => {
    const left = untilMs - Date.now();
    if (untilMs <= 0 || left <= 0) { setCooling(false); return; }
    setCooling(true);
    const t = setTimeout(() => setCooling(false), left + 20);
    return () => clearTimeout(t);
  }, [untilMs]);
  return cooling;
}

/**
 * Finds interests, behaviours or places in Meta's own catalogue as you type. Picking one hands the result to `onPick`; what is saved is the caller's to build.
 * Every control is named by `label`; the results show name, where it sits in Meta's tree, and the audience Meta estimates.
 */
export function MetaTargetingSearch({ kind, label, retryLabel, onPick, disabled, placeholder }: { kind: MetaTargetingKind; label: string; /** The Retry button's own name (it must not contain `label`). */ retryLabel: string; onPick: (item: MetaTargetingItem) => void; disabled?: boolean; placeholder?: string }) {
  const [typed, setTyped] = React.useState("");
  const { query, ready, liveReady, waiting } = useMetaTargetingSearch(kind, typed);
  const shown = liveReady && ready && !waiting;
  const data = shown && query.isSuccess ? query.data.items : undefined;
  const truncated = shown && query.isSuccess && query.data.truncated === true;
  const byValue = React.useMemo(() => new Map<string, MetaTargetingItem>((data ?? []).map((i) => [`${i.kind}:${i.id}`, i])), [data]);
  const options = React.useMemo(() => [...byValue].map(([value, i]) => ({ value, label: i.name })), [byValue]);
  const offline = liveReady && query.fetchStatus === "paused";
  const searching = liveReady && !offline && (waiting || query.isFetching || (ready && query.isPending));
  const failure = shown && query.isError ? searchFailure(query.error) : null;
  const retryAfterSec = (query.error as { retryAfterSec?: number } | null)?.retryAfterSec;
  const cooling = useCooling(failure && retryAfterSec ? query.errorUpdatedAt + retryAfterSec * 1000 : 0);
  return (
    <Combobox items={options} filter={false} disabled={disabled} value={null}
      onQueryChange={(q) => setTyped(q)}
      onValueChange={(v) => { const hit = typeof v === "string" ? byValue.get(v) : undefined; if (hit) onPick(hit); }}>
      <Field className="grid gap-1">
        <FieldLabel className="sr-only">{label}</FieldLabel>
        <ComboboxInput maxLength={100} placeholder={placeholder ?? "Search Meta"} className={INPUT_CLS} />
      </Field>
      <ComboboxContent className={POPUP_CLS}>
        {!liveReady ? <div data-slot="targeting-hint" className="px-2 py-1.5 text-muted-foreground">Type at least {TARGETING_SEARCH_MIN} letters</div> : null}
        {offline ? <div role="status" data-slot="targeting-offline" className="px-2 py-1.5 text-muted-foreground">You&rsquo;re offline. The search resumes when you are back.</div> : null}
        {searching ? <div role="status" data-slot="targeting-loading" className="px-2 py-1.5 text-muted-foreground">Searching</div> : null}
        {failure && !searching ? (
          <div role="alert" data-slot="targeting-error" className="space-y-1 px-2 py-1.5">
            <span className="block">{failure.text}{failure.link ? <> <Link href={failure.link.href} className="underline">{failure.link.label}</Link></> : null}</span>
            {failure.retry ? <Button aria-label={retryLabel} className={SMALL_BTN_CLS} disabled={cooling} onClick={() => void query.refetch()}>Retry</Button> : null}
          </div>
        ) : null}
        {shown && !searching && !offline && query.isSuccess && options.length === 0 ? <div data-slot="targeting-empty" className="px-2 py-1.5 text-muted-foreground">No matches</div> : null}
        {truncated && !searching && !offline ? <div data-slot="targeting-truncated" className="px-2 py-1.5 text-micro text-muted-foreground">Showing the first results; type more to narrow</div> : null}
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
