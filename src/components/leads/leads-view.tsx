"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import { EmptyState, ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useLeads, useLeadStatus } from "@/hooks/use-leads";
import { previewTime } from "@/lib/inbox-view";
import {
  LEAD_CHIPS,
  SOURCE_LABEL,
  chipCounts,
  chipFromParam,
  leadsForChip,
  noFormLeadYet,
  sourceCounts,
  NOT_A_LEAD_NOTE,
  type LeadRow,
  type LeadSource,
} from "@/lib/leads";

type SourceFilter = "all" | LeadSource;

const initialsOf = (t: string) => t.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/**
 * Leads (T2 work queue): LinkedIn lead-form submissions and buying questions found in comments, one queue with one filter row.
 * Words match the Inbox: "Waiting on you" / "Waiting on customer", Done to close. Nothing here replies to a lead yet (no api for it), so the
 * detail says where to reply; it never offers a Send that does nothing.
 */
export function LeadsView() {
  const { user } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const leads = useLeads();
  const chip = chipFromParam(params.get("chip"));
  const [source, setSource] = useState<SourceFilter>("all");
  const [search, setSearch] = useState("");
  const now = new Date();

  if (leads.status === "loading") return <LoadingState shape="split" label="Loading leads" />;
  if (leads.status === "error") return <ErrorState what="your leads" reason="New leads still arrive and get scored in the background." onRetry={leads.refetch} />;

  const counts = chipCounts(leads.rows, user?._id);
  const q = search.trim().toLowerCase();
  const shown = leadsForChip(leads.rows, chip, user?._id).filter((r) => (source === "all" || r.source === source) && (!q || r.name.toLowerCase().includes(q) || r.snippet.toLowerCase().includes(q)));
  const bySource = sourceCounts(leads.rows, now, 28);
  const noForm = noFormLeadYet(true, leads.rows);

  function pickChip(next: string) {
    const p = new URLSearchParams(params.toString());
    p.set("chip", next);
    p.delete("item");
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  }

  return (
    <div className="flex flex-col gap-3.5">
      {noForm && (
        <div role="status" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <b>No lead from a LinkedIn lead form has reached Peakhour yet.</b> Leads from your forms appear here a few minutes after someone fills one in.
          Sending a test lead from here is not available yet, so check the form connection in Growth before you spend on lead ads.{" "}
          <Button asChild size="sm" variant="outline" className="ml-1"><Link href="/dashboard/growth/campaigns">Open lead forms</Link></Button>
        </div>
      )}
      <Toolbar
        chips={LEAD_CHIPS.map((c) => ({ key: c.key, label: c.label, ...(c.key === "done" ? {} : { count: counts[c.key] }) }))}
        value={chip}
        onChange={pickChip}
        search={{ value: search, onChange: setSearch, placeholder: "Search name or words…" }}
      />
      <div role="group" aria-label="Source" className="flex flex-wrap items-center gap-1.5">
        {([["all", "All sources"], ["comment", `Buying comments ${bySource.comment}`], ["form", `LinkedIn lead forms ${bySource.form}`]] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={source === k}
            onClick={() => setSource(k)}
            className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm ${source === k ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState
          title={leads.rows.length === 0 ? "No leads yet" : "Nothing here"}
          text={
            leads.rows.length === 0
              ? "When someone fills in a LinkedIn lead form, or asks to buy in a comment on your posts, they land here, sorted by how ready they look to buy."
              : "No lead matches these filters."
          }
          action={leads.rows.length === 0 ? <Button asChild size="sm"><Link href="/dashboard/growth/campaigns">Open lead forms</Link></Button> : undefined}
        />
      ) : (
        <QueueSplit
          items={shown}
          itemKey={(r) => r.id}
          listLabel="Leads"
          renderItem={(r) => <LeadItem row={r} now={now} />}
          renderDetail={(r) => <LeadDetail row={r} />}
        />
      )}
      <section className="rounded-lg border bg-card" aria-label="Sources">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-base font-semibold">Sources</h2>
          <span className="text-sm text-muted-foreground">last 28 days</span>
        </div>
        <div className="divide-y text-sm">
          <SourceRow title="Buying questions in comments" text="Found by Peakhour in your LinkedIn comments" pill={`${bySource.comment} ${bySource.comment === 1 ? "lead" : "leads"}`} />
          <SourceRow title="LinkedIn lead forms" text="Set up in Growth › Campaigns" pill={noForm ? "None has arrived" : `${bySource.form} ${bySource.form === 1 ? "lead" : "leads"}`} warn={noForm} />
          <div className="px-4 py-3"><NotAvailableYet what="website form leads. Contact and bulk-order forms on your site are not filed as leads yet" /></div>
        </div>
      </section>
    </div>
  );
}

function SourceRow({ title, text, pill, warn }: { title: string; text: string; pill: string; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <span><b className="block">{title}</b><span className="text-xs text-muted-foreground">{text}</span></span>
      <StatusPill tone={warn ? "high" : "ok"}>{pill}</StatusPill>
    </div>
  );
}

function LeadItem({ row, now }: { row: LeadRow; now: Date }) {
  return (
    <>
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{initialsOf(row.name)}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start justify-between gap-2">
          <span className="truncate font-medium">{row.name}</span>
          <span className="shrink-0 text-micro text-muted-foreground">{previewTime(row.createdAt, now)}</span>
        </span>
        <span className="line-clamp-2 text-xs text-muted-foreground">{row.snippet || "…"}</span>
        <span className="text-micro text-muted-foreground">
          {SOURCE_LABEL[row.source]}
          {row.score !== null ? ` · score ${row.score}` : ""}
          {row.test ? " · test lead" : ""}
          {row.bucket === "waiting_customer" ? " · Waiting on customer" : ""}
          {row.bucket === "done" ? " · Done" : ""}
        </span>
      </span>
    </>
  );
}

function LeadDetail({ row }: { row: LeadRow }) {
  const act = useLeadStatus();
  const lead = row.item.lead;
  const open = row.bucket !== "done";
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">{row.name}</h2>
        {row.bucket === "waiting_you" && <StatusPill tone="high">Waiting on you{row.clock ? ` · ${row.clock}` : ""}</StatusPill>}
        {row.bucket === "waiting_customer" && <StatusPill tone="info">Waiting on customer</StatusPill>}
        {row.bucket === "done" && <StatusPill tone="med">Done</StatusPill>}
        {row.status === "in_review" && <StatusPill tone="gold">Being handled</StatusPill>}
        {row.test && <StatusPill tone="lock">Test lead</StatusPill>}
      </div>
      <dl className="divide-y text-sm">
        {row.score !== null && (
          <Item label="Score">
            <b>{row.score}</b>
            {row.qualified === null ? "" : row.qualified ? " · likely to buy" : " · less likely to buy"}
            {lead?.fitReasons?.length ? <span className="block text-xs text-muted-foreground">{lead.fitReasons.join(" · ")}</span> : null}
            {lead?.riskFlags?.length ? <span className="block text-xs text-muted-foreground">Flags: {lead.riskFlags.join(", ").replaceAll("_", " ")}</span> : null}
          </Item>
        )}
        <Item label="Where it came from">
          <b>{SOURCE_LABEL[row.source]}</b>
          {lead?.campaignName ? <span className="block text-xs text-muted-foreground">Campaign: {lead.campaignName}</span> : null}
          {lead?.formName ? <span className="block text-xs text-muted-foreground">Form: {lead.formName}</span> : null}
          {row.source === "comment" && (
            <Button asChild size="sm" variant="outline" className="mt-1.5"><Link href="/dashboard/content/comments">Open the comments</Link></Button>
          )}
        </Item>
        {row.item.body && <Item label={row.source === "form" ? "What to do next" : "What Peakhour saw"}><span className="whitespace-pre-line">{row.item.body}</span></Item>}
        {lead?.fields && row.source === "form" && Object.keys(lead.fields).length > 0 && (
          <Item label="Form answers">
            {Object.entries(lead.fields).map(([k, v]) => (
              <span key={k} className="block"><span className="font-medium">{k.replaceAll("_", " ").toLowerCase()}:</span> {v}</span>
            ))}
          </Item>
        )}
        <Item label="Reply">
          <span className="text-muted-foreground">Replying from here is not available yet. Reply where they wrote to you, then press Done.</span>
        </Item>
      </dl>
      {open && (
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
          {row.status === "queued" && (
            <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ id: row.id, status: "in_review" })}>I&apos;m on it</Button>
          )}
          <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ id: row.id, status: "closed", note: NOT_A_LEAD_NOTE })}>Not a lead</Button>
          <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ id: row.id, status: "resolved" })}>Done</Button>
        </div>
      )}
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-2.5">
      <dt className="text-micro text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
