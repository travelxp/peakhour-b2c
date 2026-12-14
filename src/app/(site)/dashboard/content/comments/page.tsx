"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  dropRow,
  setRowHidden,
  visibleComments,
  type CommentChannel,
  type CommentFilter,
  type CommentRow,
  type SourceState,
} from "@/lib/content-comments";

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

const MAX_POSTS = 5;

async function loadMeta(channel: "facebook" | "instagram"): Promise<CommentRow[]> {
  const eng = engagementFor(channel);
  const owners = await eng.owners();
  const owner = owners[0];
  if (!owner) return [];
  const posts = (await eng.posts(owner.id)).filter((p) => (p.commentCount ?? 1) > 0).slice(0, MAX_POSTS);
  const pages = await Promise.all(posts.map((p) => eng.comments(owner.id, p.id)));
  return pages.flatMap((page, i) => page.comments.map((c) => fromMeta(channel, owner.id, posts[i]!.id, posts[i]!.text, c)));
}

function Comments() {
  const summary = useHomeSummary();
  const [filterRaw, setFilter] = useUrlParam("channel", "all");
  const filter = filterOf(filterRaw);
  const connected = useMemo(() => {
    if (!summary.data) return null;
    return new Set(summary.data.channels.filter((c) => c.health !== "disconnected").flatMap((c) => { const k = contentChannelKey(c.key); return k ? [k as string] : []; }));
  }, [summary.data]);
  const on = (k: CommentChannel) => connected?.has(k) ?? false;

  const li = useQuery({ queryKey: ["content-comments", "linkedin"], enabled: on("linkedin"), staleTime: 60_000, retry: false, queryFn: async () => (await linkedInContentApi.interactions({ filter: "needs_reply", limit: 30 })).rows.map(fromLinkedIn).filter((r): r is CommentRow => !!r) });
  const x = useQuery({ queryKey: ["content-comments", "x"], enabled: on("x"), staleTime: 60_000, retry: false, queryFn: async () => (await xApi.listMentions({ filter: "all", sort: "recent", limit: 30 })).mentions.map(fromX) });
  const fb = useQuery({ queryKey: ["content-comments", "facebook"], enabled: on("facebook"), staleTime: 60_000, retry: false, queryFn: () => loadMeta("facebook") });
  const ig = useQuery({ queryKey: ["content-comments", "instagram"], enabled: on("instagram"), staleTime: 60_000, retry: false, queryFn: () => loadMeta("instagram") });
  const qs: Record<CommentChannel, typeof li> = { linkedin: li, x, facebook: fb, instagram: ig };

  const sources: SourceState[] = COMMENT_CHANNELS.filter(on).map((channel) => {
    const q = qs[channel];
    return { channel, status: q.isError ? "error" : q.data ? "ok" : "loading", rows: q.data ?? [] };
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
  const refetch = (c: CommentChannel) => void qs[c].refetch();
  const chips = [{ key: "all", label: "All" }, ...sources.map((s) => ({ key: s.channel, label: channelName(s.channel) }))].concat((["buying", "complaint"] as const).map((k) => ({ key: k, label: CATEGORY_LABEL[k] }))).map((c) => ({ ...c, count: chipCount(sources, c.key as CommentFilter) }));

  return (
    <Shell>
      {failed.map((s) => (
        <ErrorState key={s.channel} what={`${channelName(s.channel)} comments`} reason="They are not counted here." onRetry={() => refetch(s.channel)} />
      ))}
      <Toolbar chips={chips} value={filter} onChange={setFilter} />
      {rows.length === 0 ? (
        sources.some((s) => s.status === "loading") ? (
          <LoadingState shape="split" label="Loading comments" />
        ) : (
          <EmptyState title="No comments waiting" text="New comments on your posts show up here." />
        )
      ) : (
        <QueueSplit
          items={rows}
          itemKey={(r) => r.key}
          listLabel="Comments"
          renderItem={(r) => (
            <>
              <ChannelLogo channel={r.channel} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-baseline gap-2">
                  <span className="truncate font-medium">{r.author}</span>
                  <span className="ml-auto shrink-0 text-micro text-muted-foreground">{formatRelative(r.at)}</span>
                </span>
                <span className="line-clamp-2 text-sm text-muted-foreground">{r.text}</span>
                {r.category ? <span><StatusPill tone={r.category === "complaint" ? "crit" : "gold"}>{CATEGORY_WORD[r.category]}</StatusPill></span> : null}
              </span>
            </>
          )}
          renderDetail={(r) => <Detail key={r.key} row={r} />}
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

function Detail({ row }: { row: CommentRow }) {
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
      void qc.invalidateQueries({ queryKey: ["content-comments", row.channel] });
    },
  });

  const { org, orgs } = useAuth();
  const canModerate = canManageDesk(orgs.find((o) => o._id === org?._id)?.role ?? null);
  const [deleting, setDeleting] = useState(false);
  const meta = row.channel === "facebook" || row.channel === "instagram" ? row.channel : null;
  const listKey = ["content-comments", row.channel];
  const hide = useMutation({
    mutationFn: (hidden: boolean) => engagementFor(meta!).hide(row.target.owner!, row.target.postId!, row.target.commentId!, hidden),
    // the row changes at once; a refused change puts it back
    onMutate: async (hidden) => {
      await qc.cancelQueries({ queryKey: listKey });
      const before = qc.getQueryData<CommentRow[]>(listKey);
      qc.setQueryData<CommentRow[]>(listKey, (d) => (d ? setRowHidden(d, row.id, hidden) : d));
      return { before };
    },
    onError: (_e, _h, ctx) => qc.setQueryData(listKey, ctx?.before),
  });
  const remove = useMutation({
    mutationFn: () => engagementFor(meta!).remove(row.target.owner!, row.target.postId!, row.target.commentId!),
    onSuccess: () => {
      setDeleting(false);
      qc.setQueryData<CommentRow[]>(listKey, (d) => (d ? dropRow(d, row.id) : d));
    },
  });

  const canReplyHere = row.channel !== "x";
  const asPage = row.channel === "linkedin" ? options.find((o) => o.value === chosen) : undefined;
  const as = row.channel === "linkedin" ? (asPage ? asPage.label : "your LinkedIn account") : `your ${channelName(row.channel)} Page`;

  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" aria-label={`Comment from ${row.author}`}>
      <div className="flex flex-wrap items-center gap-2">
        <ChannelLogo channel={row.channel} showName />
        <span className="font-medium">{row.author}</span>
        <span className="text-micro text-muted-foreground">on {row.on} · {formatRelative(row.at)}</span>
        {row.open ? <span className="ml-auto"><StatusPill tone="high">Needs a reply</StatusPill></span> : <span className="ml-auto"><StatusPill tone="ok">Answered</StatusPill></span>}
      </div>
      <p className="whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">{row.text}</p>

      {canReplyHere ? (
        done ? (
          <p className="text-sm" role="status">Reply sent as {as}.</p>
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
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => setAsking(true)} disabled={!text.trim() || send.isPending}>Reply as Page</Button>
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
          {hide.isError ? <p role="alert" className="text-sm text-destructive-on-tint">That change was not saved. Try again.</p> : null}
          {remove.isError ? <p role="alert" className="text-sm text-destructive-on-tint">The comment was not deleted. Try again.</p> : null}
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
        where={`On ${channelName(row.channel)}, as ${as}`}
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
