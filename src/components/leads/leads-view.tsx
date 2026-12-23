"use client";

import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";
import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CommentLink } from "@/components/comments/comment-link";
import { useAuth } from "@/providers/auth-provider";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { ItemGone } from "@/components/console/item-gone";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useAssignLead, useDraftLeadReply, useLeadDraftPrice, LEADS_READ_LIMIT, useLeads, useLeadStatus, useSendLeadReply, useSetLeadValue, useSiteForm, useTestLead } from "@/hooks/use-leads";
import { useDeskTeam } from "@/hooks/use-inbox-desk";
import { previewTime } from "@/lib/inbox-view";
import {
  LEAD_CHIPS,
  SOURCE_LABEL,
  chipCounts,
  chipFromParam,
  leadsForChip,
  noFormLeadYet,
  parseLeadValue,
  replyBlockReason,
  sourceCounts,
  NOT_A_LEAD_NOTE,
  type LeadRow,
  type LeadSource,
} from "@/lib/leads";

import { formatInBusinessZone } from "@/lib/zoned-format";
type SourceFilter = "all" | LeadSource;

const initialsOf = (t: string) => t.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/**
 * Leads (T2 work queue): LinkedIn lead-form submissions and buying questions found in comments, one queue with one filter row.
 * Words match the Inbox: "Waiting on you" / "Waiting on customer", Done to close. A reply leaves by email only, and only to a lead that left an
 * address; where it cannot, the composer says why instead of offering a Send that does nothing.
 */
export function LeadsView() {
  const { user } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const leads = useLeads();
  const test = useTestLead();
  const chip = chipFromParam(params.get("chip"));
  const [source, setSource] = useState<SourceFilter>("all");
  const [search, setSearch] = useState("");
  const now = new Date();

  if (leads.status === "loading") return <LoadingState shape="split" label="Loading leads" />;
  if (leads.status === "error") return <ErrorState what="your leads" reason="New leads still arrive and get scored in the background." onRetry={leads.refetch} />;

  const counts = chipCounts(leads.rows, user?._id);
  const q = search.trim().toLowerCase();
  const shown = leadsForChip(leads.rows, chip, user?._id).filter((r) => (source === "all" || r.source === source) && (!q || r.name.toLowerCase().includes(q) || r.snippet.toLowerCase().includes(q)));
  const heldLead = params.get("item") ? leads.rows.find((r) => r.id === params.get("item")) : undefined;
  const bySource = sourceCounts(leads.rows, now, COMMERCE_WINDOW_DAYS);
  // A lead the link names but this page does not hold: older than the read (when ANY read came back full), else gone or not this business's. Never "gone" while a read was capped.
  const unlisted = () =>
    leads.capped ? (
      <ItemGone title="This lead is not among the newest leads shown" text={`Peakhour loads the newest ${LEADS_READ_LIMIT} of each kind. An older lead is not on this page.`} />
    ) : (
      <ItemGone what="lead" />
    );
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
          Send a test lead to check that new leads reach your team before you spend on lead ads.{" "}
          <Button size="sm" className="ml-1" disabled={test.isPending} onClick={() => test.mutate()}>Send a test lead <span className="opacity-80">· free</span></Button>
          <Button asChild size="sm" variant="outline" className="ml-1"><Link href="/dashboard/growth/campaigns">Open lead forms</Link></Button>
          {test.data && <span role="status" className="mt-1.5 block text-xs">{test.data.message}</span>}
        </div>
      )}
      <Toolbar
        chips={LEAD_CHIPS.map((c) => ({ key: c.key, label: c.label, ...(c.key === "done" ? {} : { count: counts[c.key] }) }))}
        value={chip}
        onChange={pickChip}
        search={{ value: search, onChange: setSearch, placeholder: "Search name or words…" }}
      />
      <div role="group" aria-label="Source" className="flex flex-wrap items-center gap-1.5">
        {([["all", "All sources"], ["comment", `Buying comments ${bySource.comment}`], ["website", `Website forms ${bySource.website}`], ["form", `LinkedIn lead forms ${bySource.form}`]] as const).map(([k, label]) => (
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
      {shown.length === 0 && heldLead ? (
        <LeadDetail row={heldLead} />
      ) : shown.length === 0 && params.get("item") ? (
        unlisted()
      ) : shown.length === 0 ? (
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
          strict
          held={leads.rows}
          renderUnlisted={unlisted}
        />
      )}
      <section className="rounded-lg border bg-card" aria-label="Sources">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-base font-semibold">Sources</h2>
          <span className="text-sm text-muted-foreground">last {COMMERCE_WINDOW_DAYS} days</span>
        </div>
        <div className="divide-y text-sm">
          <SourceRow title="Buying questions in comments" text="Found by Peakhour in your LinkedIn comments" pill={`${bySource.comment} ${bySource.comment === 1 ? "lead" : "leads"}`} />
          <SourceRow title="LinkedIn lead forms" text="Set up in Growth › Campaigns" pill={noForm ? "None has arrived" : `${bySource.form} ${bySource.form === 1 ? "lead" : "leads"}`} warn={noForm} />
          <SourceRow title="Website forms" text="Contact and bulk-order forms on your site" pill={`${bySource.website} ${bySource.website === 1 ? "lead" : "leads"}`} />
          <WebsiteFormSetup />
        </div>
      </section>
    </div>
  );
}

/** The address a website form posts to. Admin only api-side: a refusal is said in a toast, not hidden. */
function WebsiteFormSetup() {
  const site = useSiteForm();
  return (
    <div className="px-4 py-3 text-sm">
      {!site.data ? (
        <Button size="sm" variant="outline" disabled={site.isPending} onClick={() => site.mutate()}>Get the form address</Button>
      ) : (
        <div className="space-y-2">
          <p>Point your contact form at this address. Leads from it land here, with no AI scoring.</p>
          <code className="block break-all rounded bg-muted p-2 text-xs">{site.data.endpoint}</code>
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">Example form</summary>
            <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 text-xs">{site.data.example}</pre>
          </details>
        </div>
      )}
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
  const team = useDeskTeam();
  const assign = useAssignLead();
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
        <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
          Owner
          <select
            aria-label="Owner"
            className="rounded-md border bg-background px-2 py-1 text-sm text-foreground"
            value={row.assignedToId ?? ""}
            disabled={assign.isPending || team.isPending || team.isError}
            onChange={(e) => assign.mutate({ id: row.id, userId: e.target.value || null })}
          >
            <option value="">Nobody</option>
            {(team.data?.team ?? []).map((m) => <option key={m.userId} value={m.userId}>{m.name}{m.userId === team.data?.me ? " (you)" : ""}</option>)}
          </select>
        </label>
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
        <ValueItem key={row.id} row={row} />
        <Item label="Where it came from">
          <b>{SOURCE_LABEL[row.source]}</b>
          {lead?.campaignName ? <span className="block text-xs text-muted-foreground">Campaign: {lead.campaignName}</span> : null}
          {lead?.formName ? <span className="block text-xs text-muted-foreground">Form: {lead.formName}</span> : null}
          {lead?.pageUrl ? <span className="block break-all text-xs text-muted-foreground">Page: {lead.pageUrl}</span> : null}
          {lead?.company ? <span className="block text-xs text-muted-foreground">Company: {lead.company}</span> : null}
          {row.source === "comment" && (
            <>
              <CommentLink itemId={row.id} />
              <Button asChild size="sm" variant="outline" className="mt-1.5"><Link href="/dashboard/content/comments">Open the comments</Link></Button>
            </>
          )}
        </Item>
        {row.item.body && <Item label={row.source === "form" ? "What to do next" : row.source === "website" ? "Their message" : "What Peakhour saw"}><span className="whitespace-pre-line">{row.item.body}</span></Item>}
        {lead?.fields && row.source !== "comment" && Object.keys(lead.fields).length > 0 && (
          <Item label="Form answers">
            {Object.entries(lead.fields).map(([k, v]) => (
              <span key={k} className="block"><span className="font-medium">{k.replaceAll("_", " ").toLowerCase()}:</span> {v}</span>
            ))}
          </Item>
        )}
        <Item label="Reply"><LeadComposer key={row.id} row={row} /></Item>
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

/** What the lead may be worth: a person's own figure, saved on Enter or leaving the box. Never estimated by Peakhour. */
function ValueItem({ row }: { row: LeadRow }) {
  const save = useSetLeadValue();
  const [text, setText] = useState(row.value === null ? "" : String(row.value));
  const parsed = parseLeadValue(text);
  const unchanged = parsed.ok && parsed.value === row.value;
  return (
    <Item label="Could be worth">
      <span className="flex flex-wrap items-center gap-2">
        <input
          aria-label="What this lead could be worth"
          inputMode="decimal"
          className="w-36 rounded-md border bg-background px-2 py-1 text-sm"
          placeholder="Add a figure"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && parsed.ok && !unchanged) save.mutate({ id: row.id, value: parsed.value }); }}
        />
        <Button size="sm" variant="outline" disabled={!parsed.ok || unchanged || save.isPending} onClick={() => parsed.ok && save.mutate({ id: row.id, value: parsed.value })}>Save</Button>
        {!parsed.ok && <span role="alert" className="text-xs text-destructive">Use a number, with up to 2 decimals.</span>}
      </span>
      <span className="block text-xs text-muted-foreground">Your own estimate. Peakhour never guesses one.</span>
    </Item>
  );
}

/**
 * The reply box. A draft is a suggestion in the box, never sent on its own (the person presses Send on the words they see). Where no reply can
 * leave (a comment, a lead with no email, a test lead) the reason is shown and the controls are not offered.
 */
function LeadComposer({ row }: { row: LeadRow }) {
  const [text, setText] = useState("");
  const price = useLeadDraftPrice();
  const draft = useDraftLeadReply();
  const send = useSendLeadReply();
  const blocked = replyBlockReason(row);
  if (blocked) return <span className="text-muted-foreground">{blocked}{row.status !== "resolved" && row.status !== "closed" ? " Press Done when you have dealt with it." : ""}</span>;
  const last = row.item.lead?.lastReplyAt;
  return (
    <div className="space-y-2">
      {last && <p className="text-xs text-muted-foreground">Last reply sent by email on {formatInBusinessZone(last, "en-GB", { day: "numeric", month: "short" })}.</p>}
      <textarea
        aria-label={`Write a reply to ${row.name}`}
        className="min-h-24 w-full rounded-md border bg-background p-2 text-sm"
        placeholder={`Write a reply to ${row.name}…`}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={draft.isPending || price.label === null}
          title={price.label === null && !price.loading ? "The price for a draft is not available right now." : undefined}
          onClick={() => draft.mutate(row.id, { onSuccess: (d) => setText(d.reply) })}
        >
          {draft.isPending ? "Drafting…" : "Draft a reply"}{price.label ? <span className="ml-1 opacity-80">· {price.label}</span> : null}
        </Button>
        <Button size="sm" disabled={send.isPending || text.trim() === ""} onClick={() => send.mutate({ id: row.id, text: text.trim() }, { onSuccess: () => setText("") })}>
          {send.isPending ? "Sending…" : "Send by email"}
        </Button>
        {draft.data && <span className="text-xs text-muted-foreground">{draft.data.rationale}</span>}
      </div>
    </div>
  );
}
