"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ActionCostShort } from "@/components/dashboard/action-cost";
import { RejectReasonDialog } from "@/components/molecules/reject-reason-dialog";
import { GeneratePagesDialog, type TopicSeed } from "@/components/website/generate-pages-dialog";
import { TemplateGallery } from "@/components/website/template-gallery";
import { WebPagePreview } from "@/components/website/web-page-preview";
import { ListCard, SyncNow } from "@/components/website/website-parts";
import { useAuth } from "@/providers/auth-provider";
import { ApiError } from "@/lib/api";
import { useLocale } from "@/hooks/use-locale";
import {
  useApproveWebPage,
  useGenerateWebPages,
  usePendingWebPages,
  useWebPageHistory,
  useRejectWebPage,
  useWebPageDraft,
  type GenerateResult,
  type GenerateSegmentInput,
  type WebPageHistoryKind,
  type WebPageDraft,
} from "@/hooks/use-web-pages";
import { WEB_PAGES_BANNER, webPageAddress, webPageHistoryLine } from "@/lib/website-console";

/** Plain-language "send back" reasons, for a business owner. */
const SEND_BACK_REASONS = ["Says something we don't actually offer", "Wrong tone for our brand", "Too thin / not specific to us", "Needs a different angle", "Other (use note below)"] as const;

const humanize = (s: string): string => s.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Turn a generate result into one plain-language line. A re-run of the same brief REWRITES the draft already waiting (the generator is idempotent per
 * slug), which is not a failure; and a business with nothing on file is sent to the screen where it can add it.
 */
export function summarize(r: GenerateResult): { kind: "success" | "info" | "error"; msg: string; action?: { label: string; href: string } } {
  if (r.groundingSource === "empty") {
    return { kind: "info", msg: "Peakhour doesn't know what your business offers yet. Pages are only written from things we can point to.", action: { label: "Add it on Your business", href: "/dashboard/growth/campaigns/audiences/business" } };
  }
  const created = r.outcomes.filter((o) => o.draftId && !o.error && !o.replaced).length;
  const rewritten = r.outcomes.filter((o) => o.draftId && !o.error && o.replaced).length;
  const failed = r.outcomes.filter((o) => o.error).length;
  if (created === 0 && rewritten === 0) {
    return { kind: "error", msg: failed ? "We couldn't finish writing your pages. Try one topic at a time, or try again in a moment." : "Nothing was written. The topics didn't give us enough to work with." };
  }
  const parts: string[] = [];
  if (created) parts.push(`Created ${created} page${created !== 1 ? "s" : ""}`);
  if (rewritten) parts.push(`rewrote ${rewritten} you already had`);
  if (failed) parts.push(`${failed} couldn't be made`);
  return { kind: "success", msg: `${parts.join(", ")}.` };
}

function PagePreviewToggle({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const draft = useWebPageDraft(open ? id : null);
  return (
    <div className="flex flex-col gap-2">
      <Button variant="ghost" className="w-fit" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? "Hide preview" : "Preview page"}
      </Button>
      {open ? (
        draft.isPending ? <LoadingState shape="chart" label="Loading the page" /> : draft.isError || !draft.data ? <ErrorState what="the page" onRetry={() => void draft.refetch()} /> : (
          <div className="overflow-hidden rounded-lg border bg-card"><WebPagePreview blocks={draft.data.webPage.blocks ?? []} seo={draft.data.webPage.seo} /></div>
        )
      ) : null}
    </div>
  );
}

function PageDetail({ draft }: { draft: WebPageDraft }) {
  const approve = useApproveWebPage();
  const reject = useRejectWebPage();
  const [confirm, setConfirm] = useState(false);
  const [sendBack, setSendBack] = useState(false);
  const busy = approve.isPending || reject.isPending;
  const name = draft.webPage.name || draft.title || draft.webPage.slug;
  const address = webPageAddress(draft.webPage.slug);
  const verified = draft.webPage.ai?.groundingVerified === true;
  const claims = draft.sourceMetadata?.groundingUnsupportedClaims ?? [];
  const tax = draft.webPage.taxonomy;
  const audience = [tax?.industry, tax?.persona].filter(Boolean).map((s) => humanize(s!)).join(" · ");
  const publishError = draft.sourceMetadata?.lastPublishError;

  async function doApprove() {
    try {
      const res = await approve.mutateAsync(draft._id);
      toast.success(`Published at ${webPageAddress(res.slug)}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't publish this page. Please try again.");
    }
  }
  async function doSendBack(reason: string) {
    try {
      await reject.mutateAsync({ id: draft._id, reason });
      toast.success("Sent back. This page won't be published.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't send this page back. Please try again.");
      throw e; // keeps the reason dialog open
    }
  }

  return (
    <section aria-label={name} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{name}</h2>
        {audience ? <span className="text-micro text-muted-foreground">{audience}</span> : null}
      </div>
      <p className="flex flex-wrap gap-2"><StatusPill tone="info">{address}</StatusPill></p>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <span className="min-w-0 flex-1">
          <b className="block text-sm font-medium">Checked before review</b>
          <span className="text-sm text-muted-foreground">{verified ? "Everything on the page is backed by what Peakhour knows about your business." : `${claims.length || "Some"} ${claims.length === 1 ? "claim" : "claims"} could not be backed by what Peakhour knows. Read them before you approve.`}</span>
        </span>
        <StatusPill tone={verified ? "ok" : "high"}>{verified ? "Passed" : "Needs a look"}</StatusPill>
      </div>
      {!verified && claims.length > 0 ? <ul className="list-disc pl-6 text-sm text-muted-foreground">{claims.map((c, i) => <li key={i}>{c}</li>)}</ul> : null}
      {publishError ? <p role="alert" className="text-sm text-destructive">The last publish did not work{publishError.message ? `: ${publishError.message}` : ""}. Approve again to retry.</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy} onClick={() => setConfirm(true)}>Approve</Button>
        <Button variant="outline" disabled={busy} onClick={() => setSendBack(true)}>Send back</Button>
      </div>
      <PagePreviewToggle id={draft._id} />
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        title={`Publish this page at ${address}?`}
        what={`It goes live there today, where Google can find it. It does not appear on your own website, which is not available yet. If anything looks wrong, send it back instead.`}
        where={address}
        cost={0}
        confirmLabel="Approve and publish"
        pending={approve.isPending}
        onConfirm={() => void doApprove()}
      />
      <RejectReasonDialog open={sendBack} onOpenChange={setSendBack} targetLabel={name} title={`Send “${name}” back`} description="This page won't be published. Tell us what's wrong (optional) so it can be improved." cannedReasons={SEND_BACK_REASONS} onSubmit={doSendBack} />
    </section>
  );
}

/** One history list: the pages that went live, or the ones a person sent back. A failed read says so; an empty one says it is empty. */
function HistoryList({ kind, title }: { kind: WebPageHistoryKind; title: string }) {
  const q = useWebPageHistory(kind);
  const { formatDate, formatNumber } = useLocale();
  return (
    <ListCard title={title} aside={q.data ? `${formatNumber(q.data.total)}` : undefined}>
      {q.isPending ? (
        <LoadingState shape="list" label={`Loading ${title.toLowerCase()}`} />
      ) : q.isError ? (
        <ErrorState what={title.toLowerCase()} onRetry={() => void q.refetch()} />
      ) : q.data.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{kind === "published" ? "No page has been published yet." : "You have not sent any page back."}</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y">
            {q.data.rows.map((r) => {
              const when = kind === "published" ? (r.publishedAt ?? r.updatedAt) : r.updatedAt;
              const line = webPageHistoryLine(kind, r, formatNumber);
              return (
                <li key={r._id} className="flex flex-col gap-0.5 py-2 text-sm">
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <b className="min-w-0 truncate font-medium">{r.webPage.name || r.title || r.webPage.slug}</b>
                    {when ? <span className="shrink-0 text-micro text-muted-foreground">{formatDate(when)}</span> : null}
                  </span>
                  <span className="truncate font-mono text-xs text-muted-foreground">{webPageAddress(r.webPage.slug)}</span>
                  {line ? <span className="text-micro text-muted-foreground">{line}</span> : null}
                </li>
              );
            })}
          </ul>
          {q.data.total > q.data.rows.length ? <p className="text-micro text-muted-foreground">Showing the latest {q.data.rows.length} of {formatNumber(q.data.total)}.</p> : null}
        </>
      )}
    </ListCard>
  );
}

/** Website › Web pages (T2): the pages Peakhour wrote, waiting for approval. Approve and Send back are confirmed; the copy says where they are published. */
export function WebPagesView() {
  const { business, isLoading: authLoading } = useAuth();
  const { formatDate } = useLocale();
  const pending = usePendingWebPages();
  const generate = useGenerateWebPages();
  const [generateOpen, setGenerateOpen] = useState(false);
  const [seed, setSeed] = useState<TopicSeed | undefined>(undefined);
  const rows = pending.data?.rows ?? [];
  const busy = generate.isPending || !business;

  function openWithSeed(next: TopicSeed | undefined) {
    setSeed(next);
    setGenerateOpen(true);
  }

  async function runGenerate(segments?: GenerateSegmentInput[]) {
    const res = await generate.mutateAsync(segments && segments.length > 0 ? { segments } : undefined);
    const { kind, msg, action } = summarize(res);
    const options = action ? { duration: 10_000, action: { label: action.label, onClick: () => { window.location.href = action.href; } } } : undefined;
    if (kind === "success") toast.success(msg, options);
    else if (kind === "error") toast.error(msg, options);
    else toast.info(msg, options);
  }

  return (
    <PageShell width="standard">
      <PageHeader
        title="Web pages"
        description="Pages Peakhour writes for searches your site doesn't answer yet. Each one waits for your approval before it goes live. Published on pages.peakhour.ai, not on your own website yet."
        actions={
          <>
            <SyncNow onSync={() => void pending.refetch()} pending={pending.isFetching} />
            <Button onClick={() => openWithSeed(undefined)} disabled={busy}>
              <Sparkles aria-hidden className="size-4" />
              {generate.isPending ? "Writing pages…" : <>Generate pages<ActionCostShort action="webPages" prefix=" · " /> each</>}
            </Button>
          </>
        }
      />
      <p role="note" className="rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-sm">
        <b>{WEB_PAGES_BANNER.split(":")[0]}:</b>{WEB_PAGES_BANNER.slice(WEB_PAGES_BANNER.indexOf(":") + 1)}
      </p>

      {authLoading || (business && pending.isPending) ? (
        <LoadingState shape="split" label="Loading your pages" />
      ) : !business ? (
        <EmptyState title="Pick a business first" text="Choose a business at the top of the page to manage its pages." />
      ) : pending.isError ? (
        <ErrorState what="your pages" onRetry={() => void pending.refetch()} />
      ) : rows.length === 0 ? (
        <>
          <EmptyState title="Nothing is waiting on you" text="Pick a template below and your first page lands here for review." />
          <TemplateGallery onUseTemplate={(t) => openWithSeed(t.example)} onStartBlank={() => openWithSeed(undefined)} disabled={busy} />
        </>
      ) : (
        <>
          <QueueSplit
            listLabel="Pages waiting for you"
            items={rows}
            itemKey={(d) => d._id}
            renderItem={(d) => (
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-1.5 font-medium">
                  {d.webPage.name || d.title || d.webPage.slug}
                  {d.updatedAt || d.createdAt ? <span className="ml-auto text-micro font-normal text-muted-foreground">{formatDate((d.updatedAt ?? d.createdAt)!)}</span> : null}
                </span>
                <span className="truncate text-muted-foreground">{webPageAddress(d.webPage.slug)}</span>
                <span><StatusPill tone="high">Waiting on you</StatusPill></span>
              </span>
            )}
            renderDetail={(d) => <PageDetail key={d._id} draft={d} />}
          />
          {pending.data && pending.data.total > rows.length ? <p className="text-micro text-muted-foreground">Showing the first {rows.length} of {pending.data.total}. Approve or send some back to see the rest.</p> : null}
          <TemplateGallery onUseTemplate={(t) => openWithSeed(t.example)} onStartBlank={() => openWithSeed(undefined)} disabled={busy} />
        </>
      )}

      <div className="grid items-start gap-3.5 lg:grid-cols-2">
        <HistoryList kind="published" title="Published pages" />
        <HistoryList kind="sent-back" title="Sent back" />
      </div>

      <p className="text-micro text-muted-foreground">
        Pages are written only from what we know about your business, with no invented claims. <Link href="/dashboard/growth/campaigns/audiences/business" className="underline">Check what we know</Link>.
      </p>

      <GeneratePagesDialog open={generateOpen} onOpenChange={setGenerateOpen} onGenerate={runGenerate} seed={seed} />
    </PageShell>
  );
}
