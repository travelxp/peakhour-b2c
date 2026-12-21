"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { ApiError } from "@/lib/api";
import { audienceLibraryApi } from "@/lib/api/audiences";
import { useAudienceSets } from "@/hooks/use-audience-library";
import { useAuth } from "@/providers/auth-provider";
import { AUDIENCE_NOT_FOUND_NOTE, AUDIENCE_UNREADABLE_NOTE, audienceIdFromParam, isChoosable, presetFromSet, type AudiencePreset } from "@/lib/campaign-audience-preset";
import { PillButton } from "./sdk-controls";

/** What New campaign knows about the audience it was opened with (or the one the person then picked). */
export interface AudienceChoice {
  /** The set to put in the plan's "Who sees it"; undefined when none, or when the one asked for cannot be used. */
  id: string | undefined;
  /** True while the set is still being read: a draft made now would lose it. */
  pending: boolean;
  /** The line + Change control, or null when there is nothing to say. */
  node: React.ReactNode;
}

/** `?audience=<id>` on New campaign. The set is read from the business-scoped api, so another business's id is refused there, not trusted here. */
export function useCampaignAudience(rawParam: string | null | undefined, xConnected: boolean): AudienceChoice {
  const { business } = useAuth();
  const urlId = audienceIdFromParam(rawParam);
  // The person's own choice, kept only for the link it was made on (the same page opened from another audience follows that link).
  const [own, setOwn] = React.useState<{ forId: string | undefined; id: string | null } | undefined>();
  const choice = own && own.forId === urlId ? own.id : undefined;
  const wanted = choice === undefined ? urlId : (choice ?? undefined);
  const [changing, setChanging] = React.useState(false);

  const q = useQuery({
    queryKey: ["audience-set", business?._id ?? "none", wanted ?? "none"],
    queryFn: () => audienceLibraryApi.getSet(wanted!),
    enabled: !!wanted,
    retry: false, // a failed read says so, with Try again; a 404 is an answer
  });

  const notFound = q.error instanceof ApiError && q.error.status === 404;
  const view: AudiencePreset | undefined = q.data ? presetFromSet(q.data.set, xConnected) : undefined;
  const usable = view?.kind === "use" ? view.id : undefined;
  const pending = !!wanted && q.isPending;

  const note = !wanted ? null : q.isError ? (notFound ? AUDIENCE_NOT_FOUND_NOTE : AUDIENCE_UNREADABLE_NOTE) : view?.kind === "ignore" ? view.note : null;
  // A link with an id that is not an id says so too, rather than silently dropping it.
  const badLink = !!rawParam && !urlId && choice === undefined;

  const node = (wanted || badLink || changing || choice === null) ? (
    <div data-testid="audience-chosen" className="space-y-2 text-sm">
      {pending && <p role="status" className="text-muted-foreground">Reading your audience</p>}
      {view?.kind === "use" && (
        <>
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Reaching</span>
            <span className="rounded-md bg-brand-soft px-2 py-0.5 text-brand-ink">{view.name}</span>
            <Button aria-label="Change the audience" onClick={() => setChanging((v) => !v)} className="rounded-md border px-2 py-0.5 text-xs outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">Change</Button>
          </p>
          {view.notes.map((n) => <p key={n} className="text-micro text-muted-foreground">{n}</p>)}
        </>
      )}
      {badLink && <p role="status" className="text-muted-foreground">That link did not name an audience, so none was added.</p>}
      {note && (
        <p role="status" className="text-muted-foreground">
          {note}{" "}
          {q.isError && !notFound && <Button onClick={() => void q.refetch()} className="rounded-md border px-2 py-0.5 text-xs outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">Try again</Button>}{" "}
          <Button onClick={() => setChanging(true)} className="rounded-md border px-2 py-0.5 text-xs outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">Pick an audience</Button>
        </p>
      )}
      {!wanted && choice === null && <p className="flex flex-wrap items-center gap-2 text-muted-foreground">No audience chosen. Peakhour describes who sees the ads. <Button onClick={() => setChanging(true)} className="rounded-md border px-2 py-0.5 text-xs outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">Choose one</Button></p>}
      {changing && (
        <AudienceChooser current={usable} onChoose={(id) => { setOwn({ forId: urlId, id }); setChanging(false); }} onClose={() => setChanging(false)} />
      )}
    </div>
  ) : null;

  return { id: usable, pending, node };
}

/** The library's audiences as pills, to change the one on the plan. Mounted only when it is needed, so the library is read only then. */
function AudienceChooser({ current, onChoose, onClose }: { current: string | undefined; onChoose: (id: string | null) => void; onClose: () => void }) {
  const sets = useAudienceSets({});
  const choosable = (sets.data?.sets ?? []).filter(isChoosable).slice(0, 12);
  return (
    <div className="space-y-2 rounded-lg border p-3">
      {sets.isError ? (
        <p role="alert" className="text-destructive-on-tint">We could not read your audiences just now. <Button onClick={() => void sets.refetch()} className="rounded-md border px-2 py-0.5 text-xs">Try again</Button></p>
      ) : !sets.data ? (
        <p className="text-muted-foreground">Loading your audiences</p>
      ) : choosable.length === 0 ? (
        <p className="text-muted-foreground">You have no audiences to choose from yet.</p>
      ) : (
        <div role="group" aria-label="Audiences" className="flex flex-wrap gap-2">
          {choosable.map((s) => (
            <PillButton key={s.id} aria-label={`Audience: ${s.name}`} pressed={current === s.id} onPressedChange={() => onChoose(s.id)}>{s.name}</PillButton>
          ))}
          <PillButton aria-label="No audience" pressed={current === undefined} onPressedChange={() => onChoose(null)} dashed>No audience</PillButton>
        </div>
      )}
      <Button onClick={onClose} className="rounded-md border px-2 py-0.5 text-xs outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">Close</Button>
    </div>
  );
}
