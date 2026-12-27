"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { CONTENT_PLAN } from "@/lib/content-nav";
import { useNewsletterCoverage, type CoverageRow } from "@/lib/api/newsletter-page";

/** "What you cover": what the read issues are about, who they are for, and what to write next. Free to read; "Add to Plan" adds one idea of your own, free. */
export function WhatYouCover() {
  const q = useNewsletterCoverage(true);
  if (q.isPending) return <LoadingState shape="list" label="Getting your issues…" />;
  if (q.isError || !q.data) return <ErrorState what="what your issues cover" reason="Nothing was changed in Beehiiv." onRetry={() => void q.refetch()} />;
  const c = q.data;
  if (c.read === 0) {
    return <EmptyState title="Nothing to show yet" text="Read your issues first, then your topics and readers show here." />;
  }
  return (
    <div className="flex flex-col gap-3.5">
      {c.capped ? <p role="status" className="text-micro text-muted-foreground">You have a lot of issues: these figures cover your newest ones only.</p> : null}
      <WriteNext items={c.writeNext} read={c.read} />
      <div className="grid gap-3.5 md:grid-cols-2">
        <Rows id="nl-topics" title="Topics" note="issues on each" rows={c.topics} foot="An issue can cover more than one topic." />
        <Rows id="nl-readers" title="Who you write for" note="issues for each" rows={c.readers} foot={<>Topics and groups come from your business profile. <Link href="/dashboard/growth/campaigns/audiences/business" className="underline underline-offset-2">Change them</Link></>} />
      </div>
      <div className="grid gap-3.5 md:grid-cols-2">
        {c.words.length > 0 ? (
          <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="nl-words">
            <h2 id="nl-words" className="font-display text-[0.9375rem] font-semibold">Words you use most</h2>
            <ul className="flex flex-wrap gap-1.5">
              {c.words.map((w) => (
                <li key={w.word} className="rounded-full border px-2.5 py-0.5 text-sm">{w.word} <span className="text-muted-foreground">{w.issues}</span></li>
              ))}
            </ul>
          </section>
        ) : null}
        <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="nl-best">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="nl-best" className="font-display text-[0.9375rem] font-semibold">Best issues to turn into ads</h2>
            <span className="text-micro text-muted-foreground">{c.bestAds.count} rated 7 or more</span>
          </div>
          {c.bestAds.issues.length === 0 ? (
            <p className="text-sm text-muted-foreground">No issue is rated 7 or more yet.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {c.bestAds.issues.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <Link href={`/dashboard/content/beehiiv/${i.id}`} className="min-w-0 truncate hover:underline">{i.title}</Link>
                  <span className="shrink-0 text-muted-foreground">{i.adRating} of 10</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/dashboard/content/beehiiv?tab=issues" className="text-sm underline underline-offset-2">See all in Issues</Link>
        </section>
      </div>
    </div>
  );
}

function Rows({ id, title, note, rows, foot }: { id: string; title: string; note: string; rows: CoverageRow[]; foot: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby={id}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={id} className="font-display text-[0.9375rem] font-semibold">{title}</h2>
        <span className="text-micro text-muted-foreground">{note}</span>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing found yet.</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {rows.map((r) => (
            <li key={r.key} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
              <span className="min-w-0">
                {r.name}
                {r.share ? <span className="ml-2 text-micro text-muted-foreground">{r.share}</span> : null}
                {r.gap ? <span className="ml-2 rounded-full border px-1.5 text-micro text-muted-foreground">gap</span> : null}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{r.gap ? "None" : r.issues}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-micro text-muted-foreground">{foot}</p>
    </section>
  );
}

function WriteNext({ items, read }: { items: Array<{ title: string; reason: string }>; read: number }) {
  const qc = useQueryClient();
  const note = useRoleNote("edit", "add to Plan");
  const [added, setAdded] = useState<Set<string>>(new Set());
  const add = useMutation({
    mutationFn: (i: { title: string; reason: string }) => api.post<{ _id: string }>("/v1/content/ideas", { title: i.title, description: i.reason, contentType: "newsletter" }),
    onSuccess: (_d, i) => {
      setAdded((s) => new Set(s).add(i.title));
      toast.success("Added to Plan.");
      void qc.invalidateQueries({ queryKey: ["pipeline-ideas"] });
    },
    onError: () => toast.error("Couldn't add it to Plan. Nothing was added."),
  });
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="nl-next">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="nl-next" className="font-display text-[0.9375rem] font-semibold">Write about these next</h2>
        <span className="text-micro text-muted-foreground">from the {read} issues Peakhour has read</span>
      </div>
      <ol className="flex flex-col divide-y">
        {items.map((i, n) => (
          <li key={i.title} className="flex flex-wrap items-center gap-3 py-2">
            <span aria-hidden className="w-5 text-sm text-muted-foreground">{n + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{i.title}</p>
              <p className="text-micro text-muted-foreground">{i.reason}</p>
            </div>
            {added.has(i.title) ? (
              <Button asChild variant="outline" size="sm"><Link href={CONTENT_PLAN}>In Plan</Link></Button>
            ) : (
              <Button variant="outline" size="sm" disabled={add.isPending || note !== null} title={note ?? undefined} onClick={() => add.mutate(i)}>
                Add to Plan<span className="ml-1 font-normal opacity-75">· free</span>
              </Button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
