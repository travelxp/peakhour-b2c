"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useWindow } from "@/components/console/window-picker";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import { useLeadCompanies, useStartLead } from "@/hooks/use-leads";
import type { LeadCompanyGroup } from "@/lib/api/leads";
import { companiesFromEngagers, kindsLine, leadOfCompany, peopleEngagements, type CompanyRow } from "@/lib/companies";

const initialsOf = (t: string) => t.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/**
 * Companies paying attention (T2): company Pages that liked, commented on, shared or mentioned your LinkedIn posts, over the page's window, and
 * whether each is already a lead (read from the leads' own company, never guessed). The one act is Start a lead: free, and nobody is contacted.
 * People's employers are not read from LinkedIn, so people are counted, not grouped (said on the page).
 */
export function CompaniesView() {
  const w = useWindow();
  const { business } = useAuth();
  const [search, setSearch] = useState("");
  const [chip, setChip] = useState<"new" | "lead">("new");
  const leadCos = useLeadCompanies();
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
  const people = peopleEngagements(q.data);
  const term = search.trim().toLowerCase();
  // Until the leads read answers, nobody is called "not yet a lead": a failed read says so instead of offering a lead that may already exist.
  const groups = leadCos.data?.companies;
  const isLead = (r: CompanyRow) => leadOfCompany(r, groups) !== null;
  const counts = { new: all.filter((r) => !isLead(r)).length, lead: all.filter(isLead).length };
  const rows = all.filter((r) => (!term || r.name.toLowerCase().includes(term)) && (leadCos.isError || (chip === "lead") === isLead(r)));
  return (
    <div className="flex flex-col gap-3.5">
      <Toolbar
        chips={leadCos.data ? [{ key: "new", label: "Not yet a lead", count: counts.new }, { key: "lead", label: "Already a lead", count: counts.lead }] : [{ key: "new", label: "Company Pages", count: all.length }]}
        value={leadCos.data ? chip : "new"}
        onChange={(k) => setChip(k === "lead" ? "lead" : "new")}
        search={{ value: search, onChange: setSearch, placeholder: "Search company…" }}
      />
      {leadCos.isError && (
        <div role="alert" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <b>Couldn&apos;t check which companies are already leads.</b> All company Pages are shown, and Start a lead is off until that read works.{" "}
          <Button size="sm" variant="outline" onClick={() => void leadCos.refetch()}>Try again</Button>
        </div>
      )}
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
          renderDetail={(r) => <CompanyDetail row={r} lead={leadOfCompany(r, groups)} canStart={Boolean(leadCos.data)} />}
        />
      )}
      <section className="rounded-lg border bg-card p-4" aria-label="Where this comes from">
        <h2 className="text-base font-semibold">Where this comes from</h2>
        <p className="mt-2 text-sm">Reactions, comments, shares and mentions by company Pages on your LinkedIn posts, read each time posts sync, for the last {w.days} days.</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {people > 0 ? `People's companies are not read from their profiles, so their ${people} ${people === 1 ? "engagement isn't" : "engagements aren't"} counted here in this window.` : "People who engaged as themselves are not counted here: their company is not read from their profile."}
          </p>
          <Button asChild size="sm" variant="outline"><Link href="/dashboard/content/linkedin">Open LinkedIn</Link></Button>
        </div>
      </section>
    </div>
  );
}

function CompanyDetail({ row, lead, canStart }: { row: CompanyRow; lead: LeadCompanyGroup | null; canStart: boolean }) {
  const start = useStartLead();
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">{row.name}</h2>
        <StatusPill tone="gold">{row.engagements} {row.engagements === 1 ? "engagement" : "engagements"}</StatusPill>
        {lead && <StatusPill tone="ok">Already a lead</StatusPill>}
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
      <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
        {lead ? (
          <Button asChild size="sm" variant="outline"><Link href="/dashboard/leads">Open it in Leads</Link></Button>
        ) : (
          <Button size="sm" disabled={!canStart || start.isPending} onClick={() => start.mutate({ name: row.name })}>Start a lead <span className="ml-1 opacity-80">· free</span></Button>
        )}
        <span className="text-xs text-muted-foreground">{lead ? `${lead.leads} ${lead.leads === 1 ? "lead" : "leads"} from this company.` : "Adds it to Leads. Nobody is contacted."}</span>
      </div>
    </div>
  );
}
