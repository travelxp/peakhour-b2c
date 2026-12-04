"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import { EmptyState, ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useWindow } from "@/components/console/window-picker";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import { companiesFromEngagers, kindsLine, peopleNotGrouped, type CompanyRow } from "@/lib/companies";

const initialsOf = (t: string) => t.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/**
 * Companies paying attention (T2, read only): company Pages that liked, commented on, shared or mentioned your LinkedIn posts, over the page's
 * window. Peakhour never messages them. People's employers are not read yet, so people are counted, not grouped (said on the page).
 */
export function CompaniesView() {
  const w = useWindow();
  const { business } = useAuth();
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["leads-companies", business?._id ?? "none", w.days],
    queryFn: () => linkedInContentApi.engagers({ days: w.days, limit: 100 }),
    enabled: Boolean(business?._id),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  if (q.isPending) return <LoadingState shape="split" label="Loading companies" />;
  if (q.isError) return <ErrorState what="the companies" reason="This is a problem loading LinkedIn engagement, not a sign that nobody is looking." onRetry={() => void q.refetch()} />;

  const all = companiesFromEngagers(q.data);
  const people = peopleNotGrouped(q.data);
  const term = search.trim().toLowerCase();
  const rows = all.filter((r) => !term || r.name.toLowerCase().includes(term));
  return (
    <div className="flex flex-col gap-3.5">
      <Toolbar chips={[{ key: "all", label: "Company Pages", count: all.length }]} value="all" onChange={() => {}} search={{ value: search, onChange: setSearch, placeholder: "Search company…" }} />
      {rows.length === 0 ? (
        <EmptyState
          title={all.length === 0 ? "No company Page has engaged yet" : "No company matches that search"}
          text={all.length === 0 ? `Company Pages that react to, comment on or share your LinkedIn posts appear here. Nothing was counted in the last ${w.days} days.` : undefined}
          action={all.length === 0 ? <Button asChild size="sm" variant="outline"><Link href="/dashboard/content/linkedin">Open LinkedIn</Link></Button> : undefined}
        />
      ) : (
        <QueueSplit
          items={rows}
          itemKey={(r) => r.id}
          listLabel="Companies"
          renderItem={(r) => (
            <>
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{initialsOf(r.name)}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-start justify-between gap-2"><span className="truncate font-medium">{r.name}</span><span className="text-micro text-muted-foreground">{r.engagements}</span></span>
                <span className="text-xs text-muted-foreground">{kindsLine(r)}</span>
              </span>
            </>
          )}
          renderDetail={(r) => <CompanyDetail row={r} />}
        />
      )}
      <section className="rounded-lg border bg-card p-4" aria-label="Where this comes from">
        <h2 className="text-base font-semibold">Where this comes from</h2>
        <p className="mt-2 text-sm">Reactions, comments, shares and mentions by company Pages on your LinkedIn posts, read each time posts sync, for the last {w.days} days.</p>
        <p className="mt-2 text-sm text-muted-foreground">{people > 0 ? `${people} ${people === 1 ? "person" : "people"} engaged too, but their company is not read from their profile, so they are not counted here.` : "People who engaged as themselves are not counted here: their company is not read from their profile."}</p>
        <div className="mt-3"><NotAvailableYet what="people grouped by their company, and which companies are already leads" /></div>
      </section>
    </div>
  );
}

function CompanyDetail({ row }: { row: CompanyRow }) {
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">{row.name}</h2>
        <StatusPill tone="gold">{row.engagements} {row.engagements === 1 ? "engagement" : "engagements"}</StatusPill>
      </div>
      <dl className="divide-y text-sm">
        <div className="px-4 py-2.5"><dt className="text-micro text-muted-foreground">What they did</dt><dd><b>{kindsLine(row)}</b></dd></div>
        {row.headline && <div className="px-4 py-2.5"><dt className="text-micro text-muted-foreground">About them</dt><dd>{row.headline}</dd></div>}
        {row.lastComment && (
          <div className="flex items-start justify-between gap-3 px-4 py-2.5">
            <div><dt className="text-micro text-muted-foreground">Latest comment</dt><dd>&ldquo;{row.lastComment}&rdquo;</dd></div>
            <Button asChild size="sm" variant="outline"><Link href="/dashboard/content/comments">Open the comments</Link></Button>
          </div>
        )}
      </dl>
      <div className="border-t px-4 py-3">
        <NotAvailableYet what="Start a lead. Adding a company to Leads has no endpoint yet, and nobody is contacted either way" />
      </div>
    </div>
  );
}
