"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ChannelLogo } from "@/components/console/channel-logo";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { Button } from "@/components/ui/button";
import { AddLanguageDialog } from "@/components/whatsapp/add-language-dialog";
import { WhatsAppTabs } from "@/components/whatsapp/whatsapp-tabs";
import { useMessageList, useWaConnection } from "@/hooks/use-wa-channel";
import { CONTENT_HOME } from "@/lib/content-nav";
import { WA_HOME, WA_NEW_MESSAGE, KIND_LABEL, STATE_WORD, filterChips, filterRows, languageLine, listFootnote, waMessageHref, type FilterKey, type MessageRow } from "@/lib/wa-channel";

/**
 * Content > WhatsApp > Message templates: "which messages can I send today?". One line per message with every language's state, where it is used
 * and the next step; blocked ones first. Peakhour's own messages are listed too, read-only: Peakhour sends them to Meta itself.
 */
export function MessageTemplatesPage() {
  const list = useMessageList();
  const conn = useWaConnection();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState<MessageRow | null>(null);
  const rows = useMemo(() => (list.data ? filterRows(list.data.rows, filter, query) : []), [list.data, filter, query]);

  return (
    <PageShell width="wide">
      <Link href={CONTENT_HOME} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Content
      </Link>
      <PageHeader
        title="Message templates"
        description="The messages you may start with a customer on WhatsApp. Meta approves each one first, in every language."
        icon={<ChannelLogo channel="whatsapp" size={28} />}
        actions={
          <Button asChild size="sm" className="gap-1.5">
            <Link href={WA_NEW_MESSAGE}><Plus className="size-3.5" aria-hidden /> New message</Link>
          </Button>
        }
      />
      <WhatsAppTabs count={list.data?.total} />
      {conn.data && !conn.data.connected ? (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1"><strong className="font-semibold">Connect WhatsApp first.</strong> You can write and save messages now, but Meta can only approve them once your number is connected.</span>
          <Button asChild size="sm" variant="outline"><Link href={WA_HOME}>Connect WhatsApp</Link></Button>
        </div>
      ) : null}
      {list.isPending ? (
        <LoadingState shape="table" label="Loading your messages…" />
      ) : list.isError ? (
        <ErrorState what="your messages" reason="This is a problem reading them, not an empty list." onRetry={() => void list.refetch()} />
      ) : list.data.total === 0 ? (
        <EmptyState
          title="No messages yet"
          text="Write the first one in your own words. Peakhour drafts it and checks Meta's rules with you."
          action={<Button asChild size="sm"><Link href={WA_NEW_MESSAGE}>New message</Link></Button>}
        />
      ) : (
        <>
          <Toolbar chips={filterChips(list.data)} value={filter} onChange={(k) => setFilter(k as FilterKey)} search={{ value: query, onChange: setQuery, placeholder: "Search messages…" }} />
          {list.data.truncated ? <p className="text-sm text-warning-on-tint">Showing the 200 messages changed most recently. Older ones still send. They are not listed here.</p> : null}
          {rows.length === 0 ? (
            <EmptyState
              title={query.trim() ? `No message matches “${query.trim()}”.` : "Nothing in this view."}
              action={<Button size="sm" variant="outline" onClick={() => { setQuery(""); setFilter("all"); }}>{query.trim() ? "Clear search" : "Show all"}</Button>}
            />
          ) : (
            <ul className="flex flex-col rounded-lg border bg-card" aria-label="Messages">
              {rows.map((r) => <Row key={r.key} row={r} onAdd={() => setAdding(r)} />)}
            </ul>
          )}
          <p className="text-sm text-muted-foreground">{listFootnote(list.data)} Service messages are about an order or a question. Offer messages promote something and go only to shoppers who agreed.</p>
        </>
      )}
      <AddLanguageDialog row={adding} onClose={() => setAdding(null)} />
    </PageShell>
  );
}

function Row({ row, onAdd }: { row: MessageRow; onAdd: () => void }) {
  const open = row.editable && row.next.id ? waMessageHref(row.next.id) : null;
  return (
    <li className="grid items-start gap-x-4 gap-y-1.5 border-t px-4 py-3 text-sm first:border-t-0 md:grid-cols-[minmax(0,2fr)_6rem_minmax(0,1.4fr)_minmax(0,1fr)_auto]">
      <div className="min-w-0">
        {open ? <Link href={open} className="font-semibold hover:underline">{row.title}</Link> : <span className="font-semibold">{row.title}</span>}
        {row.problem ? <p className={`mt-0.5 text-micro ${row.bucket === "needs" ? "text-destructive-on-tint" : "text-muted-foreground"}`}>{row.problem}</p> : row.snippet ? <p className="mt-0.5 truncate text-micro text-muted-foreground">{row.snippet}</p> : null}
        {row.source === "peakhour" ? <p className="mt-0.5 text-micro text-muted-foreground">Sent by Peakhour</p> : null}
      </div>
      <div><StatusPill tone="med">{KIND_LABEL[row.kind]}</StatusPill></div>
      <ul className="flex flex-col gap-0.5" aria-label="Languages">
        {row.languages.map((l) => (
          <li key={l.language} className={l.state === "approved" ? "" : STATE_WORD[l.state].tone === "crit" ? "text-destructive-on-tint" : STATE_WORD[l.state].tone === "high" ? "text-warning-on-tint" : "text-muted-foreground"}>{languageLine(l)}</li>
        ))}
      </ul>
      <div className="text-muted-foreground">{row.usedIn ?? "not used"}</div>
      <div className="md:justify-self-end">
        {row.next.kind === "add_language" ? (
          <Button size="sm" variant="outline" onClick={onAdd} aria-label={`Add a language to ${row.title}`}>Add a language</Button>
        ) : open ? (
          <Button asChild size="sm" variant={row.next.kind === "fix" ? "default" : "outline"}>
            <Link href={open} aria-label={`${row.next.label}: ${row.title}`}>{row.next.label}</Link>
          </Button>
        ) : (
          <span className="text-micro text-muted-foreground">{row.next.label}</span>
        )}
      </div>
    </li>
  );
}
