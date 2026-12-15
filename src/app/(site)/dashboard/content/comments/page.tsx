"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { channelName } from "@/lib/channel-catalogue";
import { useActionCost } from "@/components/dashboard/action-cost";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { useUrlParam } from "@/hooks/use-url-param";
import { engagementFor } from "@/lib/api/meta-engagement";
import { commentsErrorMessage, replyBlocker } from "@/lib/meta-comments-view";
import { linkedInContentApi, type LinkedInAuthor } from "@/lib/api/linkedin-content";
import { xApi } from "@/lib/api/x";
import { authorFromKey, buildAuthorOptions } from "@/lib/linkedin-composer";
import { consolePriceOf, contentChannelKey } from "@/lib/content-console";
import { formatRelative } from "@/lib/scheduler/format";
import { CATEGORY_LABEL, CATEGORY_WORD } from "@/lib/comment-category";
import { canManageDesk } from "@/lib/inbox-desk";
import { useAuth } from "@/providers/auth-provider";
import { useLinkedInIdentity } from "../linkedin/_components/composer-identity";
import {
  COMMENT_CHANNELS,
  chipCount,
  filterOf,
  fromLinkedIn,
  fromMeta,
  fromX,
  MODERATION_PERMISSION,
  addReplies,
  needsReauth,
  reauthNotice,
  dropRow,
  setRowAnswered,
  setRowHidden,
  visibleComments,
  type CommentChannel,
  type CommentFilter,
  type CommentRow,
  type SourceState,
} from "@/lib/content-comments";
import { loadMetaFeed, loadMoreComments, loadOlderPosts, mergeLoaded, mergeReload, type MetaFeed } from "@/lib/content-comments-meta";

/**
 * Content > Comments (template T2): one queue of public comments across LinkedIn, Instagram, Facebook and X.
 * A channel that fails to load shows an error row and a "?" count, never an empty list. Replies are public, so they sit behind a confirm.
 * Buying questions and complaints belong to Leads and Inbox: the detail links there.
 */
export default function ContentCommentsPage() {
  return (
    <Suspense fallback={null}>
      <Comments />
    </Suspense>
  );
}

type Data = CommentRow[] | MetaFeed;
const rowsOf = (d: Data | undefined): CommentRow[] | undefined => (d === undefined ? undefined : Array.isArray(d) ? d : d.rows);

/** Change one channel's rows in the cache, whichever shape that channel keeps them in. */
function patchRows(qc: QueryClient, channel: CommentChannel, fn: (rows: CommentRow[]) => CommentRow[]) {
  qc.setQueryData<Data>(["content-comments", channel], (d) => (d === undefined ? d : Array.isArray(d) ? fn(d) : { ...d, rows: fn(d.rows) }));
}

/** Change a Facebook or Instagram feed's own bookkeeping (what is in flight, what was deleted). Other channels keep none. */
function patchFeed(qc: QueryClient, channel: CommentChannel, fn: (feed: MetaFeed) => MetaFeed) {
  qc.setQueryData<Data>(["content-comments", channel], (d) => (d === undefined || Array.isArray(d) ? d : fn(d)));
}

function Comments() {
  const summary = useHomeSummary();
  const [filterRaw, setFilter] = useUrlParam("channel", "all");
  const filter = filterOf(filterRaw);
  const qc = useQueryClient();
  // The row the detail shows is pinned by its key when a change would re-sort it, so hiding a comment never jumps to another one.
  const urlItem = useSearchParams()?.get("item") ?? null;
  const [pinned, setPinned] = useState<string | null>(null);
  const more = useMutation({
    mutationFn: async ({ kind, feeds }: { kind: "comments" | "posts"; feeds: Array<{ channel: "facebook" | "instagram"; feed: MetaFeed }> }) => {
      await Promise.all(feeds.map(async ({ channel, feed }) => {
        const next = await (kind === "comments" ? loadMoreComments : loadOlderPosts)(engagementFor(channel), channel, feed);
        // merge into the cache as it is now, so a hide made while this loaded is kept
        qc.setQueryData<Data>(["content-comments", channel], (cur) => (!cur || Array.isArray(cur) ? cur : mergeLoaded(cur, next, feed)));
      }));
    },
  });
  const refetch = (c: CommentChannel) => void qs[c].refetch();
  const connected = useMemo(() => {
    if (!summary.data) return null;
    return new Set(summary.data.channels.filter((c) => c.health !== "disconnected").flatMap((c) => { const k = contentChannelKey(c.key); return k ? [k as string] : []; }));
  }, [summary.data]);
  const on = (k: CommentChannel) => connected?.has(k) ?? false;

  // a reload merges into the rows on screen: paged rows stay, and a hide or delete in flight is not overridden
  const reload = async (channel: "facebook" | "instagram") => {
    const fresh = await loadMetaFeed(engagementFor(channel), channel);
    const prev = qc.getQueryData<Data>(["content-comments", channel]);
    return mergeReload(prev && !Array.isArray(prev) ? prev : undefined, fresh);
  };
  const li = useQuery({ queryKey: ["content-comments", "linkedin"], enabled: on("linkedin"), staleTime: 60_000, retry: false, queryFn: async () => (await linkedInContentApi.interactions({ filter: "needs_reply", limit: 30 })).rows.map(fromLinkedIn).filter((r): r is CommentRow => !!r) });
  const x = useQuery({ queryKey: ["content-comments", "x"], enabled: on("x"), staleTime: 60_000, retry: false, queryFn: async () => (await xApi.listMentions({ filter: "all", sort: "recent", limit: 30 })).mentions.map(fromX) });
  const fb = useQuery({ queryKey: ["content-comments", "facebook"], enabled: on("facebook"), staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: false, queryFn: () => reload("facebook") });
  const ig = useQuery({ queryKey: ["content-comments", "instagram"], enabled: on("instagram"), staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: false, queryFn: () => reload("instagram") });
  const qs = { linkedin: li, x, facebook: fb, instagram: ig };

  const sources: SourceState[] = COMMENT_CHANNELS.filter(on).map((channel) => {
    const q = qs[channel];
    return { channel, status: q.isError ? "error" : q.data ? "ok" : "loading", rows: rowsOf(q.data as Data | undefined) ?? [], ...(q.isError && needsReauth(q.error) ? { reauth: true } : {}) };
  });

  if (summary.isError) return <Shell><ErrorState what="your connected channels" onRetry={() => void summary.refetch()} /></Shell>;
  if (connected === null) return <Shell><LoadingState shape="split" label="Loading comments" /></Shell>;
  if (sources.length === 0) {
    return (
      <Shell>
        <EmptyState title="No channel is connected for comments" text="Connect LinkedIn, Instagram, Facebook or X to read and answer comments here." action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect a channel</Link></Button>} />
      </Shell>
    );
  }

  const failed = sources.filter((s) => s.status === "error");
  const rows = visibleComments(sources, filter);
  // a business that has not saved a Page or an Instagram account is asked to choose one, not shown an error
  const needAccount = (["facebook", "instagram"] as const).filter((c) => { const d = qs[c].data; return !!d && !Array.isArray(d) && d.owner === null && (filter === "all" || filter === c); });
  const lacking = (["facebook", "instagram"] as const).flatMap((c) => { const d = qs[c].data; return d && !Array.isArray(d) && d.failed > 0 ? [d.failed] : []; });
  const feeds = (["facebook", "instagram"] as const).flatMap((c) => { const d = qs[c].data; return d && !Array.isArray(d) && (filter === "all" || filter === c || filter === "buying" || filter === "complaint") ? [{ channel: c, feed: d as MetaFeed }] : []; });
  const hasMoreComments = feeds.some((f) => f.feed.cursors.length > 0);
  const hasOlderPosts = feeds.some((f) => !f.feed.exhausted);
  const chips = [{ key: "all", label: "All" }, ...sources.map((s) => ({ key: s.channel, label: channelName(s.channel) }))].concat((["buying", "complaint"] as const).map((k) => ({ key: k, label: CATEGORY_LABEL[k] }))).map((c) => ({ ...c, count: chipCount(sources, c.key as CommentFilter) }));

  return (
    <Shell>
      {failed.map((s) => {
        if (!s.reauth) return <ErrorState key={s.channel} what={`${channelName(s.channel)} comments`} reason="They are not counted here." onRetry={() => refetch(s.channel)} />;
        // ★AN EXPIRED LOGIN HAS NO RETRY: the one way out is to reconnect, so that is the one button
        const n = reauthNotice(s.channel, channelName(s.channel));
        return (
          <div key={s.channel} role="alert" data-slot="reauth-state" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive-on-tint">
            <span className="min-w-0 flex-1">
              <strong className="font-semibold">{n.title}.</strong> {n.text}
            </span>
            <Button asChild size="sm" variant="outline"><Link href={n.href}>{n.label}</Link></Button>
          </div>
        );
      })}
      <Toolbar chips={chips} value={filter} onChange={setFilter} />
      {needAccount.map((c) => (
        <EmptyState key={c} title={`Choose your ${channelName(c)} ${c === "facebook" ? "Page" : "account"}`} text={`Peakhour reads and moderates comments for the ${c === "facebook" ? "Page" : "account"} you saved. Save one to see its comments here.`} action={<Button asChild size="sm"><Link href="/dashboard/integrations">Choose in Connected accounts</Link></Button>} />
      ))}
      {rows.length === 0 ? (
        sources.some((s) => s.status === "loading") ? (
          <LoadingState shape="split" label="Loading comments" />
        ) : needAccount.length > 0 ? null : (
          <EmptyState title="No comments waiting" text="New comments on your posts show up here." />
        )
      ) : (
        <QueueSplit
          items={rows}
          itemKey={(r) => r.key}
          selectedKey={urlItem ?? pinned}
          listLabel="Comments"
          listFooter={hasMoreComments || hasOlderPosts || more.isError || lacking.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {hasMoreComments ? <Button variant="outline" size="sm" disabled={more.isPending} onClick={() => more.mutate({ kind: "comments", feeds })}>Load more comments</Button> : null}
              {hasOlderPosts ? <Button variant="outline" size="sm" disabled={more.isPending} onClick={() => more.mutate({ kind: "posts", feeds })}>Load older posts</Button> : null}
              {lacking.length > 0 ? <span className="text-sm text-muted-foreground">Some comments could not be loaded just now.</span> : null}
              {more.isError ? <span role="alert" className="text-sm text-destructive-on-tint">That did not load. Try again.</span> : null}
            </div>
          ) : undefined}
          renderItem={(r) => (
            <>
              <ChannelLogo channel={r.channel} />
              <span className={`flex min-w-0 flex-col gap-0.5${r.hidden ? " opacity-60" : ""}`}>
                <span className="flex items-baseline gap-2">
                  <span className="truncate font-medium">{r.author}</span>
                  {r.hidden ? <StatusPill tone="lock">Hidden</StatusPill> : null}
                  <span className="ml-auto shrink-0 text-micro text-muted-foreground">{formatRelative(r.at)}</span>
                </span>
                <span className="line-clamp-2 text-sm text-muted-foreground">{r.text}</span>
                {r.category ? <span><StatusPill tone={r.category === "complaint" ? "crit" : "gold"}>{CATEGORY_WORD[r.category]}</StatusPill></span> : null}
              </span>
            </>
          )}
          renderDetail={(r) => <Detail key={r.key} row={r} onPin={() => setPinned(r.key)} />}
        />
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <PageShell width="wide">
      <PageHeader title="Comments" description="Public comments on your posts, from every channel, in one list." />
      {children}
    </PageShell>
  );
}

function Detail({ row, onPin }: { row: CommentRow; onPin: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  const identity = useLinkedInIdentity();
  const options = useMemo(() => (identity.data ? buildAuthorOptions(identity.data) : []), [identity.data]);
  const [authorKey, setAuthorKey] = useState<string | null>(null);
  const chosen = authorKey ?? options[0]?.value ?? null;
  const draftCost = consolePriceOf(useActionCost("linkedinReply"));

  const draft = useMutation({ mutationFn: () => linkedInContentApi.suggestReply({ commentText: row.text }), onSuccess: (r) => setText(r.reply) });
  const send = useMutation({
    mutationFn: async () => {
      const t = row.target;
      if (row.channel === "linkedin") {
        const author: LinkedInAuthor = chosen ? authorFromKey(chosen) : { type: "person" };
        await linkedInContentApi.createComment(t.postUrn!, { author, text: text.trim(), parentCommentUrn: t.commentUrn });
      } else if (row.channel === "facebook" || row.channel === "instagram") {
        await engagementFor(row.channel).reply(t.owner!, t.postId!, t.commentId!, text.trim());
      }
    },
    onSuccess: () => {
      setAsking(false);
      setDone(true);
      // the row is answered on screen; the channel is not reloaded
      patchRows(qc, row.channel, (d) => setRowAnswered(d, row.id));
    },
  });

  const { org, orgs } = useAuth();
  const canModerate = canManageDesk(orgs.find((o) => o._id === org?._id)?.role ?? null);
  const [deleting, setDeleting] = useState(false);
  const meta = row.channel === "facebook" || row.channel === "instagram" ? row.channel : null;
  const listKey = ["content-comments", row.channel];
  const hide = useMutation({
    mutationFn: (hidden: boolean) => engagementFor(meta!).hide(row.target.owner!, row.target.postId!, row.target.commentId!, hidden),
    // the row changes at once; a refused change undoes just this one row, so another comment's change made meanwhile stays
    onMutate: async (hidden) => {
      onPin();
      // a reload in flight is dropped, and one that starts meanwhile leaves this comment alone (feed.pending)
      await qc.cancelQueries({ queryKey: listKey });
      patchFeed(qc, row.channel, (f) => ({ ...f, pending: [...f.pending, row.id] }));
      patchRows(qc, row.channel, (d) => setRowHidden(d, row.id, hidden));
    },
    onError: (_e, hidden) => patchRows(qc, row.channel, (d) => setRowHidden(d, row.id, !hidden)),
    onSettled: () => patchFeed(qc, row.channel, (f) => ({ ...f, pending: f.pending.filter((id) => id !== row.id) })),
  });
  const remove = useMutation({
    mutationFn: () => engagementFor(meta!).remove(row.target.owner!, row.target.postId!, row.target.commentId!),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: listKey });
      patchFeed(qc, row.channel, (f) => ({ ...f, pending: [...f.pending, row.id] }));
    },
    onSuccess: () => {
      setDeleting(false);
      patchRows(qc, row.channel, (d) => dropRow(d, row.id));
      patchFeed(qc, row.channel, (f) => ({ ...f, removed: [...f.removed, row.id] }));
    },
    onSettled: () => patchFeed(qc, row.channel, (f) => ({ ...f, pending: f.pending.filter((id) => id !== row.id) })),
  });
  const moreReplies = useMutation({
    mutationFn: () => engagementFor(meta!).replies(row.target.owner!, row.target.postId!, row.id, row.repliesCursor!),
    onSuccess: (page) => {
      const more = page.comments.map((c) => ({ ...fromMeta(meta!, row.target.owner!, row.target.postId!, undefined, c, row.ownerLabel)[0]!, on: `a reply to ${row.author} on ${row.on}`, parentId: row.id, open: false, replyCount: 0 }));
      patchRows(qc, row.channel, (d) => addReplies(d, row.id, more, page.nextCursor));
    },
  });
  const failure = (err: unknown, fallback: string) => commentsErrorMessage(err, fallback);

  // Facebook and Instagram let only an owner or admin reply, as the api does; a reply to a reply is read here, answered under the comment it belongs to
  const canReplyHere = row.channel !== "x" && (!meta || (canModerate && !row.parentId));
  const asPage = row.channel === "linkedin" ? options.find((o) => o.value === chosen) : undefined;
  const as = row.channel === "linkedin" ? (asPage ? asPage.label : "your LinkedIn account") : `your ${channelName(row.channel)} Page`;
  // Instagram has accounts, not Pages: name the @username when the owner label is one, else say only where the reply goes
  const igHandle = row.channel === "instagram" && row.ownerLabel?.startsWith("@") ? row.ownerLabel : null;
  const replyLabel = row.channel === "instagram" ? (igHandle ? `Reply as ${igHandle}` : "Reply on Instagram") : "Reply as Page";
  const sentLine = row.channel === "instagram" ? (igHandle ? `Reply sent as ${igHandle}.` : "Reply sent on Instagram.") : `Reply sent as ${as}.`;
  const whereLine = row.channel === "instagram" ? (igHandle ? `On Instagram, as ${igHandle}` : "On Instagram") : `On ${channelName(row.channel)}, as ${as}`;

  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" aria-label={`Comment from ${row.author}`}>
      <div className="flex flex-wrap items-center gap-2">
        <ChannelLogo channel={row.channel} showName />
        <span className="font-medium">{row.author}</span>
        <span className="text-micro text-muted-foreground">on {row.on} · {formatRelative(row.at)}</span>
        {row.permalink ? <a className="ml-auto text-sm underline" href={row.permalink} target="_blank" rel="noreferrer">Open on {channelName(row.channel)}</a> : null}
        {row.hidden ? <StatusPill tone="lock">Hidden</StatusPill> : row.open ? <span className="ml-auto"><StatusPill tone="high">Needs a reply</StatusPill></span> : <span className="ml-auto"><StatusPill tone="ok">Answered</StatusPill></span>}
      </div>
      <p className="whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">{row.text}</p>

      {canReplyHere ? (
        done ? (
          <p className="text-sm" role="status">{sentLine}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {row.channel === "linkedin" && options.length > 1 ? (
              <label className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">Reply as Page</span>
                <select className="h-9 rounded-md border bg-background px-2 text-sm" value={chosen ?? ""} onChange={(e) => setAuthorKey(e.target.value)}>
                  {options.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.sublabel})</option>)}
                </select>
              </label>
            ) : null}
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label="Your reply" placeholder="Write a reply" />
            {meta && text.trim() && replyBlocker(text, meta) ? <p className="text-sm text-muted-foreground">{replyBlocker(text, meta)}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => setAsking(true)} disabled={!text.trim() || send.isPending || !!(meta && replyBlocker(text, meta))}>{replyLabel}</Button>
              {row.channel === "linkedin" ? <PriceButton variant="outline" price={draftCost} onClick={() => draft.mutate()} disabled={draft.isPending}>Draft a reply</PriceButton> : null}
            </div>
            {send.isError ? <p role="alert" className="text-sm text-destructive-on-tint">The reply was not sent. Try again.</p> : null}
            {draft.isError ? <p role="alert" className="text-sm text-destructive-on-tint">Couldn&apos;t draft a reply. Write your own.</p> : null}
          </div>
        )
      ) : (
        <p className="text-sm text-muted-foreground">Replies to X mentions are sent from the X page, where the price of the post is shown first. <Link className="underline" href="/dashboard/content/x">Open X</Link></p>
      )}

      {meta ? (
        <div className="flex flex-col gap-2">
          {canModerate ? (
            <div className="flex flex-wrap items-center gap-2">
              {row.canHide ? (
                <Button variant="outline" onClick={() => hide.mutate(!row.hidden)} disabled={hide.isPending}>{row.hidden ? "Unhide comment" : "Hide comment"}</Button>
              ) : null}
              {row.canRemove ? <Button variant="outline" onClick={() => setDeleting(true)} disabled={remove.isPending}>Delete comment</Button> : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Only an owner or admin can hide or delete comments.</p>
          )}
          {row.hidden ? <p className="text-sm text-muted-foreground" role="status">Hidden from the public. You can unhide it any time.</p> : null}
          {hide.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{failure(hide.error, "That change was not saved. Try again.")}</p> : null}
          {remove.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{failure(remove.error, "The comment was not deleted. Try again.")}</p> : null}
          {row.repliesCursor ? <div><Button variant="outline" size="sm" onClick={() => moreReplies.mutate()} disabled={moreReplies.isPending}>{moreReplies.isPending ? "Loading" : "Show more replies"}</Button></div> : null}
          {moreReplies.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{failure(moreReplies.error, "Could not load more replies. Try again.")}</p> : null}
          <p className="text-micro text-muted-foreground">Reply, hide, unhide and delete use the {MODERATION_PERMISSION[meta]} permission you gave Peakhour for {channelName(meta)}.</p>
        </div>
      ) : null}

      <p className="text-sm text-muted-foreground">
        A buying question? <Link className="underline" href="/dashboard/leads">Take it to Leads</Link>. A complaint or a service issue? <Link className="underline" href="/dashboard/inbox">Take it to Inbox</Link>.
      </p>

      <ConfirmAction
        open={asking}
        onOpenChange={setAsking}
        title="Send this reply?"
        what="Your reply is posted under the comment, in public."
        where={whereLine}
        cost={0}
        confirmLabel="Send reply"
        onConfirm={() => send.mutate()}
        pending={send.isPending}
      />
      {meta ? (
        <ConfirmAction
          open={deleting}
          onOpenChange={setDeleting}
          title="Delete this comment?"
          what="The comment is removed from your post for everyone, and it cannot be undone. Hide it instead if you only want it off the post."
          where={`On ${channelName(row.channel)}`}
          confirmLabel="Delete comment"
          cancelLabel="Keep it"
          destructive
          onConfirm={() => remove.mutate()}
          pending={remove.isPending}
        />
      ) : null}
    </section>
  );
}
