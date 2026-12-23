"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AlsoWaiting, Pillar } from "@/hooks/use-needs-you";
import { EmptyState, ErrorState, LoadingState } from "./page-states";
import { PriceButton } from "./price-button";
import { priceLabel, type ConsolePrice } from "./price";

export interface NeedsYouRow {
  id: string;
  /** A small icon node (aria-hidden by the list). */
  icon?: React.ReactNode;
  title: string;
  meta?: string;
  /** The verb on the button: Review, Approve, Reconnect. One verb per row. */
  verb: string;
  /** Link target for the verb. Give `href` or `onAction`. */
  href?: string;
  onAction?: () => void;
  /** Price on the button (rule E3): a quote or rate figure, never a literal. */
  price?: ConsolePrice;
  /** Shows a pillar pill (Home groups rows by pillar). */
  pillar?: Pillar;
  /** Home's grouped row: the pill reads "Content · 3". */
  pillarCount?: number;
  /** The count stopped at what was read: the pill reads "Content · 50+". */
  pillarCountAtLeast?: boolean;
}

export const PILLAR_LABEL: Record<Pillar, string> = {
  content: "Content",
  studio: "Studio",
  growth: "Growth",
  commerce: "Commerce",
  presence: "Presence",
  inbox: "Inbox",
  leads: "Leads",
  website: "Website",
  account: "Account",
};

/** Tailwind classes for a pillar pill (pillar colour aliases from globals.css; the word is always shown). */
const PILLAR_PILL: Partial<Record<Pillar, string>> = {
  commerce: "text-pillar-commerce",
  content: "text-pillar-content",
  studio: "text-pillar-content",
  growth: "text-pillar-growth",
  inbox: "text-pillar-support",
  leads: "text-pillar-support",
  presence: "text-pillar-presence",
  website: "text-pillar-growth",
};

const ALSO_HREF: Record<keyof AlsoWaiting, { label: string; href: string }> = {
  inbox: { label: "Inbox", href: "/dashboard/inbox" },
  leads: { label: "Leads", href: "/dashboard/leads" },
  // this count is the unread X mentions only (Instagram, Facebook and LinkedIn comments are read live on the Comments page): named for what it counts
  comments: { label: "X mentions", href: "/dashboard/content/comments" },
  googleReviews: { label: "Google reviews", href: "/dashboard/presence/reviews" },
};

/**
 * The uncounted "Also waiting" line: queues that keep their own badges (rule E8). A `null` count reads "?" (unreadable), never 0.
 * Example: `<AlsoWaitingLine alsoWaiting={needs.alsoWaiting} hidden={needs.alsoWaitingHidden} />` (always pass `hidden`: a queue this person does not look after is left out, never printed as "?")
 */
export function AlsoWaitingLine({ alsoWaiting, only, reasons, atLeast, hidden }: { alsoWaiting: AlsoWaiting; only?: (keyof AlsoWaiting)[]; reasons?: Partial<Record<keyof AlsoWaiting, string>>; atLeast?: Partial<Record<keyof AlsoWaiting, true>>; hidden?: (keyof AlsoWaiting)[] }) {
  const keys = (Object.keys(ALSO_HREF) as (keyof AlsoWaiting)[]).filter((k) => (!only || only.includes(k)) && !hidden?.includes(k));
  // every queue is one this person does not look after: no line at all, not a bare "Also waiting"
  if (keys.length === 0) return null;
  return (
    <p className="text-sm text-muted-foreground" data-slot="also-waiting">
      Also waiting (not counted above):{" "}
      {keys.map((k, i) => (
        <React.Fragment key={k}>
          {i > 0 && " · "}
          <Link href={ALSO_HREF[k].href} className="underline-offset-2 hover:underline" title={alsoWaiting[k] === null ? reasons?.[k] : undefined}>
            {ALSO_HREF[k].label} {alsoWaiting[k] === null ? "?" : `${alsoWaiting[k]}${atLeast?.[k] ? "+" : ""}`}
          </Link>
        </React.Fragment>
      ))}
    </p>
  );
}

/**
 * The "Needs you" card. Rows have an icon, title and meta, ONE verb button (with a price when it costs Peaks) and an optional pillar pill.
 * `status="error"` shows "Couldn't load ..." with Try again and NEVER the empty text (rule E1); `loading` shows a list skeleton.
 * `summary` is the right-hand text in the header ("3 to approve · 5 comments"). Pass `alsoWaiting` to add the uncounted line.
 * Example: `<NeedsYouList items={needs.byPillar.content} status={needs.status} onRetry={needs.refetch} alsoWaiting={needs.alsoWaiting} alsoHidden={needs.alsoWaitingHidden} />`
 */
export function NeedsYouList({ items, status = "ok", onRetry, title = "Needs you", summary, alsoWaiting, alsoReasons, alsoAtLeast, alsoHidden, alsoOnly, emptyText = "Nothing is waiting on you.", className }: {
  items: NeedsYouRow[];
  status?: "ok" | "error" | "loading";
  onRetry?: () => void;
  title?: string;
  summary?: React.ReactNode;
  alsoWaiting?: AlsoWaiting;
  /** Why a null count is null (shown on hover), from `useNeedsYou().alsoWaitingReasons`. */
  alsoReasons?: Partial<Record<keyof AlsoWaiting, string>>;
  /** Counts that stopped at a cap, from `useNeedsYou().alsoWaitingAtLeast`. */
  alsoAtLeast?: Partial<Record<keyof AlsoWaiting, true>>;
  /** Queues this person does not look after, from `useNeedsYou().alsoWaitingHidden`. */
  alsoHidden?: (keyof AlsoWaiting)[];
  alsoOnly?: (keyof AlsoWaiting)[];
  emptyText?: string;
  className?: string;
}) {
  return (
    <section data-slot="needs-you-list" className={cn("flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5", className)}>
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{title}</h2>
        {summary ? <span className="ml-auto text-sm text-muted-foreground">{summary}</span> : null}
      </div>
      {status === "loading" ? (
        <LoadingState shape="list" label="Loading what is waiting for you" className="[&>div]:border-0 [&>div]:p-0" />
      ) : status === "error" ? (
        <ErrorState what="what is waiting for you" reason="This is a problem reading it, not an empty list." onRetry={onRetry} />
      ) : items.length === 0 ? (
        <EmptyState title={emptyText} />
      ) : (
        <ul className="flex flex-col">
          {items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2.5 border-t py-2 first:border-t-0 text-sm">
              {r.icon ? <span aria-hidden className="grid size-7 flex-none place-items-center rounded-md bg-muted">{r.icon}</span> : null}
              <span className="flex min-w-44 flex-1 flex-col gap-px">
                <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                  {r.title}
                  {r.pillar && <span className={cn("rounded-full bg-muted px-2 text-micro font-semibold", PILLAR_PILL[r.pillar])}>{PILLAR_LABEL[r.pillar]}{r.pillarCount ? ` · ${r.pillarCount}${r.pillarCountAtLeast ? "+" : ""}` : ""}</span>}
                </span>
                {r.meta ? <span className="text-micro text-muted-foreground">{r.meta}</span> : null}
              </span>
              {r.href && r.price === undefined ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={r.href}>{r.verb}</Link>
                </Button>
              ) : r.href ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={r.href}>
                    {r.verb}
                    <PriceSuffix price={r.price} />
                  </Link>
                </Button>
              ) : (
                <PriceButton size="sm" variant="outline" price={r.price} onClick={r.onAction}>
                  {r.verb}
                </PriceButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {alsoWaiting && status === "ok" ? <AlsoWaitingLine alsoWaiting={alsoWaiting} only={alsoOnly} reasons={alsoReasons} atLeast={alsoAtLeast} hidden={alsoHidden} /> : null}
    </section>
  );
}

function PriceSuffix({ price }: { price?: ConsolePrice }) {
  // Same words as PriceButton; kept inline so a link-button can carry a price too.
  return <PriceText price={price} />;
}

function PriceText({ price }: { price?: ConsolePrice }) {
  const l = priceLabel(price);
  return l ? <span className="font-normal opacity-75">{l}</span> : null;
}
