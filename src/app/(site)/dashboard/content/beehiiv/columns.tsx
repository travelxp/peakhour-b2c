"use client";

import Link from "next/link";
import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DataTableColumnHeader } from "@/components/molecules/data-table";
import { SENTIMENT_CONFIG, label } from "@/lib/content-labels";
import { formatDate } from "@/lib/locale";
import type { UserPreferences } from "@/lib/auth";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { channelName } from "@/lib/channel-catalogue";
import { BUCKET_LABEL, KIND_LABEL, STAYS_USEFUL, bucketOf, cannotReadReason } from "@/lib/newsletter-view";
import { adRatingText } from "./_components/old-issues";
import { ReadAgain } from "./_components/read-again";
import { WhyWord } from "./_components/why-word";

const FORMAT_OPTIONS = ["newsletter", "article", "advertorial", "pr"] as const;
type ContentFormat = (typeof FORMAT_OPTIONS)[number];

export interface Draft {
  _id: string;
  title: string;
  subtitle?: string;
  source: string;
  status: string;
  publishedAt: string;
  webUrl?: string;
  thumbnailUrl?: string;
  readingTimeMin?: number;
  /**
   * Set by the API when an automated pipeline (today: AI tagger hits
   * retry cap; future: deterministic preflight gates) determines no
   * further automated processing will help. Surfaced as an info icon
   * + tooltip next to "Not scored" in the Ad Score column so users
   * understand WHY a score will never appear rather than waiting
   * indefinitely. `code` is stable across businesses for analytics;
   * `message` is the human-readable, possibly business-contextual
   * tooltip text.
   */
  unprocessable?: {
    code:
      | "ai_persistent_failure"
      | "content_too_short"
      | "image_only"
      | "unsupported_language"
      | "duplicate_content"
      | "boilerplate_only"
      | "ai_no_extractable_tags";
    message: string;
    detectedAt: string;
  };
  tags: {
    sectors: { name: string; weight: number; rationale?: string }[];
    /**
     * TRUE when sectors were filled by the deterministic title-keyword
     * fallback rather than the AI (peakhour-api#402, mongo#147). The
     * column renders a small "auto" badge so users know this row's
     * sector tagging is synthetic and may need review. Cohort math
     * downstream already de-weights via the lower per-row `weight`.
     */
    sectorsDerived?: boolean;
    companies: { name: string; role: string; sentiment?: string }[];
    contentFormat?: ContentFormat;
    userOverriddenFormat?: boolean;
    contentType: string;
    contentTypeRationale?: string;
    /**
     * TRUE when contentType was filled by the deterministic source-derived
     * fallback (newsletter-class source → first taxonomy entry) rather than
     * the AI (peakhour-api#401, mongo#146). Same UX as sectorsDerived.
     */
    contentTypeDerived?: boolean;
    sentiment: string;
    sentimentRationale?: string;
    shelfLife: string;
    shelfLifeRationale?: string;
    urgency?: number;
    urgencyRationale?: string;
    /** Peakhour's guess, 1 to 10 (the stored range). Absent = "not rated": the model gave no score (never a made-up 5). */
    adPotentialScore?: number;
    adPotentialAngle?: string;
    /** Why the issue would make a good ad (the reason behind the guess). */
    adPotentialWhy?: string;
    topKeywords: string[];
    audienceRelevance: { segment: string; relevance: number }[];
  } | null;
  /**
   * Per-row platform-fit summary from the rules-based recommender
   * (peakhour-api PR-F.1: GET /library?includeRepurposeFit=true). Drives:
   *   - the Repurpose row-action button's colour (green/amber/grey)
   *   - the "Repurposable" filter chip (greenBand=true)
   *   - the platform-suitability rationale shown in the hover tooltip
   *
   * Absent when:
   *   - the api wasn't passed includeRepurposeFit (old callsites)
   *   - the business has zero connected channels
   *   - the draft has no `plainText` hydrated (conservative — don't
   *     score raw HTML; the persisting recommender re-scores when the
   *     user opens the sheet)
   */
  repurposeFit?: {
    topBand: "green" | "amber" | "grey";
    topChannel: string;
    topFitScore: number;
    topRationale: string;
    breakdown: { channel: string; band: "green" | "amber" | "grey"; fitScore: number }[];
  };
}

/** Kind: the first thing a person can change on an issue. It saves at once, and reading the issue again keeps the choice. */
export function KindSelect({ draftId, title, current, pinned }: { draftId: string; title: string; current?: ContentFormat; pinned?: boolean }) {
  const queryClient = useQueryClient();
  const [optimistic, setOptimistic] = useState<ContentFormat | undefined>(undefined);
  const value = optimistic ?? current;
  const mutation = useMutation({
    mutationFn: (next: ContentFormat) => api.patch(`/v1/content/library/${draftId}/format`, { contentFormat: next }),
    onMutate: (next) => setOptimistic(next),
    onError: () => toast.error("Couldn't change the kind. Nothing was changed."),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["content-library-all"] });
      void queryClient.invalidateQueries({ queryKey: ["newsletter-issue", draftId] });
      setOptimistic(undefined);
    },
  });
  const note = pinned ? "You chose this kind. Reading the issue again keeps it." : "Changing Kind saves at once. Reading the issue again keeps your choice.";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div onClick={(e) => e.stopPropagation()}>
          <Select value={value ?? ""} onValueChange={(v) => mutation.mutate(v as ContentFormat)}>
            <SelectTrigger aria-label={`Kind of ${title}`} className={`h-7 w-36 text-xs ${value ? "" : "text-muted-foreground italic"}`}>
              <SelectValue placeholder="Choose…" />
            </SelectTrigger>
            <SelectContent>
              {FORMAT_OPTIONS.map((f) => (
                <SelectItem key={f} value={f} className="text-xs">{KIND_LABEL[f]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs"><p>{note}</p></TooltipContent>
    </Tooltip>
  );
}

const FIT_WORD = { green: "Good fit", amber: "Could work", grey: "Not a fit" } as const;

/**
 * The Use it on cell: Reuse (opens the one writing sheet, which shows each channel's price before anything is written) and the best channel beside it.
 * Pressing the channel lists every channel with how well the issue fits. A row that cannot be read has nothing to reuse.
 */
function UseItOn({ draft, onReuse }: { draft: Draft; onReuse: (draftId: string) => void }) {
  if (!draft.tags) return <span className="text-xs text-muted-foreground">—</span>;
  const fit = draft.repurposeFit;
  const bandClass = fit?.topBand === "green" ? "text-success-on-tint" : fit?.topBand === "amber" ? "text-warning-on-tint" : "";
  return (
    <div className="flex items-center justify-end gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        className={`h-7 text-xs ${bandClass}`}
        onClick={(e) => { e.stopPropagation(); onReuse(draft._id); }}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label={`Reuse ${draft.title}`}
      >
        Reuse
      </Button>
      {fit ? (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="rounded-sm text-xs underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={`Every channel for ${draft.title}`}
            >
              {channelName(fit.topChannel)}
            </button>
          </PopoverTrigger>
          <PopoverContent className="max-w-sm text-sm" onClick={(e) => e.stopPropagation()}>
            <p className="font-medium">{channelName(fit.topChannel)}: {FIT_WORD[fit.topBand]}</p>
            {fit.topRationale ? <p className="mt-1 text-muted-foreground">{fit.topRationale}</p> : null}
            {fit.breakdown.length > 1 ? (
              <ul className="mt-2 space-y-0.5 border-t pt-2 text-xs">
                {fit.breakdown.map((b) => (
                  <li key={b.channel}>{channelName(b.channel)}: {FIT_WORD[b.band]}</li>
                ))}
              </ul>
            ) : null}
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}

/** The ad rating cell: a bar and the number, the model's reason on press; "Not rated" when the model gave none; the reason in words when the issue cannot be read. */
export function AdRatingCell({ draft }: { draft: Draft }) {
  const score = draft.tags?.adPotentialScore;
  if (score == null) {
    if (draft.unprocessable) {
      return <span className="text-xs text-muted-foreground">Not available</span>;
    }
    return <span className="text-xs text-muted-foreground">{draft.tags ? "Not rated" : "—"}</span>;
  }
  const color = score >= 8 ? "bg-success" : score >= 4 ? "bg-warning" : "bg-destructive";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Ad rating ${score} of 10, Peakhour's guess, for ${draft.title}`}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"><span className={`block h-full rounded-full ${color}`} style={{ width: `${score * 10}%` }} /></span>
          <span className="text-xs">{score}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="max-w-xs text-sm" onClick={(e) => e.stopPropagation()}>
        <p>{adRatingText(score)}</p>
        {draft.tags?.adPotentialWhy ? <p className="mt-1 text-muted-foreground">{draft.tags.adPotentialWhy}</p> : null}
      </PopoverContent>
    </Popover>
  );
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/**
 * The columns of the Issues list: Issue, Kind, About, Tone, Stays useful, Ad rating (guess), Sent, Use it on. One more, hidden, holds the group the status tabs filter on.
 * `onReuse` opens the one writing sheet for the row's issue.
 */
export function getContentColumns(prefs: UserPreferences | null, onReuse: (draftId: string) => void): ColumnDef<Draft, unknown>[] {
  const inSet = (row: { getValue: (id: string) => unknown }, id: string, value: unknown) => {
    if (!Array.isArray(value) || value.length === 0) return true;
    const rowValue = String(row.getValue(id)).toLowerCase();
    return value.some((v: string) => v.toLowerCase() === rowValue);
  };
  return [
    {
      accessorKey: "title",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Issue" />,
      cell: ({ row }) => (
        <div className="max-w-50 xl:max-w-xs 2xl:max-w-sm">
          <Link href={`/dashboard/content/beehiiv/${row.original._id}`} className="line-clamp-1 font-medium hover:underline" onClick={stop}>{row.original.title}</Link>
          {row.original.subtitle ? <span className="block line-clamp-1 text-xs text-muted-foreground">{row.original.subtitle}</span> : null}
          {row.original.unprocessable ? (
            <span className="block text-xs text-muted-foreground">{cannotReadReason(row.original.unprocessable.code, row.original.unprocessable.message)}</span>
          ) : null}
        </div>
      ),
      enableHiding: false,
    },
    {
      id: "contentFormat",
      accessorFn: (row) => row.tags?.contentFormat ?? "",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Kind" />,
      cell: ({ row }) => <KindSelect draftId={row.original._id} title={row.original.title} current={row.original.tags?.contentFormat} pinned={!!row.original.tags?.userOverriddenFormat} />,
      filterFn: (row, id, value) => inSet(row, id, value),
      enableSorting: false,
    },
    {
      id: "contentType",
      accessorFn: (row) => row.tags?.contentType ?? "",
      header: ({ column }) => <DataTableColumnHeader column={column} title="About" />,
      cell: ({ row }) => {
        const t = row.original.tags;
        if (!t) return <span className="text-xs text-muted-foreground">—</span>;
        const derived = t.contentTypeDerived === true;
        const sectors = t.sectors ?? [];
        const sectorsDerived = t.sectorsDerived === true;
        return (
          <div className="flex min-w-32 flex-col gap-0.5 text-xs" onClick={stop}>
            <span className="font-medium">
              {t.contentType ? <WhyWord why={t.contentTypeRationale} name={label(undefined, t.contentType)}>{label(undefined, t.contentType)}</WhyWord> : "—"}
            </span>
            {sectors.length > 0 ? (
              <span className="text-muted-foreground">
                {sectors.slice(0, 2).map((s, i) => (
                  <span key={s.name}>{i > 0 ? ", " : ""}<WhyWord why={sectorsDerived ? null : s.rationale} name={label(undefined, s.name)}>{label(undefined, s.name)}</WhyWord></span>
                ))}
              </span>
            ) : null}
            {derived || sectorsDerived ? (
              <span className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
                Guessed from the title
                <ReadAgain draftId={row.original._id} title={row.original.title} />
              </span>
            ) : null}
          </div>
        );
      },
      filterFn: (row, id, value) => inSet(row, id, value),
      enableSorting: false,
    },
    {
      id: "sentiment",
      accessorFn: (row) => row.tags?.sentiment ?? "",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Tone" />,
      cell: ({ row }) => {
        const value = row.original.tags?.sentiment;
        if (!value) return <span className="text-xs text-muted-foreground">—</span>;
        const config = SENTIMENT_CONFIG[value];
        const text = config?.label ?? label(undefined, value);
        return (
          <Badge variant={config ? "secondary" : "outline"} className={`text-xs ${config ? `${config.bg} ${config.color} border-0` : ""}`}>
            <WhyWord why={row.original.tags?.sentimentRationale} name={text}>{text}</WhyWord>
          </Badge>
        );
      },
      filterFn: (row, id, value) => inSet(row, id, value),
      enableSorting: false,
    },
    {
      id: "shelfLife",
      accessorFn: (row) => row.tags?.shelfLife ?? "",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Stays useful" />,
      cell: ({ row }) => {
        const sl = row.original.tags?.shelfLife;
        if (!sl) return <span className="text-xs text-muted-foreground">—</span>;
        const text = STAYS_USEFUL[sl] ?? label(undefined, sl);
        return <span className="text-xs text-muted-foreground" onClick={stop}><WhyWord why={row.original.tags?.shelfLifeRationale} name={text}>{text}</WhyWord></span>;
      },
      filterFn: (row, id, value) => inSet(row, id, value),
      enableSorting: false,
    },
    {
      id: "adScore",
      // "Not rated" is skipped by the sort (always last), never read as 0
      accessorFn: (row) => row.tags?.adPotentialScore ?? undefined,
      sortUndefined: "last",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Ad rating (guess)" />,
      cell: ({ row }) => <AdRatingCell draft={row.original} />,
    },
    {
      accessorKey: "publishedAt",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Sent" />,
      cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(row.original.publishedAt, prefs)}</span>,
    },
    {
      id: "actions",
      enableSorting: false,
      enableHiding: false,
      header: "Use it on",
      accessorFn: (row) => row.repurposeFit?.topBand ?? "",
      cell: ({ row }) => <UseItOn draft={row.original} onReuse={onReuse} />,
    },
    {
      // the group the status tabs filter on (how long the issue stays useful); not drawn
      id: "bucket",
      accessorFn: (row) => bucketOf(row),
      header: () => null,
      cell: () => null,
      enableSorting: false,
      enableHiding: false,
      filterFn: (row, id, value) => !value || row.getValue(id) === value,
      meta: { thClassName: "hidden", tdClassName: "hidden" },
    },
  ];
}

export { BUCKET_LABEL };
