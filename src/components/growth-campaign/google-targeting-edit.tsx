"use client";

import { refreshAfterPausedMeanwhile } from "@/lib/ad-status-crossed";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { useOptionalAuth } from "@/providers/auth-provider";
import { googleAdsApi, type GoogleKeywordStatus, type GoogleLocationOption, type GoogleMatchType, type GoogleRadiusUnit } from "@/lib/api/google-ads";
import { googleAdsErrorMessage } from "@/lib/google-ads-view";
import { targetingChangeLines } from "@/lib/google-targeting-diff";
import {
  GOOGLE_DEFAULT_MATCH_TYPE,
  GOOGLE_MATCH_TYPES,
  GOOGLE_PAUSED_PLACES_NOTE,
  draftFromRead,
  foldKeyword,
  googleAddressProblem,
  googleKeywordProblem,
  googleLocationLabel,
  googleMatchTypeLabel,
  googleRadiusLabel,
  googleRadiusProblem,
  googleTargetingProblem,
  isSearch,
  keywordCriterionId,
  keywordKey,
  pausedOf,
  radiusKey,
  sameRadius,
  targetingInputFromDraft,
  type DraftKeyword,
  type TargetingDraft,
} from "@/lib/google-targeting-view";
import { GoogleKeywordIdeasPanel } from "./google-keyword-ideas-panel";
import { ChoiceSelect, INPUT_CLS, RemovableChip, SMALL_BTN_CLS } from "./setting-editors/parts";
import { useCanPause } from "./use-can-pause";

/** What an undo can and cannot do with keywords: ones this edit added are removed in Google Ads for good (their history with them); ones it took out come back as NEW keywords. */
export const UNDO_KEYWORD_NOTE = "Undo, for 24 hours and only while Google still holds this, removes keywords you added for good with their history, and brings back keywords you took out as new keywords.";
const KEYWORD_LINE = /^(Take out|Add) (negative )?keyword:/;

type Edit = (f: (d: TargetingDraft) => TargetingDraft) => void;

/** The key the live targeting read is cached under: the business's, so switching business never shows another's. */
export const googleTargetingKey = (businessId: string | undefined, campaignId: string) => ["growth-google-targeting", businessId ?? "none", campaignId];

/**
 * A Google campaign's targeting, held for "Review and save" with the page's other changes. The read is live from Google (`GET …/targeting`); the copy being edited is
 * `edits`, and `lines` is what differs from the read. Saving replaces the targeting on Google (`PUT …/targeting`) and starts nothing. Not Google: nothing is read or held.
 */
export function useGoogleTargetingEdit(channel: string, campaignId: string, active: boolean) {
  const qc = useQueryClient();
  // Optional: this hook runs for every channel's page, and only a Google one reads anything.
  const business = useOptionalAuth()?.business;
  const on = channel === "google";
  const key = googleTargetingKey(business?._id, campaignId);
  // Read only while the Settings tab is open: what was read stays held (and any edit with it) when the person moves to another tab.
  const read = useQuery({ queryKey: key, enabled: on && active && !!business, retry: false, staleTime: 15_000, queryFn: () => googleAdsApi.getTargeting(campaignId) });
  const channelType = read.data?.channelType;
  const fromRead = React.useMemo(() => (read.data ? draftFromRead(read.data.targeting) : null), [read.data]);
  const [edits, setEdits] = React.useState<TargetingDraft | null>(null);
  const draft = edits ?? fromRead;
  const lines = React.useMemo(() => (fromRead && edits ? targetingChangeLines(fromRead, edits, channelType) : []), [fromRead, edits, channelType]);
  const problem = lines.length > 0 && draft ? googleTargetingProblem(draft, channelType) : null;
  const paused = React.useMemo(() => (read.data ? pausedOf(read.data.targeting) : null), [read.data]);
  // Functional, so two edits before a re-render both land.
  const edit: Edit = React.useCallback((f) => setEdits((prev) => { const base = prev ?? fromRead; return base ? f(base) : prev; }), [fromRead]);
  const discard = React.useCallback(() => setEdits(null), []);
  /** The held edit as ONE batched setting: the whole step as Google holds it now (`from`, what an undo writes back) and as it should become (`to`). Null when nothing is held. */
  const change = React.useMemo(
    () => (fromRead && edits && lines.length > 0 ? { setting: "targeting", from: targetingInputFromDraft(fromRead, channelType), to: targetingInputFromDraft(edits, channelType) } : null),
    [fromRead, edits, lines.length, channelType],
  );
  /** After a save (or a partial one): drop the held copy and read Google again. */
  const settled = React.useCallback(() => { setEdits(null); void qc.invalidateQueries({ queryKey: key }); }, [qc, key]);
  const touchesKeywords = lines.some((l) => KEYWORD_LINE.test(l));
  return { on, read, key, channelType, draft, edit, lines, count: lines.length, problem, paused, discard, change, settled, undoNote: touchesKeywords ? UNDO_KEYWORD_NOTE : null };
}
export type GoogleTargetingEdit = ReturnType<typeof useGoogleTargetingEdit>;


function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 space-y-2">{children}</span>
    </div>
  );
}

/**
 * The Settings tab's targeting card for a Google campaign: locations, radii, languages (never on Search: Google retired manual language targeting there, so the page does not offer it),
 * keywords with match types, negative keywords and Google's keyword ideas. Edits are held and go out with Review and save. One keyword's on/off is a direct action.
 */
export function GoogleTargetingSection({ gt, campaignId, adAccountId, canSpend }: { gt: GoogleTargetingEdit; campaignId: string; adAccountId: string | undefined; canSpend: boolean }) {
  const { read, draft, channelType, paused, edit, lines } = gt;
  const qc = useQueryClient();
  const canPause = useCanPause();
  const search = isSearch(channelType);
  const [removing, setRemoving] = React.useState<{ criterionId: string; text: string } | null>(null);
  const keywordStatus = useMutation({
    mutationFn: (v: { criterionId: string; status: GoogleKeywordStatus }) => googleAdsApi.setKeywordStatus(campaignId, v.criterionId, v.status),
    onSuccess: (_d, v) => toast.success(v.status === "PAUSED" ? "Keyword paused." : v.status === "ENABLED" ? "Keyword turned on." : "Keyword removed."),
    onError: (err) => { refreshAfterPausedMeanwhile(qc, err); toast.error(googleAdsErrorMessage(err, "Google Ads didn't take that change. Try again in a moment.")); },
    // Returned, so the mutation stays pending until the read lands: a removed keyword is not offered again before it drops.
    onSettled: () => { void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); return qc.invalidateQueries({ queryKey: gt.key }); },
  });

  if (read.isPending && !draft) return <LoadingState shape="list" label="Reading the targeting from Google Ads" />;
  if (read.isError && !draft) return <ErrorState what="the campaign's targeting" reason={googleAdsErrorMessage(read.error, "We couldn't read this campaign's targeting from Google Ads.")} onRetry={() => void read.refetch()} />;
  if (!draft) return null;

  // One keyword's own control is offered only while nothing is held: its answer re-reads the targeting, and a held copy would be stale against it.
  const controlsOn = lines.length === 0 && !keywordStatus.isPending;
  const statusOf = (k: DraftKeyword, status: GoogleKeywordStatus) => {
    const criterionId = k.resourceName ? keywordCriterionId(k.resourceName) : null;
    if (!criterionId) return;
    if (status === "REMOVED") setRemoving({ criterionId, text: k.text });
    else keywordStatus.mutate({ criterionId, status });
  };
  const holdNote = lines.length > 0 ? "Review and save, or discard, before turning a keyword on or off on its own." : null;

  return (
    <div className="space-y-1" data-slot="google-targeting">
      <header className="flex flex-wrap items-baseline gap-2">
        <h3 className="font-display text-sm font-semibold">Targeting</h3>
        <span className="text-micro text-muted-foreground">read live from Google Ads · changes go out with Review and save</span>
        {lines.length > 0 && <StatusPill tone="learn">{lines.length} not saved yet</StatusPill>}
      </header>
      {read.isError && <p className="text-micro text-muted-foreground">We could not read the targeting again just now. This is the last read and your changes.</p>}
      <div className="divide-y rounded-lg border">
        <Row label="Locations"><LocationsEditor draft={draft} edit={edit} pausedIds={paused?.ids} /></Row>
        <Row label="Radius around an address"><RadiiEditor draft={draft} edit={edit} /></Row>
        {search ? (
          <Row label="Languages">
            <span className="block text-muted-foreground">Google matches the searcher&rsquo;s language on Search campaigns, so there is nothing to set here.</span>
          </Row>
        ) : (
          <Row label="Languages"><LanguagesEditor draft={draft} edit={edit} adAccountId={adAccountId} pausedIds={paused?.ids} /></Row>
        )}
        {paused && paused.places > 0 && <Row label="Paused places"><span className="block text-muted-foreground">{paused.places} {paused.places === 1 ? "place or language is" : "places or languages are"} {GOOGLE_PAUSED_PLACES_NOTE}</span></Row>}
        {search && (
          <>
            <Row label="Keywords">
              <KeywordList
                kind="keyword" list={draft.keywords} edit={(f) => edit((d) => ({ ...d, keywords: f(d.keywords) }))} pausedKeys={paused?.keywordKeys}
                help="The searches this campaign shows for. Pick how closely a search must match each one."
                status={{ on: controlsOn, canPause: canPause !== false, onChange: statusOf }}
              />
              {holdNote && <span className="block text-micro text-muted-foreground">{holdNote}</span>}
              {canPause === false && <span data-slot="role-note" className="block text-micro text-muted-foreground">Viewers can&rsquo;t change keywords. Ask an editor, an admin or an owner.</span>}
            </Row>
            <Row label="Keyword ideas">
              <GoogleKeywordIdeasPanel campaignId={campaignId} draft={draft} pausedKeys={paused?.keywordKeys} onPick={(k) => edit((d) => (d.keywords.some((x) => keywordKey(x) === keywordKey(k)) ? d : { ...d, keywords: [...d.keywords, k] }))} />
            </Row>
            {paused && paused.keywords.length > 0 && (
              <Row label="Paused keywords">
                <span className="block text-micro text-muted-foreground">Left as they are when you save. Turn one on or remove it here.</span>
                <ul className="space-y-1">
                  {paused.keywords.map((k) => {
                    const criterionId = keywordCriterionId(k.resourceName);
                    return (
                      <li key={k.resourceName} className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1">{k.text} <StatusPill tone="med">{googleMatchTypeLabel(k.matchType)}</StatusPill></span>
                        {criterionId && (
                          <>
                            <SdkButton aria-label={`Google turn on keyword ${k.text}`} data-agent-confirm={`Turn on the keyword ${k.text}: it starts showing and spending again`} className={SMALL_BTN_CLS} disabled={!controlsOn || !canSpend} title={canSpend ? undefined : "Turning a keyword on needs the owner or an admin."} onClick={() => keywordStatus.mutate({ criterionId, status: "ENABLED" })}>Turn on</SdkButton>
                            <SdkButton aria-label={`Google remove keyword ${k.text}`} className={SMALL_BTN_CLS} disabled={!controlsOn || canPause === false} onClick={() => setRemoving({ criterionId, text: k.text })}>Remove</SdkButton>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Row>
            )}
            <Row label="Negative keywords">
              <KeywordList
                kind="negative keyword" list={draft.negativeKeywords} edit={(f) => edit((d) => ({ ...d, negativeKeywords: f(d.negativeKeywords) }))} pausedKeys={paused?.negativeKeys}
                pausedMessage="That negative is paused in Google Ads. Turn it on there rather than adding it again."
                help="Searches containing these never show your ads. They narrow what the campaign pays for."
              />
              {paused && paused.negativeKeywords.length > 0 && <span className="block text-micro text-muted-foreground">Paused in Google Ads, left as they are when you save: {paused.negativeKeywords.map((k) => `${k.text} (${googleMatchTypeLabel(k.matchType)})`).join(", ")}</span>}
            </Row>
          </>
        )}
      </div>
      {gt.problem && <p role="status" className="text-sm text-muted-foreground">{gt.problem}</p>}
      <ConfirmAction
        open={removing !== null}
        onOpenChange={(o) => { if (!o) setRemoving(null); }}
        title={`Remove "${removing?.text ?? "this keyword"}"?`}
        what="Google Ads can't undo a removal. You can add the same words again later as a new keyword."
        where="Google Ads"
        stops="It stops showing at once"
        cost="Removing lowers what the campaign can spend"
        confirmLabel="Remove keyword"
        cancelLabel="Keep it"
        onConfirm={() => { if (removing) keywordStatus.mutate({ criterionId: removing.criterionId, status: "REMOVED" }); setRemoving(null); }}
      />
    </div>
  );
}

function LocationsEditor({ draft, edit, pausedIds }: { draft: TargetingDraft; edit: Edit; pausedIds?: ReadonlySet<string> }) {
  const [q, setQ] = React.useState("");
  const [country, setCountry] = React.useState("");
  const [results, setResults] = React.useState<GoogleLocationOption[] | null>(null);
  const find = useMutation({
    mutationFn: () => googleAdsApi.searchLocations(q.trim(), country.trim() ? country.trim().toUpperCase() : undefined),
    onSuccess: (res) => setResults(res.locations),
    onError: (err) => toast.error(googleAdsErrorMessage(err, "Google Ads didn't answer that search. Try again in a moment.")),
  });
  const chosen = new Set(draft.locations.map((l) => l.geoTargetConstant));
  return (
    <>
      <ul className="flex flex-wrap gap-1.5">
        {draft.locations.length === 0 && <li className="text-muted-foreground">None yet.</li>}
        {draft.locations.map((l) => (
          <li key={l.geoTargetConstant}>
            <RemovableChip removeLabel={`Google remove location ${googleLocationLabel(l)}`} onRemove={() => edit((d) => ({ ...d, locations: d.locations.filter((x) => x.geoTargetConstant !== l.geoTargetConstant) }))}>{googleLocationLabel(l)}</RemovableChip>
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap items-start gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) find.mutate(); }}>
        <Input aria-label="Google find a location" value={q} placeholder="A country, region, city or postal code" maxLength={80} className={INPUT_CLS} onValueChange={setQ} />
        <Input aria-label="Google location country code" value={country} placeholder="Country code (optional)" maxLength={2} className={`${INPUT_CLS} max-w-40`} onValueChange={setCountry} />
        <SdkButton type="submit" aria-label="Google search locations" className={SMALL_BTN_CLS} disabled={find.isPending || !q.trim()}>Find</SdkButton>
      </form>
      {results && (results.length === 0 ? (
        <span className="block text-muted-foreground">Google Ads has no place matching that.</span>
      ) : (
        <ul className="space-y-1">
          {results.slice(0, 10).map((r) => (
            <li key={r.geoTargetConstant} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1">{r.canonicalName ?? r.name}{r.targetType ? <span className="text-muted-foreground"> · {r.targetType}</span> : null}</span>
              {pausedIds?.has(r.geoTargetConstant) ? (
                <span className="text-micro text-muted-foreground">Paused in Google Ads</span>
              ) : (
                <SdkButton aria-label={`Google add location ${r.canonicalName ?? r.name}`} className={SMALL_BTN_CLS} disabled={chosen.has(r.geoTargetConstant)} onClick={() => edit((d) => ({ ...d, locations: [...d.locations, { geoTargetConstant: r.geoTargetConstant, name: r.canonicalName ?? r.name }] }))}>{chosen.has(r.geoTargetConstant) ? "Added" : "Add"}</SdkButton>
              )}
            </li>
          ))}
        </ul>
      ))}
    </>
  );
}

const EMPTY_RADIUS = { streetAddress: "", cityName: "", postalCode: "", countryCode: "", radius: "", unit: "KILOMETERS" as GoogleRadiusUnit };

function RadiiEditor({ draft, edit }: { draft: TargetingDraft; edit: Edit }) {
  const [form, setForm] = React.useState(EMPTY_RADIUS);
  const address = {
    ...(form.streetAddress.trim() ? { streetAddress: form.streetAddress.trim() } : {}),
    ...(form.cityName.trim() ? { cityName: form.cityName.trim() } : {}),
    ...(form.postalCode.trim() ? { postalCode: form.postalCode.trim() } : {}),
    ...(form.countryCode.trim() ? { countryCode: form.countryCode.trim().toUpperCase() } : {}),
  };
  const radius = Number(form.radius);
  const duplicate = draft.radii.some((r) => sameRadius(r, { address, radius, radiusUnits: form.unit }));
  const problem = form.radius === "" ? "Enter the radius." : (googleAddressProblem(address) ?? googleRadiusProblem(radius, form.unit) ?? (duplicate ? "That radius is already in the list." : null));
  const set = (k: keyof typeof EMPTY_RADIUS) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <>
      <ul className="flex flex-wrap gap-1.5">
        {draft.radii.length === 0 && <li className="text-muted-foreground">None.</li>}
        {draft.radii.map((r, i) => (
          <li key={radiusKey(r)}><RemovableChip removeLabel={`Google remove radius ${googleRadiusLabel(r)}`} onRemove={() => edit((d) => ({ ...d, radii: d.radii.filter((_, j) => j !== i) }))}>{googleRadiusLabel(r)}</RemovableChip></li>
        ))}
      </ul>
      <div className="flex flex-wrap items-start gap-2">
        <Input aria-label="Google radius street" value={form.streetAddress} placeholder="Street (optional)" maxLength={200} className={INPUT_CLS} onValueChange={set("streetAddress")} />
        <Input aria-label="Google radius city" value={form.cityName} placeholder="City" maxLength={200} className={`${INPUT_CLS} max-w-40`} onValueChange={set("cityName")} />
        <Input aria-label="Google radius postal code" value={form.postalCode} placeholder="Postal code" maxLength={20} className={`${INPUT_CLS} max-w-32`} onValueChange={set("postalCode")} />
        <Input aria-label="Google radius country" value={form.countryCode} placeholder="Country (ES)" maxLength={2} className={`${INPUT_CLS} max-w-28`} onValueChange={set("countryCode")} />
        <Input aria-label="Google radius size" value={form.radius} inputMode="decimal" placeholder="Radius" className={`${INPUT_CLS} max-w-24`} onValueChange={set("radius")} />
        <ChoiceSelect label="Google radius unit" items={[{ value: "KILOMETERS", label: "km" }, { value: "MILES", label: "miles" }]} value={form.unit} onChange={(v) => setForm((f) => ({ ...f, unit: v as GoogleRadiusUnit }))} />
        <SdkButton aria-label="Google add radius" className={SMALL_BTN_CLS} disabled={!!problem} onClick={() => { edit((d) => ({ ...d, radii: [...d.radii, { address, radius, radiusUnits: form.unit }] })); setForm(EMPTY_RADIUS); }}>Add</SdkButton>
      </div>
      {problem && (form.cityName || form.postalCode || form.streetAddress || form.radius) && <span className="block text-micro text-muted-foreground">{problem}</span>}
    </>
  );
}

/** Languages on the types that still take them (Performance Max, YouTube video). The list is the account's own, read when the editor is first used. */
function LanguagesEditor({ draft, edit, adAccountId, pausedIds }: { draft: TargetingDraft; edit: Edit; adAccountId: string | undefined; pausedIds?: ReadonlySet<string> }) {
  const business = useOptionalAuth()?.business;
  const options = useQuery({ queryKey: ["growth-google-languages", business?._id ?? "none", adAccountId], enabled: !!adAccountId, retry: false, staleTime: 10 * 60_000, queryFn: () => googleAdsApi.listLanguages(adAccountId!) });
  // A paused language is not offered: the api refuses a save that names one.
  const taken = new Set([...draft.languages.map((l) => l.languageConstant), ...(pausedIds ?? [])]);
  const free = (options.data?.languages ?? []).filter((o) => !taken.has(o.languageConstant)).map((o) => ({ value: o.languageConstant, label: o.name }));
  return (
    <>
      <ul className="flex flex-wrap gap-1.5">
        {draft.languages.length === 0 && <li className="text-muted-foreground">Any language.</li>}
        {draft.languages.map((l) => {
          const name = l.name ?? options.data?.languages.find((o) => o.languageConstant === l.languageConstant)?.name ?? l.languageConstant;
          return <li key={l.languageConstant}><RemovableChip removeLabel={`Google remove language ${name}`} onRemove={() => edit((d) => ({ ...d, languages: d.languages.filter((x) => x.languageConstant !== l.languageConstant) }))}>{name}</RemovableChip></li>;
        })}
      </ul>
      {options.isError ? (
        <span className="block text-micro text-muted-foreground">{googleAdsErrorMessage(options.error, "We couldn't load Google's languages.")}</span>
      ) : (
        <ChoiceSelect label="Google add a language" placeholder="Add a language" items={free} value={null} disabled={free.length === 0} onChange={(v) => { const o = options.data?.languages.find((x) => x.languageConstant === v); if (o) edit((d) => (d.languages.some((x) => x.languageConstant === v) ? d : { ...d, languages: [...d.languages, { languageConstant: o.languageConstant, name: o.name }] })); }} />
      )}
    </>
  );
}

function KeywordList({ kind, list, edit, pausedKeys, pausedMessage = "That one is paused in Google Ads. Turn it on rather than adding it again.", help, status }: {
  kind: "keyword" | "negative keyword";
  list: DraftKeyword[];
  edit: (f: (list: DraftKeyword[]) => DraftKeyword[]) => void;
  pausedKeys?: ReadonlySet<string>;
  pausedMessage?: string;
  help: string;
  /** Keywords only: whether one keyword's own on/off and remove are offered now, and what they do. */
  status?: { on: boolean; canPause: boolean; onChange: (k: DraftKeyword, s: GoogleKeywordStatus) => void };
}) {
  const [text, setText] = React.useState("");
  const [matchType, setMatchType] = React.useState<GoogleMatchType>(GOOGLE_DEFAULT_MATCH_TYPE);
  const typed = foldKeyword(text);
  const key = keywordKey({ text: typed, matchType });
  const problem = text ? (googleKeywordProblem(text) ?? (list.some((k) => keywordKey(k) === key) ? "That keyword is already in the list." : pausedKeys?.has(key) ? pausedMessage : null)) : null;
  const add = () => { if (problem || !typed) return; edit((l) => [...l, { text: typed, matchType }]); setText(""); };
  return (
    <>
      <span className="block text-micro text-muted-foreground">{help}</span>
      <ul className="space-y-1">
        {list.length === 0 && <li className="text-muted-foreground">None yet.</li>}
        {list.map((k) => {
          const own = k.resourceName && status && keywordCriterionId(k.resourceName);
          return (
            <li key={keywordKey(k)} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1">{k.text} <StatusPill tone="med">{googleMatchTypeLabel(k.matchType)}</StatusPill>{k.resourceName ? null : <span className="text-micro text-muted-foreground"> · not saved yet</span>}</span>
              {own && status ? (
                <>
                  <SdkButton aria-label={`Google pause keyword ${k.text}`} className={SMALL_BTN_CLS} disabled={!status.on || !status.canPause} onClick={() => status.onChange(k, "PAUSED")}>Pause</SdkButton>
                  <SdkButton aria-label={`Google remove keyword ${k.text}`} className={SMALL_BTN_CLS} disabled={!status.on || !status.canPause} onClick={() => status.onChange(k, "REMOVED")}>Remove</SdkButton>
                </>
              ) : (
                <SdkButton aria-label={`Google take out ${kind} ${k.text}`} className={SMALL_BTN_CLS} onClick={() => edit((l) => l.filter((x) => keywordKey(x) !== keywordKey(k)))}>Take out</SdkButton>
              )}
            </li>
          );
        })}
      </ul>
      <form className="flex flex-wrap items-start gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Input aria-label={`Google add ${kind}`} value={text} placeholder="linen shirts" maxLength={120} className={INPUT_CLS} onValueChange={setText} />
        <ChoiceSelect label={`Google match type for ${kind}`} items={GOOGLE_MATCH_TYPES.map((m) => ({ value: m.value, label: m.label }))} value={matchType} onChange={(v) => setMatchType(v as GoogleMatchType)} />
        <SdkButton type="submit" aria-label={`Google add the ${kind}`} className={SMALL_BTN_CLS} disabled={!typed || !!problem}>Add</SdkButton>
      </form>
      <span className="block text-micro text-muted-foreground">{GOOGLE_MATCH_TYPES.find((m) => m.value === matchType)?.hint}</span>
      {problem && <span className="block text-micro text-muted-foreground">{problem}</span>}
    </>
  );
}
