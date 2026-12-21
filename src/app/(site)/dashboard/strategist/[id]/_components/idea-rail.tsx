"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { channelName } from "@/lib/channel-catalogue";
import { CONTENT_CREATE } from "@/lib/content-nav";
import { getVoiceCards } from "@/lib/api/content";
import { cn } from "@/lib/utils";
import { factsOf, type Fact } from "../_lib/idea-view";
import { mapNewsletterVoiceCard, type IdeaDetail } from "./shared";

function RailCard({ id, title, aside, children }: { id: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex items-baseline gap-2">
        <h2 id={id} tabIndex={-1} className="font-display text-[0.9375rem] font-semibold outline-none">{title}</h2>
        {aside ? <span className="ml-auto text-sm text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

const MARK_CLASS: Record<Fact["tone"], string> = { warn: "bg-warning/15 text-warning-on-tint", ok: "bg-success/15 text-success-on-tint", plain: "bg-muted text-muted-foreground" };
const MARK_WORD: Record<Fact["mark"], string> = { "?": "No source found", "✓": "Checked", "≈": "Worked out" };

/** Facts in this draft: each claim with a mark (✓ checked, ≈ worked out, ? no source found). The word is in the row too, so the mark is never the only signal. */
export function FactsCard({ idea }: { idea: IdeaDetail }) {
  const facts = factsOf(idea);
  return (
    <RailCard id="idea-facts" title="Facts in this draft" aside={facts.length || undefined}>
      {facts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{idea.content?.html ? "This draft makes no claims that need a source." : "Facts show here once the draft is written."}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {facts.map((f, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <span aria-hidden className={cn("mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold", MARK_CLASS[f.tone])}>{f.mark}</span>
              <span className="min-w-0">
                <b className="font-medium">{f.claim}</b>
                <span className="block text-muted-foreground"><span className="sr-only">{MARK_WORD[f.mark]}. </span>{f.sourceUrl ? <a className="underline" href={f.sourceUrl} target="_blank" rel="noopener noreferrer">{f.note}</a> : f.note}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </RailCard>
  );
}

/** Writing check: the score out of 10 and the editor's note, as already saved by "Check the writing" in Step 3. */
export function WritingCheckCard({ idea }: { idea: IdeaDetail }) {
  const score = idea.content?.qualityScore;
  const notes = idea.content?.qualityNotes;
  return (
    <RailCard id="idea-check" title="Writing check" aside={score != null ? <StatusPill tone={score >= 9 ? "ok" : score >= 7 ? "high" : "crit"}>{score} out of 10</StatusPill> : undefined}>
      {score == null ? <p className="text-sm text-muted-foreground">Not checked yet. Use Check the writing under the draft.</p> : notes ? <p className="text-sm text-muted-foreground">“{notes}”</p> : <p className="text-sm text-muted-foreground">No note came with the score.</p>}
    </RailCard>
  );
}

/** Sounds like you: the saved voice for this kind of writing, read-only here; it is changed in Drive > Brand. */
export function VoiceCard() {
  const q = useQuery({ queryKey: ["voice-cards", "newsletter"], queryFn: () => getVoiceCards({ channel: "newsletter" }), staleTime: 300_000 });
  const v = mapNewsletterVoiceCard(q.data);
  return (
    <RailCard id="idea-voice" title="Sounds like you">
      {q.isError ? (
        <ErrorState what="your voice" onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">Loading your voice…</p>
      ) : !v ? (
        <p className="text-sm text-muted-foreground">Peakhour has not learned your voice yet. It does after a few posts.</p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {v.toneAdjectives.length ? `${v.toneAdjectives.slice(0, 4).join(", ")}. ` : ""}
          {v.signaturePhrases.length ? `Says ${v.signaturePhrases.slice(0, 2).map((p) => `“${p}”`).join(", ")}. ` : ""}
          {v.avoidPhrases.length ? `Avoids ${v.avoidPhrases.slice(0, 3).map((p) => `“${p}”`).join(", ")}.` : ""}
        </p>
      )}
      <Button asChild size="sm" variant="ghost" className="self-start"><Link href="/dashboard/drive?tab=brand">Change your voice</Link></Button>
    </RailCard>
  );
}

/** Use it elsewhere: the other channels that suit this idea, and one press to start a post from it. */
export function ElsewhereCard({ idea }: { idea: IdeaDetail }) {
  const others = (idea.channels ?? []).filter((c) => !["newsletter", "beehiiv", "email"].includes(c.toLowerCase()));
  if (others.length === 0) return null;
  const href = `${CONTENT_CREATE}?text=${encodeURIComponent(idea.title)}&label=${encodeURIComponent(idea.title)}`;
  return (
    <RailCard id="idea-else" title="Use it elsewhere">
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        This idea also suits {others.map((c, n) => <span key={c} className="inline-flex items-center gap-1">{n > 0 ? (n === others.length - 1 ? "and " : ", ") : null}<ChannelLogo channel={c} size={14} label={channelName(c)} showName /></span>)}.
      </p>
      <Button asChild size="sm" className="self-start"><Link href={href}>Make a post from it</Link></Button>
    </RailCard>
  );
}
