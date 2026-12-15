"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { googleAdsApi, type GoogleMatchType } from "@/lib/api/google-ads";
import { GOOGLE_DEFAULT_MATCH_TYPE, GOOGLE_MATCH_TYPES, foldKeyword, keywordKey, type DraftKeyword, type TargetingDraft } from "@/lib/google-targeting-view";
import {
  GOOGLE_IDEA_ALREADY_ADDED,
  GOOGLE_IDEAS_ATTRIBUTION,
  GOOGLE_IDEAS_FIGURES_NOTE,
  GOOGLE_IDEAS_TITLE,
  googleIdeaBidRange,
  googleIdeaCompetitionLabel,
  googleIdeaSearchesSentence,
  googleIdeasMoreSentence,
  googleKeywordIdeasErrorMessage,
  ideaAddProblem,
  ideaAsKeyword,
  keywordIdeasRequest,
  sameIdeasRequest,
  seedWordsFromDraft,
} from "@/lib/google-keyword-ideas-view";
import { ChoiceSelect, INPUT_CLS, SMALL_BTN_CLS } from "./setting-editors/parts";

/**
 * Google's Keyword Ideas for a Search campaign, inside the keywords editor. One request per press of the button, never again on its own. Ideas are listed as Google's and never merged:
 * one joins the held keyword list only through `onPick`, at the match type picked on its row (Phrase until another is picked), and goes out with Review and save.
 * No language is sent: Google matches the searcher's language on Search, so the ideas are for every language.
 */
export function GoogleKeywordIdeasPanel({ campaignId, draft, pausedKeys, onPick }: { campaignId: string; draft: TargetingDraft; pausedKeys?: ReadonlySet<string>; onPick: (k: DraftKeyword) => void }) {
  // Started from the campaign's own keywords once; the person edits from there.
  const [words, setWords] = React.useState(() => seedWordsFromDraft(draft));
  const [url, setUrl] = React.useState("");
  const [matchTypes, setMatchTypes] = React.useState<Record<string, GoogleMatchType>>({});
  const request = keywordIdeasRequest({ words, url, language: "" }, draft);
  const ask = useMutation({ mutationFn: (input: typeof request.input) => googleAdsApi.getKeywordIdeas(campaignId, input) });
  const result = ask.data;
  // Built once per list, not per idea: a campaign may hold thousands of keywords.
  const keywordKeys = React.useMemo(() => new Set(draft.keywords.map(keywordKey)), [draft.keywords]);
  const stale = !!result && !sameIdeasRequest(ask.variables, request.input);
  const rows = React.useMemo(
    () => (result?.ideas ?? []).map((idea) => {
      const pickKey = foldKeyword(idea.text).toLowerCase();
      const matchType = matchTypes[pickKey] ?? GOOGLE_DEFAULT_MATCH_TYPE;
      return { idea, pickKey, matchType, problem: ideaAddProblem(idea, matchType, draft, keywordKeys, pausedKeys) };
    }),
    [result, matchTypes, draft, keywordKeys, pausedKeys],
  );
  const more = result ? googleIdeasMoreSentence(result.ideas.length, result.totalSize) : null;

  return (
    <div className="space-y-2" data-slot="google-keyword-ideas">
      <b className="block font-medium">{GOOGLE_IDEAS_TITLE}</b>
      <span className="block text-micro text-muted-foreground">{GOOGLE_IDEAS_ATTRIBUTION}</span>
      <form className="flex flex-wrap items-start gap-2" onSubmit={(e) => { e.preventDefault(); if (!request.problem && !ask.isPending) ask.mutate(request.input); }}>
        <Input aria-label="Google ideas words to start from" value={words} placeholder="Words to start from, separated by commas" maxLength={2000} className={INPUT_CLS} onValueChange={setWords} />
        <Input aria-label="Google ideas page of your site" value={url} placeholder="A page of your site (optional)" maxLength={2048} className={INPUT_CLS} onValueChange={setUrl} />
        <SdkButton type="submit" aria-label="Get ideas from Google" className={SMALL_BTN_CLS} disabled={ask.isPending || !!request.problem}>{ask.isPending ? "Asking Google..." : "Get ideas from Google"}</SdkButton>
      </form>
      {request.placesNote && <span className="block text-micro text-muted-foreground">{request.placesNote}</span>}
      {request.problem && (words || url) && <span className="block text-micro text-muted-foreground">{request.problem}</span>}
      {ask.isError && <span role="alert" className="block text-micro text-destructive-on-tint">{googleKeywordIdeasErrorMessage(ask.error, "Google Ads didn't send keyword ideas. Try again in a moment.")}</span>}
      {result && (result.ideas.length === 0 ? (
        <span className="block text-muted-foreground">Google has no keyword ideas for these. Try other words or another page.</span>
      ) : (
        <>
          <span className="block text-micro text-muted-foreground">{GOOGLE_IDEAS_FIGURES_NOTE}</span>
          {stale && <span className="block text-micro text-muted-foreground">These ideas are for your earlier words, page or places. Ask Google again for the current ones.</span>}
          {more && <span className="block text-micro text-muted-foreground">{more}</span>}
          <ul className="max-h-80 space-y-2 overflow-y-auto">
            {rows.map(({ idea, pickKey, matchType, problem }, i) => {
              const figures = [googleIdeaSearchesSentence(idea), googleIdeaCompetitionLabel(idea), googleIdeaBidRange(idea, result.currencyCode)].filter(Boolean);
              const added = problem === GOOGLE_IDEA_ALREADY_ADDED;
              return (
                <li key={`${i}:${idea.text}`} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1">
                    {idea.text}
                    {figures.length > 0 && <span className="block text-micro text-muted-foreground">{figures.join(" · ")}</span>}
                    {problem && !added && <span className="block text-micro text-muted-foreground">{problem}</span>}
                  </span>
                  <ChoiceSelect label={`Google match type for idea ${idea.text}`} items={GOOGLE_MATCH_TYPES.map((m) => ({ value: m.value, label: m.label }))} value={matchType} onChange={(v) => setMatchTypes((m) => ({ ...m, [pickKey]: v as GoogleMatchType }))} />
                  <SdkButton aria-label={`Google add idea ${idea.text} as keyword`} className={SMALL_BTN_CLS} disabled={stale || !!problem} title={stale ? "Ask Google again for your current words, page or places." : (problem ?? undefined)} onClick={() => onPick(ideaAsKeyword(idea, matchType))}>{added ? "Added" : "Add as keyword"}</SdkButton>
                </li>
              );
            })}
          </ul>
        </>
      ))}
    </div>
  );
}
