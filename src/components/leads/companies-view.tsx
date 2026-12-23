"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useWindow } from "@/components/console/window-picker";
import { linkedInContentApi, type CompanyCitiesResponse, type CompanyPostRow, type CompanyPostsResponse } from "@/lib/api/linkedin-content";
import { useWhenZoneState } from "@/hooks/use-when-zone";
import { useLeadCompanies, useStartLead } from "@/hooks/use-leads";
import type { LeadCompanyGroup } from "@/lib/api/leads";
import { cityChips, cityKey, cityOf, companiesFromEngagers, engagementsLine, kindsLine, leadOfCompany, peopleEngagements, postCountsLine, postDay, type CompanyRow } from "@/lib/companies";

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
  // One row of chips, one selected: a status chip, or a city (which lists every company of that city, lead or not).
  const [chip, setChip] = useState<string>("new");
  const leadCos = useLeadCompanies();
  const q = useQuery({
    queryKey: ["leads-companies", business?._id ?? "none", w.days],
    queryFn: () => linkedInContentApi.engagers({ days: w.days, limit: 100 }),
    enabled: Boolean(business?._id),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  // The per-post list is its own read, so a failure there never hides the companies: the detail says it could not be read and offers a retry.
  const posts = useQuery({
    queryKey: ["leads-company-posts", business?._id ?? "none", w.days],
    queryFn: () => linkedInContentApi.engagerPosts({ days: w.days }),
    enabled: Boolean(business?._id),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  // The cities are their own read, like the posts: a failure there never hides the companies, and says so with Try again.
  const urns = q.data ? companiesFromEngagers(q.data).map((r) => r.id) : [];
  const cities = useQuery({
    queryKey: ["leads-company-cities", business?._id ?? "none", urns.join(",")],
    queryFn: () => linkedInContentApi.engagerCities(urns),
    enabled: Boolean(business?._id) && urns.length > 0,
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
  const cityList = cityChips(all, cities.data);
  const cityChip = chip.startsWith("city:") ? chip.slice(5) : null;
  const cityStillThere = cityChip === null || cityList.some((c) => c.key === cityChip);
  const active = cityStillThere ? chip : "new";
  const rows = all.filter((r) => {
    if (term && !r.name.toLowerCase().includes(term)) return false;
    if (cityChip !== null && cityStillThere) {
      const c = cityOf(r.id, cities.data);
      return c.state === "city" && cityKey(c.city) === cityChip;
    }
    return leadCos.isError || (chip === "lead") === isLead(r);
  });
  // Cities that could not be read (still reading is not "could not"): a count the banner and each row name.
  const citiesFailed = cities.isError || (cities.data?.unreadCount ?? 0) > 0;
  const cityChipItems = cityList.map((c) => ({ key: `city:${c.key}`, label: c.city, count: c.count }));
  return (
    <div className="flex flex-col gap-3.5">
      <Toolbar
        chips={[...(leadCos.data ? [{ key: "new", label: "Not yet a lead", count: counts.new }, { key: "lead", label: "Already a lead", count: counts.lead }] : [{ key: "new", label: "Company Pages", count: all.length }]), ...cityChipItems]}
        value={leadCos.data || active.startsWith("city:") ? active : "new"}
        onChange={(k) => setChip(k)}
        search={{ value: search, onChange: setSearch, placeholder: "Search company…" }}
      />
      {leadCos.isError && (
        <div role="alert" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <b>Couldn&apos;t check which companies are already leads.</b> All company Pages are shown, and Start a lead is off until that read works.{" "}
          <Button size="sm" variant="outline" onClick={() => void leadCos.refetch()}>Try again</Button>
        </div>
      )}
      {citiesFailed && (
        <div role="alert" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <b>{cities.isError ? "Couldn't read the cities." : `Couldn't read the city of ${cities.data!.unreadCount} ${cities.data!.unreadCount === 1 ? "company" : "companies"}.`}</b> The companies are still listed. This is a problem reading LinkedIn, not a sign they have no city.{" "}
          <Button size="sm" variant="outline" disabled={cities.isFetching} onClick={() => void cities.refetch()}>Try again</Button>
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
                <span className="text-xs text-muted-foreground">{cityText(cityOf(r.id, cities.data), cities.isPending)} · {engagementsLine(r.engagements)}</span>
                <span className="text-xs text-muted-foreground">{isLead(r) ? "Already a lead" : leadCos.data ? "Not yet a lead" : ""}</span>
              </span>
            </>
          )}
          renderDetail={(r) => <CompanyDetail row={r} lead={leadOfCompany(r, groups)} canStart={Boolean(leadCos.data)} posts={posts} cities={cities} />}
        />
      )}
      <section className="rounded-lg border bg-card p-4" aria-label="Where this comes from">
        <h2 className="text-base font-semibold">Where this comes from</h2>
        <p className="mt-2 text-sm">Reactions, comments and shares made by company Pages on your LinkedIn Page posts, read each time posts sync. The city is the one on the company&apos;s LinkedIn Page.</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {people > 0 ? `People's companies are not read from their profiles, so their ${people} ${people === 1 ? "engagement" : "engagements"} in this window ${people === 1 ? "isn't" : "aren't"} counted here.` : "People who engaged as themselves are not counted here: their company is not read from their profile."}
          </p>
          <Button asChild size="sm" variant="outline"><Link href="/dashboard/content/linkedin">Open LinkedIn</Link></Button>
        </div>
      </section>
    </div>
  );
}

/** The city as a short line: the city, or why there is none. "Could not be read" is never "no city". */
function cityText(c: ReturnType<typeof cityOf>, reading: boolean): string {
  if (c.state === "city") return c.city;
  if (c.state === "none") return "No city on its LinkedIn Page";
  return reading ? "Reading the city…" : "City couldn't be read";
}

function CompanyDetail({ row, lead, canStart, posts, cities }: { row: CompanyRow; lead: LeadCompanyGroup | null; canStart: boolean; posts: UseQueryResult<CompanyPostsResponse>; cities: UseQueryResult<CompanyCitiesResponse> }) {
  const start = useStartLead();
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">{row.name}</h2>
        <StatusPill tone="gold">{row.engagements} {row.engagements === 1 ? "engagement" : "engagements"}</StatusPill>
        {lead && <StatusPill tone="ok">Already a lead</StatusPill>}
        <span className="ml-auto text-sm text-muted-foreground">
          {cities.isPending ? "Reading the city…" : (() => {
            const c = cityOf(row.id, cities.data);
            if (c.state !== "unread") return cityText(c, false);
            return (
              <>
                City couldn&apos;t be read <Button size="sm" variant="outline" disabled={cities.isFetching} onClick={() => void cities.refetch()}>Try again</Button>
              </>
            );
          })()}
        </span>
      </div>
      <dl className="divide-y text-sm">
        <div className="px-4 py-2.5"><dt className="text-micro text-muted-foreground">Kinds</dt><dd><b>{kindsLine(row)}</b></dd></div>
      </dl>
      <CompanyPosts actorUrn={row.id} posts={posts} />
      {row.comments > 0 && (
        <div className="flex items-start justify-between gap-3 border-t px-4 py-2.5 text-sm">
          <div><div className="text-micro text-muted-foreground">Their comments</div>{row.comments} on your posts. Read and reply to them in Comments.</div>
          <Button asChild size="sm" variant="outline"><Link href="/dashboard/content/comments">Open the comments</Link></Button>
        </div>
      )}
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

/**
 * The posts this company engaged with, as drawn ("Christmas hamper unboxing / LinkedIn · 21 Nov · 6 engagements, 2 comments").
 * Three different states: still reading, could not be read (with Try again, never an empty list), and read with nothing to show.
 */
function CompanyPosts({ actorUrn, posts }: { actorUrn: string; posts: UseQueryResult<CompanyPostsResponse> }) {
  const { zone } = useWhenZoneState();
  const wrap = (body: ReactNode) => (
    <div className="border-t px-4 py-2.5 text-sm" aria-label="Posts they engaged with">
      <div className="text-micro text-muted-foreground">Posts they engaged with</div>
      {body}
    </div>
  );
  if (posts.isPending) return wrap(<p className="mt-1 text-muted-foreground" role="status">Loading their posts…</p>);
  if (posts.isError) {
    return wrap(
      <p role="alert" className="mt-1">
        <b>Couldn&apos;t read which posts they engaged with.</b> This is a problem loading, not a sign they engaged with none.{" "}
        <Button size="sm" variant="outline" onClick={() => void posts.refetch()}>Try again</Button>
      </p>,
    );
  }
  const list: CompanyPostRow[] = posts.data?.companies.find((c) => c.actorUrn === actorUrn)?.posts ?? [];
  if (list.length === 0) return wrap(<p className="mt-1 text-muted-foreground">No post is listed for them in this window.</p>);
  return wrap(
    <ul className="mt-1 divide-y">
      {list.map((p) => {
        const day = postDay(p.publishedAt, zone);
        return (
          <li key={p.postUrn} className="py-1.5">
            <b>{p.title ?? "A post that is no longer in your library"}</b>
            <div className="text-xs text-muted-foreground">{["LinkedIn", day, postCountsLine(p)].filter(Boolean).join(" · ")}</div>
          </li>
        );
      })}
    </ul>,
  );
}
