"use client";

import { newActionKey } from "@/lib/api";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Info } from "lucide-react";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ConfirmAction } from "@/components/console/confirm-action";
import { PriceButton } from "@/components/console/price-button";
import { StatusPill } from "@/components/console/status-pill";
import { useActionCost } from "@/components/dashboard/action-cost";
import { engagementFor } from "@/lib/api/meta-engagement";
import { commentsApi, type CommentState, type HandoffKind, type RepeatOffer } from "@/lib/api/comments";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import type { SavedReply } from "@/lib/api/saved-replies";
import { buildAuthorOptions } from "@/lib/linkedin-composer";
import { consolePriceOf } from "@/lib/content-console";
import { channelName } from "@/lib/channel-catalogue";
import { ageOf, fillSaved, pickWording, refOf, splitSaved, type LocalMark } from "@/lib/comment-view";
import { addReplies, dropRow, fromMeta, MODERATION_PERMISSION, setRowHidden, type CommentRow } from "@/lib/content-comments";
import { commentsErrorMessage, replyBlocker } from "@/lib/meta-comments-view";
import { useLinkedInIdentity } from "../../linkedin/_components/composer-identity";
import { patchFeed, patchRows } from "./cache";

/**
 * The detail of one comment (Content > Comments): the post above it, the thread, the one card that fits it, and the reply box. Everything sits in one card.
 *  - Nothing is drafted until "Draft with Peakhour" is pressed (30 Peaks, shown on the button). A saved reply or your own words are free.
 *  - "Open a lead" shows only on a buying question and "Send to Support" only on a complaint; once done, the card shows the linked item and ITS status, read from the api, never a copy.
 *  - Send does not post at once: the page holds it for a few seconds so Undo works (see page.tsx).
 */
export interface DetailProps {
  row: CommentRow;
  /** The replies loaded under this comment (Facebook and Instagram), oldest first; `focusId` marks the one a link pointed at. */
  replies?: CommentRow[];
  focusId?: string | null;
  state: CommentState | undefined;
  local: LocalMark | undefined;
  saved: SavedReply[];
  canModerate: boolean;
  /** An owner, admin or editor: a viewer reads comments but changes nothing (no Done, Send, lead or Support). */
  canAct: boolean;
  /** "Peakhour spots a reply you repeat", for this person's last send. */
  repeat: RepeatOffer | null;
  onSend: (row: CommentRow, text: string, savedId?: string, authorKey?: string | null) => void;
  onDone: (row: CommentRow) => void;
  onPin: () => void;
  onRepeatSave: (text: string) => void;
  onRepeatDismiss: () => void;
  onNotice: (message: string) => void;
}

/** X's post limit: a reply longer than this is refused by X, so Send waits until it fits. */
// the api refuses an X reply over 280 characters counted as the api counts them (string length), so the box counts the same way: a count that differed would pass what the api then refuses
const X_REPLY_MAX = 280;
const HANDOFF_WORD: Record<HandoffKind, string> = { lead: "Lead", support: "Support" };
const STATUS_WORD: Record<string, string> = { queued: "New", in_review: "Being handled", waiting_on_customer: "Waiting for them", resolved: "Done", closed: "Closed" };

/** A reply on X is a priced post: the price is on the Send button. Only an X comment reads the price. */
function XSendButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  const price = consolePriceOf(useActionCost("xReply"));
  return <PriceButton size="sm" price={price} disabled={disabled} onClick={onClick}>Send</PriceButton>;
}

export function CommentDetail(p: DetailProps) {
  const { row } = p;
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [from, setFrom] = useState<{ id: string; title: string; missing: string[] } | null>(null);
  const [drafted, setDrafted] = useState(false);
  const [picking, setPicking] = useState(false);
  const [showPost, setShowPost] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const identity = useLinkedInIdentity();
  const options = useMemo(() => (identity.data ? buildAuthorOptions(identity.data) : []), [identity.data]);
  const [authorKey, setAuthorKey] = useState<string | null>(null);
  const chosen = authorKey ?? options[0]?.value ?? null;
  const meta = row.channel === "facebook" || row.channel === "instagram" ? row.channel : null;
  const draftCost = consolePriceOf(useActionCost(row.channel === "linkedin" ? "linkedinReply" : "commentsReply"));

  // the page keys this component by the comment, so a draft or saved reply never carries to another one

  const draft = useMutation({
    mutationFn: async () => {
      if (row.channel === "linkedin") return (await linkedInContentApi.suggestReply({ commentText: row.text })).reply;
      return (await commentsApi.draft({ app: row.channel as "instagram" | "facebook" | "x", commentText: row.text, ...(row.post?.text ? { postText: row.post.text } : {}) }, newActionKey())).reply;
    },
    onSuccess: (reply) => {
      setText(reply);
      setDrafted(true);
      setFrom(null);
    },
  });
  const handoff = useMutation({
    mutationFn: (kind: HandoffKind) => commentsApi.handoff(refOf(row), kind, row.target.postId ?? row.target.postUrn),
    onSuccess: (_r, kind) => {
      void qc.invalidateQueries({ queryKey: ["comment-states"] });
      p.onNotice(kind === "lead" ? "Lead opened, linked to this comment." : "Sent to Support, linked to this comment.");
    },
  });
  const { hide, remove } = useModeration(row, meta, p.onPin, () => { setDeleting(false); p.onNotice(`Comment deleted on ${channelName(row.channel)}.`); });
  const moreReplies = useMutation({
    mutationFn: () => engagementFor(meta!).replies(row.target.owner!, row.target.postId!, row.id, row.repliesCursor!),
    onSuccess: (page) => {
      const more = page.comments.map((c) => ({ ...fromMeta(meta!, row.target.owner!, row.target.postId!, undefined, c, row.ownerLabel)[0]!, on: `a reply to ${row.author} on ${row.on}`, parentId: row.id, open: false, replyCount: 0 }));
      patchRows(qc, row.channel, (d) => addReplies(d, row.id, more, page.nextCursor));
    },
  });

  // Facebook and Instagram let only an owner or admin reply, as the api does; a reply to a reply is read here, answered under the comment it belongs to
  const canReplyHere = p.canAct && (row.channel !== "x" || !!row.target.tweetId) && (!meta || (p.canModerate && !row.parentId));
  const asPage = row.channel === "linkedin" ? options.find((o) => o.value === chosen) : undefined;
  const as = row.channel === "linkedin" ? (asPage ? asPage.label : "your LinkedIn account") : row.channel === "instagram" ? (row.ownerLabel?.startsWith("@") ? row.ownerLabel : "your Instagram account") : row.channel === "x" ? "your X account" : (row.ownerLabel ?? "your Facebook Page");
  const blocker = meta && text.trim() ? replyBlocker(text, meta) : row.channel === "x" && text.trim().length > X_REPLY_MAX ? `An X reply takes up to ${X_REPLY_MAX} characters. This one is ${text.trim().length}.` : null;
  // answered or done comes from this screen's own action OR the api's status OR the app itself (a reply is already under it): either way there is no reply box
  const answered = !!p.local?.sent || !!p.local?.answered || p.state?.state === "answered" || (!row.open && !p.local?.done && p.state?.state !== "done");
  const doneNoReply = (!!p.local?.done || p.state?.state === "done") && !p.local?.sent;
  // only the saved replies that are for this comment's app
  const forThis = p.saved.filter((s) => !s.channels?.length || s.channels.includes(row.channel));
  const inList = forThis.length > 0;
  const { fit, rest } = splitSaved(forThis, row.text);
  const useSaved = (s: SavedReply) => {
    const filled = fillSaved(pickWording(s, s.usageCount), { author: row.author, product: undefined });
    setText(filled.text);
    setFrom({ id: s.id, title: s.title, missing: filled.missing });
    setDrafted(false);
    setPicking(false);
  };
  const ho = p.state?.handoff;
  const link = ho ? (
    <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-transparent bg-state-info/12 px-2.5 py-2 text-sm" data-slot="comment-link">
      <span className="min-w-0 flex-1">
        <b className="font-semibold">{HANDOFF_WORD[ho.kind]} · {STATUS_WORD[ho.status] ?? ho.status}</b>
        <span className="block text-xs text-muted-foreground">{ho.open ? `${HANDOFF_WORD[ho.kind]} stays open until that team closes it.` : "That team has closed it."}</span>
      </span>
      <Button asChild size="sm" variant="outline"><Link href={ho.kind === "lead" ? "/dashboard/leads" : "/dashboard/inbox"}>{ho.kind === "lead" ? "Open in Leads" : "Open in Inbox"}</Link></Button>
    </div>
  ) : answered || row.hidden || !p.canAct ? null : row.category === "buying" ? (
    <div className="flex flex-wrap items-center gap-2.5 rounded-lg border px-2.5 py-2 text-sm">
      <span className="min-w-0 flex-1"><b className="font-semibold">Buying question</b><span className="block text-xs text-muted-foreground">Your team follows up privately in Leads.</span></span>
      <Button size="sm" variant="outline" disabled={handoff.isPending} onClick={() => handoff.mutate("lead")}>Open a lead</Button>
    </div>
  ) : row.category === "complaint" ? (
    <div className="flex flex-wrap items-center gap-2.5 rounded-lg border px-2.5 py-2 text-sm">
      <span className="min-w-0 flex-1"><b className="font-semibold">Complaint</b><span className="block text-xs text-muted-foreground">Support sorts it out in a private chat.</span></span>
      <Button size="sm" variant="outline" disabled={handoff.isPending} onClick={() => handoff.mutate("support")}>Send to Support</Button>
    </div>
  ) : null;

  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" aria-label={`Comment from ${row.author}`}>
      {row.post || row.on ? (
        <div className="flex flex-col gap-2 rounded-lg bg-muted px-2.5 py-2 text-sm" data-slot="comment-post">
          <div className="flex items-center gap-2.5">
            <span className="min-w-0 flex-1 truncate"><b className="font-semibold">{row.on}</b> <span className="text-muted-foreground">· {channelName(row.channel)} post</span></span>
            {row.post?.text ? <Button size="sm" variant="ghost" aria-expanded={showPost} onClick={() => setShowPost((v) => !v)}>{showPost ? "Hide post" : "Show post"}</Button> : null}
          </div>
          {showPost && row.post?.text ? <p className="whitespace-pre-wrap rounded-md border bg-card px-2.5 py-2 text-sm">{row.post.text}{row.permalink ? <> <a className="underline" href={row.permalink} target="_blank" rel="noreferrer">Open on {channelName(row.channel)}</a></> : null}</p> : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-baseline gap-2">
        <ChannelLogo channel={row.channel} showName />
        <h2 className="text-base font-semibold">{row.author}</h2>
        <span className="text-micro text-muted-foreground">{channelName(row.channel)} comment · {ageOf(row.at)} ago</span>
        {row.hidden ? <StatusPill tone="lock" className="ml-auto">Hidden</StatusPill> : null}
        {row.permalink && !row.post?.text ? <a className="ml-auto text-sm underline" href={row.permalink} target="_blank" rel="noreferrer">Open on {channelName(row.channel)}</a> : null}
      </div>
      <p className={`whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm${row.hidden ? " opacity-60" : ""}`}>{row.text}</p>
      {p.local?.sent ? <p className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-md bg-primary/10 px-3 py-2 text-sm">{p.local.sent}<small className="block text-xs text-muted-foreground">Sent by you · public</small></p> : null}
      {doneNoReply ? <p className="text-sm text-muted-foreground" role="status">Marked done. No reply was posted.</p> : null}
      {link}
      {p.replies && p.replies.length > 0 ? (
        <div className="flex flex-col gap-1.5" role="group" aria-label="Replies">
          {p.replies.map((r) => <ReplyLine key={r.key} reply={r} meta={meta} canModerate={p.canModerate} focus={p.focusId === r.id} onNotice={p.onNotice} />)}
        </div>
      ) : null}

      {row.hidden ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground" role="status">Hidden from the public. You can unhide it any time.</p>
          {p.canModerate ? (
            <div className="flex flex-wrap gap-2">
              {row.canHide ? <Button size="sm" variant="outline" onClick={() => hide.mutate(false)} disabled={hide.isPending}>Unhide comment</Button> : null}
              {row.canRemove ? <Button size="sm" variant="outline" onClick={() => setDeleting(true)} disabled={remove.isPending}>Delete comment</Button> : null}
              {meta && (row.canHide || row.canRemove) ? <PermissionTip app={meta} /> : null}
            </div>
          ) : null}
        </div>
      ) : answered || doneNoReply ? null : canReplyHere ? (
        <div className="flex flex-col gap-2 border-t pt-3">
          {row.channel === "linkedin" && options.length > 1 ? (
            <label className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">Public reply as</span>
              <select className="h-9 rounded-md border bg-background px-2 text-sm" value={chosen ?? ""} onChange={(e) => setAuthorKey(e.target.value)}>
                {options.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.sublabel})</option>)}
              </select>
            </label>
          ) : <span className="text-xs text-muted-foreground">Public reply as {as}. Everyone who sees the post can read it.</span>}
          <Textarea value={text} onChange={(e) => { setText(e.target.value); setDrafted(false); }} rows={3} aria-label="Your reply" placeholder="Write a reply…" className={drafted ? "bg-brand-soft" : undefined} />
          {row.category === "buying" ? <p className="text-xs text-muted-foreground">Everyone sees this reply. Prices go in the lead, privately.</p> : null}
          {blocker ? <p className="text-sm text-muted-foreground">{blocker}</p> : null}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="outline" aria-haspopup="menu" aria-expanded={picking} disabled={!inList} onClick={() => setPicking((v) => !v)}>Saved replies ▾</Button>
            <PriceButton size="sm" variant="outline" price={draftCost} disabled={draft.isPending} onClick={() => draft.mutate()}>{drafted ? "Draft again" : "Draft with Peakhour"}</PriceButton>
            <span className="flex-1" />
            <Button size="sm" variant="ghost" onClick={() => p.onDone(row)}>Done</Button>
            {row.channel === "x" ? (
              <XSendButton disabled={!text.trim() || !!blocker} onClick={() => p.onSend(row, text.trim(), from?.id, chosen)} />
            ) : (
              <Button size="sm" disabled={!text.trim() || !!blocker} onClick={() => p.onSend(row, text.trim(), from?.id, chosen)}>Send</Button>
            )}
          </div>
          {drafted ? <span className="text-xs text-muted-foreground">Drafted by Peakhour. Edit it before you send.</span> : null}
          {from ? <span className="text-xs text-muted-foreground">From “{from.title}”, filled in for {row.author.split(" ")[0]} · free{from.missing.length ? `. Check ${from.missing.join(" and ")}: the comment did not say.` : ""}</span> : null}
          {draft.isError ? <p role="alert" className="text-sm text-destructive-on-tint">Couldn&apos;t draft a reply. Write your own.</p> : null}
          {picking ? (
            <div role="group" aria-label="Saved replies" className="flex max-h-72 flex-col gap-0.5 overflow-auto rounded-lg border bg-card p-1 text-sm shadow-sm">
              {fit.length ? <h3 className="px-2 pb-0.5 pt-1.5 text-xs font-semibold uppercase text-muted-foreground">Fits this comment</h3> : null}
              {fit.map((s) => <SavedChoice key={s.id} s={s} row={row} onUse={useSaved} />)}
              {rest.length ? <h3 className="px-2 pb-0.5 pt-1.5 text-xs font-semibold uppercase text-muted-foreground">All saved replies</h3> : null}
              {rest.map((s) => <SavedChoice key={s.id} s={s} row={row} onUse={useSaved} />)}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="border-t pt-3 text-sm text-muted-foreground">{!p.canAct ? "You can read comments here. An owner, admin or editor can answer them." : row.channel === "x" ? "This mention has no post id to reply to. Open it on X to answer." : meta && row.parentId ? "A reply to a reply is read here. Answer under the comment it belongs to." : "Only an owner or admin can reply to Facebook and Instagram comments."}</p>
      )}

      {p.repeat ? (
        <div className="flex flex-wrap items-center gap-2.5 rounded-lg bg-brand-soft px-3 py-2 text-sm" data-slot="repeat-tip">
          <span className="min-w-48 flex-1">You&apos;ve sent nearly this reply {p.repeat.times} times this week.</span>
          <Button size="sm" variant="outline" onClick={() => p.onRepeatSave(p.repeat!.text)}>Save as a saved reply</Button>
          <Button size="sm" variant="ghost" onClick={p.onRepeatDismiss}>Not now</Button>
        </div>
      ) : null}

      {meta && !p.canModerate ? <p className="text-sm text-muted-foreground">Only an owner or admin can hide or delete comments.</p> : null}
      {meta && !row.hidden && (canReplyHere || (p.canModerate && (row.canHide || row.canRemove))) ? (
        <div className="flex flex-wrap items-center gap-2">
          {p.canModerate && row.canHide ? <Button size="sm" variant="outline" onClick={() => hide.mutate(true)} disabled={hide.isPending}>Hide comment</Button> : null}
          {p.canModerate && row.canRemove ? <Button size="sm" variant="outline" onClick={() => setDeleting(true)} disabled={remove.isPending}>Delete comment</Button> : null}
          <PermissionTip app={meta} />
        </div>
      ) : null}
      {hide.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{commentsErrorMessage(hide.error, "That change was not saved. Try again.")}</p> : null}
      {remove.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{commentsErrorMessage(remove.error, "The comment was not deleted. Try again.")}</p> : null}
      {handoff.isError ? <p role="alert" className="text-sm text-destructive-on-tint">That did not go through. Try again.</p> : null}
      {meta && row.repliesCursor ? <div><Button variant="outline" size="sm" onClick={() => moreReplies.mutate()} disabled={moreReplies.isPending}>{moreReplies.isPending ? "Loading" : "Show more replies"}</Button></div> : null}
      {moreReplies.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{commentsErrorMessage(moreReplies.error, "Could not load more replies. Try again.")}</p> : null}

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

/** Hide, unhide and delete one Facebook or Instagram comment, or one reply under it: the row changes at once, a refused change puts back just that row. */
function useModeration(row: CommentRow, meta: "facebook" | "instagram" | null, onPin: (() => void) | undefined, onDeleted: () => void) {
  const qc = useQueryClient();
  const listKey = ["content-comments", row.channel];
  const hide = useMutation({
    mutationFn: (hidden: boolean) => engagementFor(meta!).hide(row.target.owner!, row.target.postId!, row.target.commentId!, hidden),
    onMutate: async (hidden) => {
      onPin?.();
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
      patchRows(qc, row.channel, (d) => dropRow(d, row.id));
      patchFeed(qc, row.channel, (f) => ({ ...f, removed: [...f.removed, row.id] }));
      onDeleted();
    },
    onSettled: () => patchFeed(qc, row.channel, (f) => ({ ...f, pending: f.pending.filter((id) => id !== row.id) })),
  });
  return { hide, remove };
}

/** One reply under a comment, read in the thread. A moderator can hide or delete it here; nobody answers a reply from here (answer under the comment it belongs to). */
function ReplyLine({ reply, meta, canModerate, focus, onNotice }: { reply: CommentRow; meta: "facebook" | "instagram" | null; canModerate: boolean; focus: boolean; onNotice: (m: string) => void }) {
  const [deleting, setDeleting] = useState(false);
  const { hide, remove } = useModeration(reply, meta, undefined, () => { setDeleting(false); onNotice(`Reply deleted on ${channelName(reply.channel)}.`); });
  return (
    <div data-slot="comment-reply" aria-current={focus ? "true" : undefined} className={`flex flex-col gap-1 rounded-md border px-3 py-2 text-sm${focus ? " border-primary" : ""}${reply.hidden ? " opacity-60" : ""}`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <b className="font-semibold">{reply.author}</b>
        <span className="text-micro text-muted-foreground">{ageOf(reply.at)} ago</span>
        {reply.hidden ? <StatusPill tone="lock" className="ml-auto">Hidden</StatusPill> : null}
      </div>
      <p className="whitespace-pre-wrap">{reply.text}</p>
      {meta && canModerate ? (
        <div className="flex flex-wrap gap-2">
          {reply.canHide ? <Button size="sm" variant="ghost" onClick={() => hide.mutate(!reply.hidden)} disabled={hide.isPending}>{reply.hidden ? "Unhide reply" : "Hide reply"}</Button> : null}
          {reply.canRemove ? <Button size="sm" variant="ghost" onClick={() => setDeleting(true)} disabled={remove.isPending}>Delete reply</Button> : null}
        </div>
      ) : null}
      {hide.isError || remove.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{commentsErrorMessage(hide.error ?? remove.error, "That change was not saved. Try again.")}</p> : null}
      {meta ? (
        <ConfirmAction open={deleting} onOpenChange={setDeleting} title="Delete this reply?" what="The reply is removed from your post for everyone, and it cannot be undone. Hide it instead if you only want it off the post." where={`On ${channelName(reply.channel)}`} confirmLabel="Delete reply" cancelLabel="Keep it" destructive onConfirm={() => remove.mutate()} pending={remove.isPending} />
      ) : null}
    </div>
  );
}

function SavedChoice({ s, row, onUse }: { s: SavedReply; row: CommentRow; onUse: (s: SavedReply) => void }) {
  return (
    <button type="button" onClick={() => onUse(s)} className="flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-muted focus-visible:bg-muted">
      <b className="font-semibold">{s.title}</b>
      <span className="max-w-full truncate text-xs text-muted-foreground">{fillSaved(pickWording(s, s.usageCount), { author: row.author }).text}</span>
    </button>
  );
}

/** A small info toggletip in the comment's actions row: which permission reply, hide, unhide and delete run on (one per comment; a reply's own Hide and Delete are covered by it). Tap, Enter or Space opens it; Escape closes it. */
function PermissionTip({ app }: { app: "facebook" | "instagram" }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Which permission these actions use" data-slot="permission-tip" className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <Info className="size-4" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 text-xs">
        Reply, hide, unhide and delete use the {channelName(app)} permission {MODERATION_PERMISSION[app]}.
      </PopoverContent>
    </Popover>
  );
}
