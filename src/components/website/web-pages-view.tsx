"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { ItemGone } from "@/components/console/item-gone";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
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
  useRejectWebPage,
  useWebPageCounts,
  useWebPageDraft,
  useWebPageList,
  type GenerateResult,
  type GenerateSegmentInput,
  type WebPageListRow,
} from "@/hooks/use-web-pages";
import { WEB_PAGES_BANNER, WEB_PAGES_TABS, clampSearch, effectiveSearch, flattenPages, freeRewriteLine, sendBackMessage, webPageDetailLine, WEB_PAGES_SEARCH_MAX, expectedGainLine, parseWebPagesCheck, parseWebPagesTab, webPageAddress, webPageRowState, webPagesEmptyCopy, type WebPagesTabKey } from "@/lib/website-console";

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

function PageDetail({ draft }: { draft: WebPageListRow }) {
  const { formatNumber } = useLocale();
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
      const res = await reject.mutateAsync({ id: draft._id, reason });
      toast.success(sendBackMessage(res?.rewrite));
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
      <p className="flex flex-wrap items-center gap-2"><StatusPill tone="info">{address}</StatusPill><span className="text-micro text-muted-foreground">{expectedGainLine(draft.expectedClicks, formatNumber)}</span></p>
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

/** A page that is no longer waiting: where it lives, when, why it was sent back, and the page itself. Nothing to approve. */
function ReadOnlyDetail({ row, state }: { row: WebPageListRow; state: "published" | "sent-back" | null }) {
  const { formatDate, formatNumber } = useLocale();
  const name = row.webPage.name || row.title || row.webPage.slug;
  const when = state === "published" ? (row.publishedAt ?? row.updatedAt) : row.updatedAt;
  const detailLine = webPageDetailLine(state, row, formatNumber);
  return (
    <section aria-label={name} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{name}</h2>
        {when ? <span className="text-micro text-muted-foreground">{state === "sent-back" ? "Sent back " : state === "published" ? "Published " : "Changed "}{formatDate(when)}</span> : null}
      </div>
      <p className="flex flex-wrap items-center gap-2">{state ? <StatusPill tone={state === "published" ? "ok" : "med"}>{state === "published" ? "Published" : "Sent back"}</StatusPill> : null}<span className="font-mono text-xs text-muted-foreground">{webPageAddress(row.webPage.slug)}</span></p>
      {detailLine ? <p className="text-sm text-muted-foreground">{detailLine}</p> : null}
      <p className="text-micro text-muted-foreground">{expectedGainLine(row.expectedClicks, formatNumber)}</p>
      <PagePreviewToggle id={row._id} />
    </section>
  );
}

/**
 * The Published rollup. Pages live is a real count. Visits, clicks from Google and orders are not counted for a page on pages.peakhour.ai
 * (no Search Console property or tagged link covers it), so each says so instead of showing a zero.
 */
export function PublishedRollup({ live, error, onRetry }: { live: number | undefined; error: boolean; onRetry: () => void }) {
  const { formatNumber } = useLocale();
  return (
    <ListCard title="Published pages">
      {error ? (
        <ErrorState what="the published pages" onRetry={onRetry} />
      ) : live === undefined ? (
        <LoadingState shape="list" label="Loading published pages" />
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          <li><b>{formatNumber(live)} {live === 1 ? "page" : "pages"} live</b> on pages.peakhour.ai</li>
          <li className="text-muted-foreground">Visits and clicks from Google: not counted yet for these pages.</li>
          <li className="text-muted-foreground">Orders after visiting a page: not counted yet. Orders from Google search are counted once, in <Link href="/dashboard/website/search" className="underline">Website › Google search</Link>.</li>
        </ul>
      )}
    </ListCard>
  );
}

/** The search text, held back a moment so each key press is not a request. */
function useDebounced(value: string, ms = 300): string {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Website › Web pages (T2): tabs with counts, search, filters; the pages Peakhour wrote, waiting for approval, and the ones already decided. Approve and Send back are confirmed; the copy says where they are published. */
export function WebPagesView() {
  const { business, isLoading: authLoading } = useAuth();
  const { formatDate } = useLocale();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const tab = parseWebPagesTab(params?.get("tab"));
  const check = parseWebPagesCheck(params?.get("check"));
  const [text, setText] = useState(() => clampSearch(params?.get("q") ?? ""));
  const debounced = useDebounced(text);
  // under 2 characters is no search: no filtered state and no extra request
  const q = effectiveSearch(debounced);
  const counts = useWebPageCounts(q, check);
  // the rollup is every page live, whatever the search box says
  const totals = useWebPageCounts();
  const list = useWebPageList(tab, q, check);
  const generate = useGenerateWebPages();
  const [generateOpen, setGenerateOpen] = useState(false);
  const [seed, setSeed] = useState<TopicSeed | undefined>(undefined);
  const rows = flattenPages(list.data?.pages);
  const total = list.data?.pages.at(-1)?.total ?? rows.length;
  const busy = generate.isPending || !business;
  const filtered = q !== "" || check !== "";

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params?.toString() ?? "");
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("item");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  // the settled search lives in the address (?q=) and is read back on load; a search that is no search (under 2 characters) leaves the address clean
  const wroteQ = useRef(q);
  useEffect(() => {
    if ((params?.get("q") ?? "") !== q) {
      wroteQ.current = q;
      setParam("q", q || null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of the settled search writes the address
  }, [q]);
  // the address changed from OUTSIDE the page (Back, a link, a pasted address): the box follows it. The page's own writes are skipped.
  const addressQ = effectiveSearch(params?.get("q") ?? "");
  useEffect(() => {
    if (addressQ === wroteQ.current) return;
    wroteQ.current = addressQ;
    setText(addressQ);
  }, [addressQ]);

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

  const chipCount = (k: WebPagesTabKey): number | undefined => {
    const c = counts.data;
    return !c ? undefined : k === "needs-you" ? c.needsYou : k === "published" ? c.published : k === "sent-back" ? c.sentBack : c.all;
  };
  // A link names a page this list does not hold. Where it may be, in order: on another tab (look in All pages, which holds every state), further down (Load more),
  // hidden by the search or check filter (clear it); only when none of those can be true is it gone or not yours.
  const itemParam = params?.get("item") ?? null;
  const itemHeld = itemParam ? rows.some((d) => d._id === itemParam) : false;
  const settled = list.isSuccess && !list.isPlaceholderData && !list.isFetching;
  const moreToLoad = Boolean(list.hasNextPage);
  const lookElsewhere = Boolean(itemParam) && !itemHeld && settled && !moreToLoad && tab !== "all";
  useEffect(() => {
    if (!lookElsewhere) return;
    const next = new URLSearchParams(params?.toString() ?? "");
    next.set("tab", "all");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the decision to look in All pages writes the address
  }, [lookElsewhere]);
  const unlisted = () =>
    moreToLoad ? (
      <ItemGone
        title="This page may be further down the list"
        text="Only the first pages are loaded. Load more to look further."
        extra={<Button type="button" size="sm" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{list.isFetchingNextPage ? "Loading…" : "Load more"}</Button>}
      />
    ) : filtered ? (
      <ItemGone
        title="This page may be hidden by your search or filter"
        text="Clear the search and filter to look for it again."
        extra={<Button type="button" size="sm" onClick={() => { setText(""); setParam("check", null); }}>Clear search and filter</Button>}
      />
    ) : (
      <ItemGone what="page" />
    );
  const empty = webPagesEmptyCopy(tab);
  const galleryUseful = (tab === "needs-you" || tab === "all") && !filtered;

  return (
    <PageShell width="standard">
      <PageHeader
        title="Web pages"
        description="Pages Peakhour writes for searches your site doesn't answer yet. Each one waits for your approval before it goes live. Published on pages.peakhour.ai, not on your own website yet."
        actions={
          <>
            <SyncNow onSync={() => { void list.refetch(); void counts.refetch(); void totals.refetch(); }} pending={list.isFetching || counts.isFetching || totals.isFetching} />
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

      {counts.isError ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          The numbers on the tabs did not load.
          <Button variant="outline" size="sm" onClick={() => void counts.refetch()}>Try again</Button>
        </p>
      ) : null}
      <Toolbar
        chips={WEB_PAGES_TABS.map((t) => ({ key: t.key, label: t.label, count: counts.isError ? "?" : chipCount(t.key) }))}
        value={tab}
        onChange={(k) => setParam("tab", k === "needs-you" ? null : k)}
        search={{ value: text, onChange: (v) => setText(clampSearch(v)), placeholder: "Search pages…", maxLength: WEB_PAGES_SEARCH_MAX }}
        moreFilters={
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-1 font-medium">Checked before review</legend>
            {([["", "Any"], ["passed", "Passed"], ["needs_look", "Needs a look"]] as const).map(([v, label]) => (
              <label key={v || "any"} className="flex items-center gap-2">
                <input type="radio" name="web-pages-check" checked={check === v} onChange={() => setParam("check", v || null)} />
                {label}
              </label>
            ))}
          </fieldset>
        }
      />

      {authLoading || (business && list.isPending) ? (
        <LoadingState shape="split" label="Loading your pages" />
      ) : !business ? (
        <EmptyState title="Pick a business first" text="Choose a business at the top of the page to manage its pages." />
      ) : list.isError ? (
        <ErrorState what="your pages" onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <>
          {itemParam && !itemHeld ? unlisted() : null}
          {filtered ? (
            <EmptyState title="No page matches" text="Try other words, or clear the filter." action={<Button variant="outline" onClick={() => { setText(""); setParam("check", null); }}>Clear search and filter</Button>} />
          ) : (
            <EmptyState title={empty.title} text={empty.text} />
          )}
          {galleryUseful ? <TemplateGallery onUseTemplate={(t) => openWithSeed(t.example)} onStartBlank={() => openWithSeed(undefined)} disabled={busy} /> : null}
        </>
      ) : (
        <>
          <QueueSplit
            strict
            renderUnlisted={unlisted}
            listLabel="Pages"
            items={rows}
            itemKey={(d) => d._id}
            renderItem={(d) => {
              const st = webPageRowState(d, tab);
              return (
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-1.5 font-medium">
                    {d.webPage.name || d.title || d.webPage.slug}
                    {d.updatedAt || d.createdAt ? <span className="ml-auto text-micro font-normal text-muted-foreground">{formatDate((d.publishedAt ?? d.updatedAt ?? d.createdAt)!)}</span> : null}
                  </span>
                  <span className="truncate text-muted-foreground">{webPageAddress(d.webPage.slug)}</span>
                  {st === "sent-back" && d.sourceMetadata?.freeRewrite?.status === "failed" ? <span className="text-micro text-destructive">{freeRewriteLine(d.sourceMetadata.freeRewrite)}</span> : null}
                  <span>{st === "published" ? <StatusPill tone="ok">Published</StatusPill> : st === "sent-back" ? <StatusPill tone="med">Sent back</StatusPill> : st === "needs-you" ? <StatusPill tone="high">Waiting on you</StatusPill> : null}</span>
                </span>
              );
            }}
            renderDetail={(d) => {
              const st = webPageRowState(d, tab);
              return st === "needs-you" ? <PageDetail key={d._id} draft={d} /> : <ReadOnlyDetail key={d._id} row={d} state={st === "published" ? "published" : st === "sent-back" ? "sent-back" : null} />;
            }}
          />
          {total > rows.length ? (
            <div className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
              <span>Showing {rows.length} of {total}.</span>
              {list.hasNextPage ? <Button variant="outline" size="sm" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{list.isFetchingNextPage ? "Loading…" : "Load more"}</Button> : null}
            </div>
          ) : null}
          {galleryUseful ? <TemplateGallery onUseTemplate={(t) => openWithSeed(t.example)} onStartBlank={() => openWithSeed(undefined)} disabled={busy} /> : null}
        </>
      )}

      <PublishedRollup live={totals.data?.published} error={totals.isError} onRetry={() => void totals.refetch()} />

      <p className="text-micro text-muted-foreground">
        Pages are written only from what we know about your business, with no invented claims. <Link href="/dashboard/growth/campaigns/audiences/business" className="underline">Check what we know</Link>.
      </p>

      <GeneratePagesDialog open={generateOpen} onOpenChange={setGenerateOpen} onGenerate={runGenerate} seed={seed} />
    </PageShell>
  );
}
