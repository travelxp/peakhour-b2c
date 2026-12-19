"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, Calendar, FileText, Globe, Image as ImageIcon, MapPin, Megaphone, MessageSquare, MoreHorizontal, Package, PenLine, Percent, Star, Tag, UserRound, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { DoNextJobWire, DoNextSourceId } from "@/lib/api/do-next";
import { canIgnore, laterBlocked, laterWordOf } from "@/lib/do-next-words";
import { DO_NEXT_SHOWN, lateWords } from "@/lib/home-v2";
import { ChannelLogo } from "./channel-logo";
import { ErrorState, LoadingState } from "./page-states";
import { StatusPill } from "./status-pill";

const CHANNEL_ICON: Record<string, string> = { ig: "instagram", fb: "facebook", li: "linkedin", xx: "x", wa: "whatsapp" };
const GLYPH: Record<string, LucideIcon> = { lead: UserRound, chat: MessageSquare, star: Star, box: Package, post: PenLine, img: ImageIcon, ads: Megaphone, pin: MapPin, page: FileText, tag: Tag, book: BookOpen, offer: Percent, web: Globe };

/** The row's icon: an app's own logo for an app, a plain glyph for everything else. Decorative: the title says what it is. */
export function JobIcon({ icon }: { icon: string }) {
  const channel = CHANNEL_ICON[icon];
  const Glyph = GLYPH[icon] ?? Calendar;
  return (
    <span aria-hidden className="grid size-[30px] flex-none place-items-center rounded-lg bg-muted">
      {channel ? <ChannelLogo channel={channel} /> : <Glyph className="size-4" strokeWidth={1.6} />}
    </span>
  );
}

const SOURCE_WORDS: Record<DoNextSourceId, string> = {
  approvals: "approvals",
  fixes: "things that need fixing",
  inbox: "Inbox",
  leads: "leads",
  comments: "comments",
  reviews: "Google reviews",
  growth: "ad changes",
  suggestions: "suggestions",
  presence: "Presence",
  gaps: "listing score tips",
};

/** The level in words, so the colour is never the only signal. */
const LEVEL_WORD = { urgent: "Urgent", high: "High", quick: "Quick", recommended: "Recommended" } as const;
const LEVEL_TONE = { urgent: "crit", high: "high", quick: "info", recommended: "ok" } as const;

/** "Inbox didn't load, so waiting chats may be missing." Pure so the words are tested. */
export function failedBanner(failed: readonly DoNextSourceId[]): string | null {
  if (failed.length === 0) return null;
  const names = failed.map((f) => SOURCE_WORDS[f] ?? f);
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} didn't load, so some jobs may be missing.`;
}

export interface DoNextListProps {
  title: string;
  jobs: readonly DoNextJobWire[];
  status: "ok" | "error" | "loading";
  failed?: readonly DoNextSourceId[];
  onRetry?: () => void;
  onAction: (job: DoNextJobWire, action: "later" | "ignore") => void;
  /** Offered after the five shown jobs. */
  limit?: number;
  /** What to say when nothing is waiting (and every source was read). */
  emptyText?: string;
  now?: Date;
  locale?: string;
  className?: string;
  /** Say each row's level (Urgent, High, Quick, Recommended) and, for a business with several places, its place. The Presence page asks for it. */
  showLevels?: boolean;
  /** A line under the rows (what Later and Ignore do). */
  footnote?: string;
  /** The person's time zone, for the date a Presence row's Do later says. */
  timeZone?: string;
}

/**
 * Do next (Home) and Needs you (Content home): one row per job with an icon, the bold time words, the context, ONE button and a "More" menu.
 * Do later is offered on every row; Ignore on every row except one where a person is waiting or something is broken. A source that failed is
 * said in a banner with Try again, and a list that could not be read is never "Nothing is waiting on you.".
 * Example: `<DoNextList title="Do next" jobs={d.jobs} status={d.status} failed={d.failed} onRetry={d.refetch} onAction={act} />`
 */
export function DoNextList({ title, jobs, status, failed = [], onRetry, onAction, limit = DO_NEXT_SHOWN, emptyText = "Nothing is waiting on you.", now, locale, className, showLevels = false, footnote, timeZone }: DoNextListProps) {
  const [all, setAll] = React.useState(false);
  const at = now ?? new Date();
  const shown = all ? jobs : jobs.slice(0, limit);
  const banner = failedBanner(failed);
  return (
    <section data-slot="do-next-list" aria-label={title} className={cn("flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5", className)}>
      <h2 className="font-display text-[0.9375rem] font-semibold">{title}</h2>
      {status === "loading" ? (
        <LoadingState shape="list" label={`Loading ${title.toLowerCase()}`} className="[&>div]:border-0 [&>div]:p-0" />
      ) : status === "error" ? (
        <ErrorState what={title.toLowerCase()} reason="This is a problem reading it, not an empty list." onRetry={onRetry} />
      ) : (
        <>
          {banner ? (
            <div role="status" className="flex items-center gap-2.5 rounded-lg bg-warning/10 px-3 py-2 text-sm" data-slot="do-next-failed">
              <span className="flex-1">{banner}</span>
              {onRetry ? (
                <Button type="button" size="sm" variant="outline" onClick={onRetry}>
                  Try again
                </Button>
              ) : null}
            </div>
          ) : null}
          {jobs.length === 0 && !banner ? <p className="py-0.5 text-sm">{emptyText}</p> : null}
          {jobs.length === 0 && banner ? <p className="py-0.5 text-sm text-muted-foreground">We could not check everything just now.</p> : null}
          {jobs.length > 0 ? (
            <ul className="flex flex-col">
              {shown.map((j) => (
                <JobRow key={j.key} job={j} now={at} locale={locale} onAction={onAction} showLevels={showLevels} timeZone={timeZone} />
              ))}
            </ul>
          ) : null}
          {footnote && jobs.length > 0 ? <p className="text-micro text-muted-foreground">{footnote}</p> : null}
          {jobs.length > limit ? (
            <Button type="button" size="sm" variant="outline" className="self-start" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? "Show fewer" : `Show ${jobs.length - limit} more`}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}

function JobRow({ job, now, locale, onAction, showLevels, timeZone }: { job: DoNextJobWire; now: Date; locale?: string; onAction: DoNextListProps["onAction"]; showLevels: boolean; timeZone?: string }) {
  const late = lateWords(job, now, locale);
  return (
    <li className="flex flex-wrap items-center gap-2.5 border-t py-2.5 text-sm first:border-t-0 max-[560px]:gap-y-1.5" data-job={job.key}>
      <JobIcon icon={job.icon} />
      <span className="flex min-w-44 flex-1 flex-col gap-px max-[560px]:basis-[calc(100%-90px)]">
        <span className="font-semibold">
          {showLevels && job.workLevel ? <StatusPill tone={LEVEL_TONE[job.workLevel]} className="mr-2 align-middle">{LEVEL_WORD[job.workLevel]}</StatusPill> : null}
          {job.title}
        </span>
        {showLevels && job.place ? <span data-slot="do-next-place" className="text-micro font-medium text-foreground">{job.place}</span> : null}
        {late || job.meta ? (
          <span className="text-micro text-muted-foreground">
            {late ? <span className="font-semibold text-warning-on-tint">{late}</span> : null}
            {late && job.meta ? " · " : null}
            {job.meta}
          </span>
        ) : null}
      </span>
      <Button asChild size="sm" variant="outline" className="max-[560px]:order-3 max-[560px]:ml-[42px]">
        <Link href={job.href} aria-label={`${job.verb}: ${job.title}`}>
          {job.verb}
        </Link>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="icon" variant="ghost" className="size-7" aria-label={`More: ${job.title}`}>
            <MoreHorizontal className="size-4" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={laterBlocked(job, now)} onSelect={() => onAction(job, "later")}>
            Do later <span className="ml-auto pl-4 text-micro text-muted-foreground">{laterWordOf(job, now, timeZone)}</span>
          </DropdownMenuItem>
          {canIgnore(job.cls) ? <DropdownMenuItem onSelect={() => onAction(job, "ignore")}>Ignore</DropdownMenuItem> : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
