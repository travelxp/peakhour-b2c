"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { AssignedTo } from "./_components/assigned-to";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { channelName } from "@/lib/channel-catalogue";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { useUrlParam } from "@/hooks/use-url-param";
import { newActionKey, whileKeepalive } from "@/lib/api";
import { engagementFor } from "@/lib/api/meta-engagement";
import { linkedInContentApi, type LinkedInAuthor } from "@/lib/api/linkedin-content";
import { xApi } from "@/lib/api/x";
import { commentsApi, type CommentRef, type CommentState, type ReadyReply, type RepeatOffer } from "@/lib/api/comments";
import { savedRepliesApi } from "@/lib/api/saved-replies";
import { authorFromKey, buildAuthorOptions } from "@/lib/linkedin-composer";
import { useLinkedInIdentity } from "../linkedin/_components/composer-identity";
import { contentChannelKey } from "@/lib/content-console";
import { formatRelative } from "@/lib/scheduler/format";
import { CATEGORY_WORD } from "@/lib/comment-category";
import { canManageDesk } from "@/lib/inbox-desk";
import { useAuth } from "@/providers/auth-provider";
import { COMMENT_CHANNELS, fromLinkedIn, fromX, needsReauth, reauthNotice, setRowAnswered, type CommentChannel, type CommentRow } from "@/lib/content-comments";
import { loadMetaFeed, loadMoreComments, loadOlderPosts, mergeLoaded, mergeReload, type MetaFeed } from "@/lib/content-comments-meta";
import { refKey, refOf, settledKeys, sortComments, splitFold, tabOf, undoWindow, type CommentTab, type LocalMark } from "@/lib/comment-view";
import { patchRows, rowsOf, type Data, type XFeed } from "./_components/cache";
import { CommentDetail } from "./_components/comment-detail";
import { ReadyPanel } from "./_components/ready-panel";
import { SavedRepliesSheet } from "./_components/saved-replies-sheet";

/**
 * Content > Comments: one queue of public comments across Instagram, Facebook, LinkedIn and X, most urgent first.
 *  - Tabs: Needs a reply, Answered, Hidden. A source that fails to load shows an error and a "?" count, never an empty list.
 *  - Thank-yous and casual lines fold into one row at the bottom (Show, Mark all done).
 *  - Send waits a few seconds so Undo works; Done has Undo too. Nothing is drafted until the merchant presses "Draft with Peakhour" (its Peaks are on the button).
 *  - The status of a comment (answered, linked lead or Support item) comes from the api (/v1/comments/states), read at lookup, never copied.
 */
export default function ContentCommentsPage() {
  return (
    <Suspense fallback={null}>
      <Comments />
    </Suspense>
  );
}

const TAB_WORD: Record<CommentTab, string> = { need: "Needs a reply", ans: "Answered", hid: "Hidden" };
const tabOfParam = (raw: string): CommentTab => (raw === "ans" || raw === "hid" ? raw : "need");
const appOfParam = (raw: string): CommentChannel | "all" => ((COMMENT_CHANNELS as readonly string[]).includes(raw) ? (raw as CommentChannel) : "all");

interface Notice {
  id: number;
  /** The comment this notice is about, so a later message about it replaces it. */
  key?: string;
  text: string;
  undo?: () => void;
}

/** A comment with an answered or done status, or a hand-off, is never checked again; a row that only holds a link-less shell is. */
const settledState = (s: CommentState | undefined): boolean => !!s && (!!s.state || !!s.handoff);

function Comments() {
  const summary = useHomeSummary();
  const qc = useQueryClient();
  const { org, orgs } = useAuth();
  const role = orgs.find((o) => o._id === org?._id)?.role ?? null;
  const canModerate = canManageDesk(role);
  const canAct = role !== null && role !== "viewer";
  const [tabRaw, setTab] = useUrlParam("tab", "need");
  const [appRaw, setApp] = useUrlParam("channel", "all");
  const [orderRaw, setOrder] = useUrlParam("order", "urgent");
  const tab = tabOfParam(tabRaw);
  const app = appOfParam(appRaw);
  const order = orderRaw === "oldest" ? "oldest" : "urgent";
  const [search, setSearch] = useState("");
  const [showFold, setShowFold] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [local, setLocal] = useState<Record<string, LocalMark>>({});
  const [repeat, setRepeat] = useState<Record<string, RepeatOffer>>({});
  const [readyHidden, setReadyHidden] = useState(false);
  const urlItem = useSearchParams()?.get("item") ?? null;
  const [pinned, setPinned] = useState<string | null>(null);
  // a Send waits its Undo window; leaving the page (or closing the tab) posts what is waiting, it never drops a reply silently
  const pending = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; fire: () => Promise<void> }>());
  // the api write each comment last made (Done), so an Undo is sent after it and never races it
  const writes = useRef(new Map<string, Promise<unknown>>());
  // the Idempotency-Key of an X reply, per comment and text; kept until that reply went, so a retry is the same action
  const xKeys = useRef(new Map<string, Record<string, string>>());
  // the X mentions already marked read from here (each once). Only a person who can act marks one, and only once it is answered (or done and past Undo): opening one never does,
  // since the first comment is opened for you and would leave "Needs a reply" unanswered.
  const xRead = useRef(new Set<string>());
  const markRead = useCallback((row: CommentRow) => {
    if (!canAct || row.channel !== "x" || !row.open || xRead.current.has(row.id)) return;
    xRead.current.add(row.id);
    void xApi.markMentionRead(row.id).catch(() => xRead.current.delete(row.id));
  }, [canAct]);
  // X comments marked Done wait out their Undo window before they are marked read (an Undo then has nothing to undo on X)
  const doneTimers = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; row: CommentRow }>());
  const markReadRef = useRef(markRead);
  useEffect(() => { markReadRef.current = markRead; }, [markRead]);
  const dropKeys = useCallback((rowKey: string) => xKeys.current.forEach((_v, k) => { if (k.startsWith(`${rowKey}\n`)) xKeys.current.delete(k); }), []);
  useEffect(() => {
    // sent with `keepalive`, so the browser finishes the post even as the tab goes away
    const flush = () => pending.current.forEach((w) => { clearTimeout(w.timer); void whileKeepalive(() => w.fire()); });
    // a reply still waiting its Undo window: closing the tab asks first
    const warn = (e: BeforeUnloadEvent) => { if (pending.current.size > 0) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", warn);
    const timers = doneTimers.current;
    // leaving the page ends every Undo, so a Done still waiting is final now
    const settleDone = () => timers.forEach((d) => { clearTimeout(d.timer); markReadRef.current(d.row); });
    return () => { window.removeEventListener("pagehide", flush); window.removeEventListener("beforeunload", warn); flush(); settleDone(); };
  }, []);
  const say = (text: string, undo?: () => void, key?: string) => setNotice((n) => ({ id: (n?.id ?? 0) + 1, text, undo, ...(key ? { key } : {}) }));
  const identity = useLinkedInIdentity();
  const authorOptions = useMemo(() => (identity.data ? buildAuthorOptions(identity.data) : []), [identity.data]);
  const defaultAuthor = authorOptions[0]?.value ?? null;

  const more = useMutation({
    mutationFn: async ({ kind, feeds }: { kind: "comments" | "posts"; feeds: Array<{ channel: "facebook" | "instagram"; feed: MetaFeed }> }) => {
      await Promise.all(feeds.map(async ({ channel, feed }) => {
        const next = await (kind === "comments" ? loadMoreComments : loadOlderPosts)(engagementFor(channel), channel, feed);
        // merge into the cache as it is now, so a hide made while this loaded is kept
        qc.setQueryData<Data>(["content-comments", channel], (cur) => (!cur || Array.isArray(cur) || "xCursors" in cur ? cur : mergeLoaded(cur, next, feed)));
      }));
    },
  });
  const connected = useMemo(() => {
    if (!summary.data) return null;
    return new Set(summary.data.channels.filter((c) => c.health !== "disconnected").flatMap((c) => { const k = contentChannelKey(c.key); return k ? [k as string] : []; }));
  }, [summary.data]);
  const on = (k: CommentChannel) => connected?.has(k) ?? false;

  // a reload merges into the rows on screen: paged rows stay, and a hide or delete in flight is not overridden
  const reload = async (channel: "facebook" | "instagram") => {
    const fresh = await loadMetaFeed(engagementFor(channel), channel);
    const prev = qc.getQueryData<Data>(["content-comments", channel]);
    return mergeReload(prev && !Array.isArray(prev) && !("xCursors" in prev) ? prev : undefined, fresh);
  };
  const li = useQuery({ queryKey: ["content-comments", "linkedin"], enabled: on("linkedin"), staleTime: 60_000, retry: false, queryFn: async () => (await linkedInContentApi.interactions({ filter: "needs_reply", limit: 30 })).rows.map(fromLinkedIn).filter((r): r is CommentRow => !!r) });
  // X: the unread mentions come first, then the rest; each list keeps its cursor IN the query data, so a remount or a refetch keeps "Load more" and the rows paged in
  const loadX = async (): Promise<XFeed> => {
    const [u, a] = await Promise.all([xApi.listMentions({ filter: "unread", sort: "recent", limit: 30 }), xApi.listMentions({ filter: "all", sort: "recent", limit: 30 })]);
    const prev = qc.getQueryData<Data>(["content-comments", "x"]);
    return mergeXReload(prev && !Array.isArray(prev) && "xCursors" in prev ? prev : undefined, mergeX([], [...u.mentions, ...a.mentions]), { unread: u.nextCursor ?? null, all: a.nextCursor ?? null });
  };
  const moreX = useMutation({
    mutationFn: async () => {
      const cur = qc.getQueryData<Data>(["content-comments", "x"]);
      if (!cur || Array.isArray(cur) || !("xCursors" in cur)) return;
      const c = cur.xCursors;
      const [u, a] = await Promise.all([
        c.unread ? xApi.listMentions({ filter: "unread", sort: "recent", limit: 30, cursor: c.unread }) : null,
        c.all ? xApi.listMentions({ filter: "all", sort: "recent", limit: 30, cursor: c.all }) : null,
      ]);
      const next = [...(u?.mentions ?? []), ...(a?.mentions ?? [])];
      // merged into the cache as it is now, so a send or a Done made while this loaded is kept
      qc.setQueryData<Data>(["content-comments", "x"], (now) => (!now || Array.isArray(now) || !("xCursors" in now) ? now : { rows: mergeX(now.rows, next), xCursors: { unread: u ? (u.nextCursor ?? null) : now.xCursors.unread, all: a ? (a.nextCursor ?? null) : now.xCursors.all } }));
    },
  });
  const x = useQuery({ queryKey: ["content-comments", "x"], enabled: on("x"), staleTime: 60_000, retry: false, queryFn: loadX });
  const fb = useQuery({ queryKey: ["content-comments", "facebook"], enabled: on("facebook"), staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: false, queryFn: () => reload("facebook") });
  const ig = useQuery({ queryKey: ["content-comments", "instagram"], enabled: on("instagram"), staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: false, queryFn: () => reload("instagram") });
  const qs = { linkedin: li, x, facebook: fb, instagram: ig };
  const xFeed = x.data && !Array.isArray(x.data) && "xCursors" in x.data ? x.data : undefined;
  const refetch = (c: CommentChannel) => void qs[c].refetch();

  const sources = COMMENT_CHANNELS.filter(on).map((channel) => {
    const q = qs[channel];
    return { channel, status: (q.isError ? "error" : q.data ? "ok" : "loading") as "error" | "ok" | "loading", rows: rowsOf(q.data as Data | undefined) ?? [], reauth: q.isError && needsReauth(q.error) };
  });
  const allRows = sources.flatMap((s) => s.rows);

  // the api's status for the comments on screen: one read, in blocks of 200
  const refs = allRows.filter((r) => !r.parentId).map(refOf);
  const refsKey = refs.map(refKey).join(",");
  const states = useQuery({
    queryKey: ["comment-states", refsKey],
    enabled: refs.length > 0,
    staleTime: 30_000,
    retry: false,
    // the last answer stays on screen while the next loads, so an answered comment never falls back to "Needs a reply" for a moment
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const blocks: CommentRef[][] = [];
      for (let i = 0; i < refs.length; i += 200) blocks.push(refs.slice(i, i + 200));
      return (await Promise.all(blocks.map((b) => commentsApi.states(b)))).flatMap((r) => r.states);
    },
  });
  const stateMap = useMemo(() => new Map((states.data ?? []).map((s) => [refKey(s), s] as const)), [states.data]);
  const stateOf = (r: CommentRow): CommentState | undefined => stateMap.get(refKey(refOf(r)));

  const savedQ = useQuery({ queryKey: ["saved-replies", "comments"], staleTime: 60_000, retry: false, queryFn: () => savedRepliesApi.list() });
  const saved = useMemo(() => (savedQ.data?.replies ?? []).filter((s) => !s.channels?.length || s.channels.some((c) => (COMMENT_CHANNELS as readonly string[]).includes(c))), [savedQ.data]);
  const roster = saved.some((s) => s.similarMode !== "off");

  const readyQ = useQuery({ queryKey: ["comment-ready"], enabled: roster && canAct, staleTime: 30_000, retry: false, queryFn: () => commentsApi.ready() });

  // similar comments: the loaded open comments go to the api, only when a saved reply asks for it. The api remembers every comment it checked (and what it cost), so asking again is free:
  // a comment is marked here only once the api answered, and a failed call is tried again only when the set of comments changes (or on the next visit).
  const inflight = useRef(new Set<string>());
  const done = useRef(new Set<string>());
  const lastTry = useRef("");
  useEffect(() => {
    if (!roster || !canAct || !states.isSuccess) return;
    const items = allRows.filter((r) => r.open && !r.hidden && !r.parentId && r.channel !== "x").map((r) => ({ r, ref: refOf(r) })).filter((i) => !done.current.has(refKey(i.ref)) && !inflight.current.has(refKey(i.ref)) && !settledState(stateMap.get(refKey(i.ref)))).slice(0, 25);
    if (items.length === 0) return;
    const sig = items.map((i) => refKey(i.ref)).join(",");
    if (lastTry.current === sig) return;
    lastTry.current = sig;
    items.forEach((i) => inflight.current.add(refKey(i.ref)));
    void commentsApi.check(items.map(({ r, ref }) => ({ ...ref, ...(r.target.postId ? { postKey: r.target.postId } : {}), ...(r.target.owner ? { owner: r.target.owner } : {}), author: r.author, text: r.text, at: r.at }))).then((run) => {
      // a comment the api answered for is not sent again; one it could not reach, or never got to, is tried again later
      settledKeys(run, items.map((i) => refKey(i.ref))).forEach((k) => done.current.add(k));
      const sent = new Set(run.outcomes.filter((o) => o.result === "sent").map(refKey));
      if (sent.size) {
        for (const ch of COMMENT_CHANNELS) patchRows(qc, ch, (d) => d.map((r) => (sent.has(refKey(refOf(r))) ? { ...r, open: false } : r)));
      }
      if (run.outcomes.some((o) => o.result === "ready" || o.result === "sent")) void qc.invalidateQueries({ queryKey: ["comment-ready"] });
      void qc.invalidateQueries({ queryKey: ["comment-states"] });
    }).catch(() => undefined).finally(() => items.forEach((i) => inflight.current.delete(refKey(i.ref))));
  }, [roster, canAct, allRows, stateMap, states.isSuccess, qc]);

  /** Post one reply, as the app allows. Throws when it did not go. */
  const post = useCallback(async (row: CommentRow, text: string, authorKey?: string | null) => {
    const t = row.target;
    if (row.channel === "linkedin") {
      const author: LinkedInAuthor = authorKey ? authorFromKey(authorKey) : { type: "person" };
      await linkedInContentApi.createComment(t.postUrn!, { author, text, parentCommentUrn: t.commentUrn });
    } else if (row.channel === "facebook" || row.channel === "instagram") {
      await engagementFor(row.channel).reply(t.owner!, t.postId!, t.commentId!, text);
    } else if (row.channel === "x") {
      // a priced post on X (the price is on the Send button). One key per composed reply (this comment and these words): a retry after a lost answer reuses it
      const id = `${row.key}\n${text}`;
      const key = xKeys.current.get(id) ?? newActionKey();
      xKeys.current.set(id, key);
      await xApi.publish({ text, replyToTweetId: t.tweetId! }, key);
      dropKeys(row.key);
    }
  }, [dropKeys]);

  const setMark = (key: string, mark: LocalMark | null) => setLocal((cur) => { const n = { ...cur }; if (mark) n[key] = mark; else delete n[key]; return n; });

  const send = (row: CommentRow, text: string, savedId?: string, authorKey?: string | null) => {
    setPinned(row.key);
    setMark(row.key, { answered: true, sent: text });
    const fire = async () => {
      const w = pending.current.get(row.key);
      if (w) clearTimeout(w.timer);
      pending.current.delete(row.key);
      try {
        await post(row, text, authorKey);
      } catch {
        setMark(row.key, null);
        say(`The reply to ${row.author} was not sent. Try again.`, undefined, row.key);
        return;
      }
      patchRows(qc, row.channel, (d) => setRowAnswered(d, row.id));
      markRead(row);
      // from now on Undo is too late; the notice says so instead of offering it
      setNotice((n) => (n && n.key === row.key ? { id: n.id + 1, key: row.key, text: "Reply sent." } : n));
      // the saved reply is counted once, here, when a person used it by hand (the replies the api prepared were counted when it matched them)
      if (savedId) void savedRepliesApi.markUsed(savedId).then(() => qc.invalidateQueries({ queryKey: ["saved-replies"] })).catch(() => undefined);
      const res = await commentsApi.setState(refOf(row), "answered", text).catch(() => ({}) as { repeat?: RepeatOffer });
      if (res.repeat) setRepeat((cur) => ({ ...cur, [row.key]: res.repeat! }));
      void qc.invalidateQueries({ queryKey: ["comment-states"] });
    };
    pending.current.set(row.key, { timer: setTimeout(() => void fire(), undoWindow.ms), fire });
    say(`Reply to ${row.author} is sending.`, () => {
      const w = pending.current.get(row.key);
      if (!w) { say("Too late to undo: the reply was already posted.", undefined, row.key); return; }
      clearTimeout(w.timer);
      pending.current.delete(row.key);
      setMark(row.key, null);
      dropKeys(row.key);
      say("Reply not sent. Nothing was posted.", undefined, row.key);
    }, row.key);
  };

  const markDone = (rows: CommentRow[]) => {
    // the comment stays where it is until you leave the tab, as it does after a send or a hide
    if (rows.length === 1) setPinned(rows[0]!.key);
    rows.forEach((r) => {
      setMark(r.key, { done: true });
      dropKeys(r.key);
      if (r.channel === "x") {
        const timer = setTimeout(() => { doneTimers.current.delete(r.key); markRead(r); }, undoWindow.ms);
        doneTimers.current.set(r.key, { timer, row: r });
      }
    });
    const writing = rows.map((r) => { const w = commentsApi.setState(refOf(r), "done"); writes.current.set(r.key, w); return w; });
    Promise.all(writing).then(() => void qc.invalidateQueries({ queryKey: ["comment-states"] })).catch(() => {
      rows.forEach((r) => setMark(r.key, null));
      say("That was not saved. Try again.");
    });
    say(rows.length === 1 ? "Marked done." : `${rows.length} comments marked done.`, () => {
      rows.forEach((r) => { setMark(r.key, null); const d = doneTimers.current.get(r.key); if (d) { clearTimeout(d.timer); doneTimers.current.delete(r.key); } });
      // Undo goes out after the write it undoes has finished, so the two never cross on the way
      const reopening = rows.map((r) => {
        const next = (writes.current.get(r.key) ?? Promise.resolve()).catch(() => undefined).then(() => commentsApi.setState(refOf(r), "open"));
        writes.current.set(r.key, next);
        return next;
      });
      Promise.all(reopening).then(() => void qc.invalidateQueries({ queryKey: ["comment-states"] })).catch(() => say("Undo was not saved. Try again."));
    });
  };

  const saveRepeat = useMutation({
    mutationFn: (text: string) => savedRepliesApi.create({ title: text.slice(0, 40), body: text }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["saved-replies"] }); say("Saved. Find it under Saved replies."); },
    onError: () => say("That was not saved. Try again."),
  });

  const sendReady = async (picked: Array<{ reply: ReadyReply; row: CommentRow; text: string }>, left: ReadyReply[]) => {
    const ok: string[] = [];
    for (const p of picked) {
      try {
        await post(p.row, p.text, defaultAuthor);
        ok.push(p.reply.id);
        patchRows(qc, p.row.channel, (d) => setRowAnswered(d, p.row.id));
        await commentsApi.setState(refOf(p.row), "answered", p.text).catch(() => undefined);
      } catch { /* the reply stays ready and is counted below */ }
    }
    if (ok.length) await commentsApi.resolveReady(ok, "sent").catch(() => undefined);
    void qc.invalidateQueries({ queryKey: ["comment-ready"] });
    void qc.invalidateQueries({ queryKey: ["comment-states"] });
    void left;
    say(ok.length === picked.length ? `${ok.length} ${ok.length === 1 ? "reply" : "replies"} sent.` : `${ok.length} of ${picked.length} sent. The rest are still ready.`);
  };
  const sending = useMutation({ mutationFn: (a: Parameters<typeof sendReady>) => sendReady(...a) });

  if (summary.isError) return <Shell onSaved={() => setSheet(true)}><ErrorState what="your connected channels" onRetry={() => void summary.refetch()} /></Shell>;
  if (connected === null) return <Shell><LoadingState shape="split" label="Loading comments" /></Shell>;
  if (sources.length === 0) {
    return (
      <Shell>
        <EmptyState title="No channel is connected for comments" text="Connect Instagram, Facebook, LinkedIn or X to read and answer comments here." action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect a channel</Link></Button>} />
      </Shell>
    );
  }

  const inApp = (r: CommentRow) => app === "all" || r.channel === app;
  // a count is "?" only when a source the app filter includes failed to load
  const shown = sources.filter((s) => app === "all" || s.channel === app);
  const failed = shown.filter((s) => s.status === "error");
  const loading = shown.some((s) => s.status === "loading");
  const q = search.trim().toLowerCase();
  const tabOfRow = (r: CommentRow) => tabOf(r, stateOf(r), local[r.key]);
  const appRows = allRows.filter((r) => inApp(r) && !r.parentId);
  const count = (t: CommentTab) => (failed.length ? "?" : loading ? "…" : String(appRows.filter((r) => tabOfRow(r) === t).length));
  const chips = (["need", "ans", "hid"] as const).map((k) => ({ key: k, label: TAB_WORD[k], count: count(k) }));
  // the comment you just acted on stays where it is until you leave the tab, so the list never jumps under you
  // a link (or a pin) may point at a reply under a comment: the comment is shown, with that reply marked. A reply whose comment is not loaded is shown on its own.
  const byRefKey = (k: string) => allRows.find((r) => r.key === k) ?? allRows.find((r) => refKey(refOf(r)) === k);
  const wanted = urlItem ?? pinned;
  const wantedRow = wanted ? byRefKey(wanted) : undefined;
  const parentRow = wantedRow?.parentId ? allRows.find((r) => r.channel === wantedRow.channel && r.id === wantedRow.parentId) : undefined;
  const selKey = parentRow?.key ?? wantedRow?.key ?? wanted ?? null;
  const focusId = wantedRow?.parentId ? wantedRow.id : null;
  const repliesOf = (r: CommentRow) => allRows.filter((x) => x.channel === r.channel && x.parentId === r.id).sort((a, b) => a.at.localeCompare(b.at));
  const inTab = (wantedRow?.parentId && !parentRow ? [...appRows, wantedRow] : appRows).filter((r) => tabOfRow(r) === tab || r.key === selKey).filter((r) => !q || `${r.author} ${r.text} ${r.on}`.toLowerCase().includes(q));
  const sorted = sortComments(inTab, order);
  const folding = tab === "need" && order === "urgent" && !q;
  const { main, fold } = folding ? splitFold(sorted) : { main: sorted, fold: [] as CommentRow[] };
  const items = showFold ? [...main, ...fold] : main;
  const appChoices = [{ key: "all", label: "All apps" }, ...sources.map((s) => ({ key: s.channel as string, label: `${channelName(s.channel)} ${s.status === "error" ? "?" : s.rows.filter((r) => !r.parentId && tabOfRow(r) === "need").length}` }))];

  const needAccount = (["facebook", "instagram"] as const).filter((c) => { const d = qs[c].data; return !!d && !Array.isArray(d) && d.owner === null && (app === "all" || app === c); });
  const lacking = (["facebook", "instagram"] as const).some((c) => { const d = qs[c].data; return !!d && !Array.isArray(d) && d.failed > 0; });
  const feeds = (["facebook", "instagram"] as const).flatMap((c) => { const d = qs[c].data; return d && !Array.isArray(d) && (app === "all" || app === c) ? [{ channel: c, feed: d as MetaFeed }] : []; });
  const hasMoreComments = feeds.some((f) => f.feed.cursors.length > 0);
  const hasMoreX = on("x") && (app === "all" || app === "x") && (xFeed?.xCursors.unread != null || xFeed?.xCursors.all != null);
  const hasOlderPosts = feeds.some((f) => !f.feed.exhausted);

  const rowByRef = new Map(allRows.map((r) => [refKey(refOf(r)), r] as const));
  // a Facebook or Instagram reply is posted by an owner or admin only, as the api does: others are not offered those
  // a ready reply whose comment is not loaded here stays in the list (it says to open the comment's post); one whose comment is loaded shows only while that comment still needs a reply
  const ready = (readyQ.data?.replies ?? []).filter((r) => (r.channel === "linkedin" || canModerate) && (!rowByRef.has(refKey(r)) || tabOfRow(rowByRef.get(refKey(r))!) === "need"));
  const showReady = tab === "need" && !readyHidden && ready.length > 0;
  const foldRow = fold.length > 0 && !showFold ? (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm" data-slot="fold-row">
      <span className="min-w-0 flex-1">{fold.length === 1 ? "1 thank-you or casual comment" : `${fold.length} thank-yous and casual comments`}</span>
      <Button size="sm" variant="outline" onClick={() => setShowFold(true)}>Show</Button>
      {canAct ? <Button size="sm" variant="ghost" onClick={() => markDone(fold)}>Mark all done</Button> : null}
    </div>
  ) : null;
  const moreRow = hasMoreComments || hasOlderPosts || hasMoreX || more.isError || moreX.isError || lacking ? (
    <div className="flex flex-wrap items-center gap-2 pt-2">
      {hasMoreComments ? <Button variant="outline" size="sm" disabled={more.isPending} onClick={() => more.mutate({ kind: "comments", feeds })}>Load more comments</Button> : null}
      {hasOlderPosts ? <Button variant="outline" size="sm" disabled={more.isPending} onClick={() => more.mutate({ kind: "posts", feeds })}>Load older posts</Button> : null}
      {hasMoreX ? <Button variant="outline" size="sm" disabled={moreX.isPending} onClick={() => moreX.mutate()}>Load more X mentions</Button> : null}
      {lacking ? <span className="text-sm text-muted-foreground">Some comments could not be loaded just now.</span> : null}
      {more.isError || moreX.isError ? <span role="alert" className="text-sm text-destructive-on-tint">That did not load. Try again.</span> : null}
    </div>
  ) : null;
  const footer = foldRow || moreRow ? <div className="flex flex-col gap-2 pt-2">{foldRow}{moreRow}</div> : undefined;

  return (
    <Shell onSaved={() => setSheet(true)}>
      {failed.map((s) => {
        if (!s.reauth) return <ErrorState key={s.channel} what={`${channelName(s.channel)} comments`} reason="They are not counted here." onRetry={() => refetch(s.channel)} />;
        // an expired login has no retry: the one way out is to reconnect
        const n = reauthNotice(s.channel, channelName(s.channel));
        return (
          <div key={s.channel} role="alert" data-slot="reauth-state" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive-on-tint">
            <span className="min-w-0 flex-1"><strong className="font-semibold">{n.title}.</strong> {n.text}</span>
            <Button asChild size="sm" variant="outline"><Link href={n.href}>{n.label}</Link></Button>
          </div>
        );
      })}
      <Toolbar chips={chips} value={tab} onChange={(k) => { setShowFold(false); setPinned(null); setTab(k); }} search={{ value: search, onChange: setSearch, placeholder: "Search comments" }} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1.5"><span className="text-muted-foreground">App</span>
          <select aria-label="App" className="h-8 rounded-md border bg-background px-2" value={app} onChange={(e) => setApp(e.target.value)}>{appChoices.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
        </label>
        <label className="flex items-center gap-1.5"><span className="text-muted-foreground">Order</span>
          <select aria-label="Order" className="h-8 rounded-md border bg-background px-2" value={order} onChange={(e) => setOrder(e.target.value)}><option value="urgent">Most urgent</option><option value="oldest">Oldest first</option></select>
        </label>
      </div>
      {needAccount.map((c) => (
        <EmptyState key={c} title={`Choose your ${channelName(c)} ${c === "facebook" ? "Page" : "account"}`} text={`Peakhour reads and moderates comments for the ${c === "facebook" ? "Page" : "account"} you saved. Save one to see its comments here.`} action={<Button asChild size="sm"><Link href="/dashboard/integrations">Choose in Connected accounts</Link></Button>} />
      ))}
      {showReady ? <ReadyPanel replies={ready} rowOf={(r) => rowByRef.get(refKey(r))} pending={sending.isPending} onNotNow={() => setReadyHidden(true)} onSend={(picked, left) => sending.mutate([picked, left])} /> : null}
      {items.length === 0 ? (
        loading ? (
          <LoadingState shape="split" label="Loading comments" />
        ) : needAccount.length > 0 ? null : tab === "need" && q === "" && fold.length === 0 ? (
          <EmptyState title="Nothing waiting" text="Every comment has an answer. New comments on your posts show up here." />
        ) : fold.length > 0 && !showFold ? (
          <>{footer ?? null}</>
        ) : (
          <EmptyState title={q ? "No comment matches" : tab === "ans" ? "Nothing answered yet" : tab === "hid" ? "No hidden comments" : "Nothing waiting"} text={q ? "Try other words, or clear the search." : "Comments show up here as they come in."} />
        )
      ) : (
        <QueueSplit
          items={items}
          itemKey={(r) => r.key}
          selectedKey={selKey}
          listLabel="Comments"
          listFooter={footer}
          renderItem={(r) => <Item row={r} state={stateOf(r)} />}
          renderDetail={(r) => (
            <CommentDetail
              key={r.key}
              row={r}
              replies={repliesOf(r)}
              focusId={focusId}
              state={stateOf(r)}
              local={local[r.key]}
              saved={saved}
              canModerate={canModerate}
              canAct={canAct}
              repeat={repeat[r.key] ?? null}
              onSend={send}
              onDone={(row) => markDone([row])}
              onPin={() => setPinned(r.key)}
              onRepeatSave={(text) => saveRepeat.mutate(text)}
              onRepeatDismiss={() => setRepeat((cur) => { const n = { ...cur }; delete n[r.key]; return n; })}
              onNotice={(m) => say(m)}
            />
          )}
        />
      )}
      {notice ? (
        <div role="status" aria-live="polite" data-slot="comments-notice" className="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-lg border bg-card px-4 py-2.5 text-sm shadow-lg">
          <span>{notice.text}</span>
          {notice.undo ? <Button size="sm" variant="outline" onClick={() => { notice.undo?.(); }}>Undo</Button> : null}
          <Button size="sm" variant="ghost" aria-label="Dismiss" onClick={() => setNotice(null)}>Close</Button>
        </div>
      ) : null}
      <SavedRepliesSheet open={sheet} onOpenChange={setSheet} replies={saved} loading={savedQ.isLoading} failed={savedQ.isError} canChooseSelf={canModerate} onRetry={() => void savedQ.refetch()} />
    </Shell>
  );
}

function Shell({ children, onSaved }: { children: React.ReactNode; onSaved?: () => void }) {
  return (
    <PageShell width="wide">
      <PageHeader title="Comments" description="Public comments on your posts, from every app, most urgent first." actions={onSaved ? <><AssignedTo /><Button size="sm" variant="outline" onClick={onSaved}>Saved replies</Button></> : undefined} />
      {children}
    </PageShell>
  );
}

function Item({ row, state }: { row: CommentRow; state: CommentState | undefined }) {
  const h = state?.handoff;
  return (
    <>
      <ChannelLogo channel={row.channel} />
      <span className={`flex min-w-0 flex-col gap-0.5${row.hidden ? " opacity-60" : ""}`}>
        <span className="flex items-baseline gap-2">
          <span className="truncate font-medium">{row.author}</span>
          <span className="ml-auto shrink-0 text-micro text-muted-foreground">{formatRelative(row.at)}</span>
        </span>
        <span className="line-clamp-2 text-sm text-muted-foreground">{row.text}</span>
        <span className="flex flex-wrap gap-1">
          {row.hidden ? <StatusPill tone="lock">Hidden</StatusPill> : null}
          {h ? <StatusPill tone={h.open ? "gold" : "ok"}>{h.kind === "lead" ? "Lead" : "Support"} · {h.open ? "open" : "done"}</StatusPill> : row.category ? <StatusPill tone={row.category === "complaint" ? "crit" : "gold"}>{CATEGORY_WORD[row.category]}</StatusPill> : null}
        </span>
      </span>
    </>
  );
}

/** X mentions as rows, after the ones already held: a mention seen twice (it is both unread and among the latest) is one row. */
function mergeX(have: readonly CommentRow[], mentions: Parameters<typeof fromX>[0][]): CommentRow[] {
  const seen = new Set(have.map((r) => r.id));
  return [...have, ...mentions.filter((m) => !seen.has(m.id) && seen.add(m.id)).map(fromX)];
}

/**
 * A reload of X: the fresh first pages come first (unread first, with what X says now), then the older rows already paged in, which stay. The cursors stay too when
 * more than the first pages were held (they are further on than the fresh ones); otherwise they are the fresh ones.
 */
function mergeXReload(prev: XFeed | undefined, fresh: CommentRow[], cursors: XFeed["xCursors"]): XFeed {
  if (!prev) return { rows: fresh, xCursors: cursors };
  const seen = new Set(fresh.map((r) => r.id));
  const older = prev.rows.filter((r) => !seen.has(r.id));
  return { rows: [...fresh, ...older], xCursors: older.length > 0 ? prev.xCursors : cursors };
}
