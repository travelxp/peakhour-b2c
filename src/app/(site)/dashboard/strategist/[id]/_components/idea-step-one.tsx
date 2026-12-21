"use client";

import Link from "next/link";
import { useLocale } from "@/hooks/use-locale";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import { CONTENT_PLAN } from "@/lib/content-nav";
import { FORMAT_WORD, cameFrom, strengthWord } from "../_lib/idea-view";
import type { IdeaDetail } from "./shared";

/** Step 1: the idea in plain rows. Only rows the idea has are shown; a row is a question and its answer, nothing to fill in. */
export function IdeaStepOne({ idea }: { idea: IdeaDetail }) {
  const { formatDate } = useLocale();
  const kind = [idea.contentFormat ? FORMAT_WORD[idea.contentFormat] : null, idea.contentType, idea.sector].filter(Boolean).join(" · ");
  const dates = [idea.updatedAt ? `Changed ${formatDate(idea.updatedAt)}` : null, idea.targetDate ? `aim for ${formatDate(idea.targetDate)}` : null, idea.scheduledAt ? `goes out ${formatDate(idea.scheduledAt)}` : null].filter(Boolean).join(" · ");
  const rows: Array<{ k: string; v: React.ReactNode; x?: React.ReactNode }> = [
    { k: "Came from", v: <>{cameFrom(idea)}{idea.reasonLine ? <span className="block text-muted-foreground">{idea.reasonLine}</span> : null}</>, x: idea.forEvent ? <Button asChild size="sm" variant="ghost"><Link href={`${CONTENT_PLAN}/holidays`}>See the date</Link></Button> : undefined },
  ];
  if (idea.targetAudience) rows.push({ k: "For", v: idea.targetAudience });
  if (idea.angle) rows.push({ k: "Angle", v: idea.angle });
  if (kind) rows.push({ k: "Kind of writing", v: kind });
  if (idea.channels?.length) rows.push({ k: "Channels that suit it", v: <span className="flex flex-wrap gap-x-3 gap-y-1">{idea.channels.map((c) => <ChannelLogo key={c} channel={c} showName />)}</span> });
  if (idea.aiScore != null) rows.push({ k: "How strong an idea", v: <><b>{strengthWord(idea.aiScore)}</b><span className="text-muted-foreground"> · {idea.aiScore} out of 10{idea.priority ? ` · priority ${idea.priority} of 5` : ""}</span></> });
  else if (idea.priority) rows.push({ k: "How strong an idea", v: <span className="text-muted-foreground">Priority {idea.priority} of 5</span> });
  if (dates) rows.push({ k: "Dates", v: dates });
  if (idea.tags?.length) rows.push({ k: "Labels", v: <span className="flex flex-wrap gap-1.5">{idea.tags.map((t) => <StatusPill key={t} tone="med">{t}</StatusPill>)}</span> });
  if (idea.notes) rows.push({ k: "Notes", v: <span className="whitespace-pre-wrap">“{idea.notes}”</span> });
  return (
    <dl className="divide-y rounded-lg border bg-card text-sm">
      {rows.map((r) => (
        <div key={r.k} className="grid grid-cols-[8rem_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-2.5 max-sm:grid-cols-1 max-sm:gap-y-0.5">
          <dt className="text-muted-foreground">{r.k}</dt>
          <dd>{r.v}</dd>
          <dd className="max-sm:order-last">{r.x}</dd>
        </div>
      ))}
    </dl>
  );
}

