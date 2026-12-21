"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { ApiError } from "@/lib/api";
import { audienceLibraryApi, type AudienceSet } from "@/lib/api/audiences";
import { useAudienceSets } from "@/hooks/use-audience-library";
import { useAuth } from "@/providers/auth-provider";
import { AUDIENCE_BAD_LINK_NOTE, AUDIENCE_NOT_FOUND_NOTE, AUDIENCE_UNREADABLE_NOTE, audienceIdFromParams, isChoosable, presetFromSet, type AudiencePreset } from "@/lib/campaign-audience-preset";
import { PillButton } from "./sdk-controls";

/** How long a read of the audience may hold up drafting: the draft never depends on it. */
export const AUDIENCE_READ_MS = 5000;
const PAGE = 12;
/** The api's own ceiling on `limit` for the library list: more is refused, so Show more stops here and the search takes over. */
export const AUDIENCE_LIST_MAX = 50;

/** The caller's signal joined with the read's own time limit. `AbortSignal.any`/`timeout` where the runtime has them; otherwise one controller whose listener is removed in `done`. */
export function readSignal(outer: AbortSignal): { signal: AbortSignal; done: () => void } {
  if (typeof AbortSignal.any === "function" && typeof AbortSignal.timeout === "function") return { signal: AbortSignal.any([outer, AbortSignal.timeout(AUDIENCE_READ_MS)]), done: () => {} };
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  outer.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(onAbort, AUDIENCE_READ_MS);
  return { signal: ctl.signal, done: () => { clearTimeout(timer); outer.removeEventListener("abort", onAbort); } };
}
const SMALL_BTN = "rounded-md border px-2 py-0.5 text-xs outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring";

/** What New campaign knows about the audience it was opened with (or the one the person then picked). */
export interface AudienceChoice {
  /** The set to put in the plan's "Who sees it"; undefined when none, or when the one asked for cannot be used. */
  id: string | undefined;
  /** True while the set is being read (at most `AUDIENCE_READ_MS`); drafting waits no longer than that. */
  pending: boolean;
  /** The line + Change control, or null when there is nothing to say. */
  node: React.ReactNode;
}

/**
 * `?audience=<id>` on New campaign (`all` is `params.getAll("audience")`). The set is read from the business-scoped api, so another
 * business's id is refused there, not trusted here. `connected`: the settings channels that are connected (undefined while not known).
 */
export function useCampaignAudience(all: readonly string[], connected: readonly string[] | undefined): AudienceChoice {
  const { business } = useAuth();
  const urlId = audienceIdFromParams(all);
  // The person's own choice, kept only for the link it was made on (the same page opened from another audience follows that link).
  const linkKey = all.join(",");
  const [own, setOwn] = React.useState<{ forLink: string; id: string | null } | undefined>();
  const choice = own && own.forLink === linkKey ? own.id : undefined;
  const wanted = choice === undefined ? urlId : (choice ?? undefined);
  const [changing, setChanging] = React.useState(false);

  const q = useQuery({
    queryKey: ["audience-set", business?._id ?? "none", wanted ?? "none"],
    queryFn: async ({ signal }) => {
      // A slow read is cut off after a few seconds: the page then says it could not read the audience, and drafting goes on without it.
      const { signal: s, done } = readSignal(signal);
      try { return await audienceLibraryApi.getSet(wanted!, s); } finally { done(); }
    },
    enabled: !!wanted,
    retry: false, // a failed read says so, with Try again; a 404 is an answer
  });

  const notFound = q.error instanceof ApiError && q.error.status === 404;
  const view: AudiencePreset | undefined = q.data ? presetFromSet(q.data.set, connected) : undefined;
  const usable = view?.kind === "use" ? view.id : undefined;
  // A retry (Try again) is a read too: drafting waits for it no longer than the cut-off, and Skip is there.
  const pending = !!wanted && (q.isPending || q.isFetching);

  const note = !wanted ? null : q.isError ? (notFound ? AUDIENCE_NOT_FOUND_NOTE : AUDIENCE_UNREADABLE_NOTE) : view?.kind === "ignore" ? view.note : null;
  // A link that does not name exactly one audience says so, rather than silently dropping it.
  const badLink = all.length > 0 && !urlId && choice === undefined;

  const node = (wanted || badLink || changing || choice === null) ? (
    <div data-testid="audience-chosen" className="space-y-2 text-sm">
      {pending && (
        <p role="status" className="flex flex-wrap items-center gap-2 text-muted-foreground">
          Reading your audience
          <Button onClick={() => setOwn({ forLink: linkKey, id: null })} className={SMALL_BTN}>Skip, no audience</Button>
        </p>
      )}
      {view?.kind === "use" && (
        <>
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Reaching</span>
            <span className="rounded-md bg-brand-soft px-2 py-0.5 text-brand-ink">{view.name}</span>
            <Button aria-label="Change the audience" onClick={() => setChanging((v) => !v)} className={SMALL_BTN}>Change</Button>
          </p>
          {view.notes.map((n) => <p key={n} className="text-micro text-muted-foreground">{n}</p>)}
        </>
      )}
      {badLink && <p role="status" className="text-muted-foreground">{AUDIENCE_BAD_LINK_NOTE}</p>}
      {note && (
        <p role="status" className="text-muted-foreground">
          {note}{" "}
          {q.isError && !notFound && <Button onClick={() => void q.refetch()} className={SMALL_BTN}>Try again</Button>}{" "}
          <Button onClick={() => setChanging(true)} className={SMALL_BTN}>Pick an audience</Button>
        </p>
      )}
      {!wanted && choice === null && <p className="flex flex-wrap items-center gap-2 text-muted-foreground">No audience chosen. Peakhour describes who sees the ads. <Button onClick={() => setChanging(true)} className={SMALL_BTN}>Choose one</Button></p>}
      {changing && (
        <AudienceChooser
          current={q.data?.set}
          currentUsable={usable}
          none={!wanted || (!pending && !usable)}
          connected={connected}
          onChoose={(id) => { setOwn({ forLink: linkKey, id }); setChanging(false); }}
          onClose={() => setChanging(false)}
        />
      )}
    </div>
  ) : null;

  return { id: usable, pending, node };
}

/**
 * The library's audiences as pills, to change the one on the plan. Mounted only when needed, so the library is read only then.
 * Searches the library and shows more on request; the current audience is always in the list. A set that no connected channel can use yet is shown, disabled, as "not checked yet".
 */
function AudienceChooser({ current, currentUsable, none, connected, onChoose, onClose }: { current: AudienceSet | undefined; currentUsable: string | undefined; none: boolean; connected: readonly string[] | undefined; onChoose: (id: string | null) => void; onClose: () => void }) {
  const [text, setText] = React.useState("");
  const [term, setTerm] = React.useState("");
  const [limit, setLimit] = React.useState(PAGE);
  const termNow = React.useRef("");
  // Only a changed search starts the list over; the debounce firing on its own must not undo a Show more.
  React.useEffect(() => { const t = setTimeout(() => { const next = text.trim(); if (next === termNow.current) return; termNow.current = next; setTerm(next); setLimit(PAGE); }, 250); return () => clearTimeout(t); }, [text]);
  const sets = useAudienceSets({ ...(term ? { q: term } : {}), limit: Math.min(limit, AUDIENCE_LIST_MAX) });
  const fetched = sets.data?.sets ?? [];
  const listed = fetched.filter(isChoosable);
  // The one already on the plan is always there, even when the page or the search does not reach it.
  const shown = current && currentUsable && !listed.some((s) => s.id === current.id) ? [current, ...listed] : listed;
  const total = sets.data?.total ?? fetched.length;
  const more = Math.max(0, total - fetched.length);
  const atCap = limit >= AUDIENCE_LIST_MAX;
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <Input aria-label="Search your audiences" value={text} onValueChange={setText} placeholder="Search your audiences" maxLength={80} className="w-full rounded-md border bg-background px-3 py-1.5 text-sm" />
      {sets.isError ? (
        <p role="alert" className="text-destructive-on-tint">We could not read your audiences just now. <Button onClick={() => void sets.refetch()} className={SMALL_BTN}>Try again</Button></p>
      ) : !sets.data ? (
        <p className="text-muted-foreground">Loading your audiences</p>
      ) : (
        <>
          {shown.length === 0 && <p className="text-muted-foreground">{term ? "No audience matches." : "You have no audiences to choose from yet."}</p>}
          <div role="group" aria-label="Audiences" className="flex flex-wrap gap-2">
            {shown.map((s) => {
              const ok = presetFromSet(s, connected).kind === "use";
              return (
                <PillButton key={s.id} aria-label={`Audience: ${s.name}${ok ? "" : ", not checked yet"}`} pressed={currentUsable === s.id} disabled={!ok} onPressedChange={() => onChoose(s.id)}>
                  {s.name}{ok ? "" : " (not checked yet)"}
                </PillButton>
              );
            })}
            <PillButton aria-label="No audience" pressed={none} onPressedChange={() => onChoose(null)} dashed>No audience</PillButton>
          </div>
          {more > 0 && (
            <p className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
              {more} more {more === 1 ? "audience" : "audiences"}. Search to find {atCap ? "them" : "one, or"}
              {!atCap && <Button onClick={() => setLimit((n) => Math.min(n + PAGE, AUDIENCE_LIST_MAX))} className={SMALL_BTN}>Show more</Button>}
            </p>
          )}
        </>
      )}
      <Button onClick={onClose} className={SMALL_BTN}>Close</Button>
    </div>
  );
}
