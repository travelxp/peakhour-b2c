"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Flag, ListFilter, Maximize2, Minimize2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  useDeleteContactData,
  useMarkDone,
  useStorefrontChats,
  useStorefrontThread,
  useWaConnection,
  useDmStatus,
  useWaConversations,
  useWaResume,
  useWaThread,
} from "@/hooks/use-wa-conversations";
import { useOrgMembers } from "@/hooks/use-control-plane";
import { useAuth } from "@/providers/auth-provider";
import { useComposerMemory } from "@/components/inbox/wa-composer";
import { ReplyArea, useWhoAction } from "@/components/inbox/reply-area";
import { NeedsLine, RequestLine, WhoLine } from "@/components/inbox/reply-line";
import { ChannelAvatar } from "@/components/inbox/channel-avatar";
import { readOrderRequest } from "@/lib/order-request";
import { needsWords, waitedLabel, windowLeftShort } from "@/lib/inbox-reply-line";
import { ThreadUnavailable } from "@/components/inbox/reply-clarity";
import { HeldBadge, useThreadHoldFlow } from "@/components/inbox/legal-hold";
import { canSeeManagePanel } from "@/lib/legal-hold";
import { Bubble, DaySeparator } from "@/components/inbox/message-bubble";
import type { MessageMedia } from "@/lib/inbox-media";
import { TestChip, UnreadDot } from "@/components/inbox/inbox-badges";
import { ThreadHeader } from "@/components/inbox/thread-header";
import { CsatBadge, TagChips, TimerChip } from "@/components/inbox/desk-badges";
import { SavedViews } from "@/components/inbox/saved-views";
import { TagsDialog, ThreadDeskControls } from "@/components/inbox/desk-controls";
import { NoteCard } from "@/components/inbox/note-card";
import { NotesPanel } from "@/components/inbox/notes-panel";
import { AiPausedBanner } from "@/components/inbox/ai-pause";
import { ChannelLogo } from "@/components/console/channel-logo";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState } from "@/components/console/page-states";
import { ConversationList, ListShortcutHint, useListShortcuts } from "@/components/inbox/conversation-list";
import { useNeedsYou } from "@/hooks/use-needs-you";
import { PickZonePrompt } from "@/providers/business-zone-provider";
import { needsYouChipCount, needsYouTabCount } from "@/lib/inbox-chip-count";
import { useDeleteNote, useDeskTags, useDeskTeam, usePresence, useSetPriority, useThreadNotes, useChatAssistant, useTeamTimeZone } from "@/hooks/use-inbox-desk";
import {
  ASSIGNEE_FILTERS,
  NOTE_LABEL,
  canDeleteNote,
  mentionNames,
  searchWithFilters,
  timelineOf,
  viewersLine,
  type AssigneeFilter,
  type PageFilters,
  type PriorityFilter,
} from "@/lib/inbox-desk";
import { deskViewFromParams, tagFromParam } from "@/lib/desk-list-params";
import { TopicFilterBanner } from "@/components/inbox/topic-filter-banner";
import { CustomerPanel } from "@/components/inbox/customer-panel";
import { HandoverCard, StorefrontFooter } from "@/components/inbox/storefront-live";
import {
  memberNameLookup,
  threadNumberState,
  threadGate,
  handOverNoteText,
  dmChannelOfThread,
  senderLabel,
  draftAtRisk,
  statusErrorMessage,
  type ComposerStore,
  handBackToast,
  RESUME_DRAFT_BODY_NO_ASSISTANT,
  RESUME_DRAFT_BODY,
  RESUME_DRAFT_KEEP,
  replyViaName,
  replyWindow,
} from "@/lib/wa-inbox-reply";
import { appendToDraft, CODE_ADDED_ELSEWHERE, codeAddedToast } from "@/lib/inbox-order-actions";
import { listFetchState, showsRows, showsSkeleton } from "@/lib/list-fetch-state";
import { canExportConversations, downloadConversationExport, expiryBanner, threadExportPath } from "@/lib/wa-conversation-export";
import {
  actionError,
  canChangeConversation,
  offersDeleteContact,
  deleteContactToast,
  deleteCopy,
} from "@/lib/inbox-customer";
import {
  visibleChannelFilters,
  dmChannelOf,
  type Channel,
  DEFAULT_STATUS_FILTER,
  SEARCH_DEBOUNCE_MS,
  channelOfThread,
  channelOfThreadKey,
  clockLabel,
  combineListState,
  doneAction,
  doneToast,
  emptyListText,
  groupByDay,
  isUnread,
  browserStorage,
  loadReadMarks,
  markRead,
  mergeRows,
  previewTime,
  readMarksKey,
  rowOfStorefront,
  rowOfWhatsApp,
  saveReadMarks,
  searchTerm,
  waInboxState,
  waNotice,
  type ChannelFilter,
  channelFromParam,
  statusFromParam,
  type InboxRow,
  type InboxState,
  type ReadMarks,
  type StatusFilter,
  CHANNEL_LABEL,
  contactTitle,
  CONVERSATION_TABS,
  chipOfFilters,
  emptyListSwitch,
  filtersOfChip,
  type ConversationChip,
} from "@/lib/inbox-view";

// ★LOADED ON DEMAND (bundle budget): the team desk sheet and the manage panel are opened from a button, not shown with the list.
const TeamDeskSheet = dynamic(() => import("@/components/inbox/team-desk-card").then((m) => m.TeamDeskSheet), {
  ssr: false,
  loading: () => <span data-loading="true" aria-hidden="true" className="inline-block h-8 w-28 shrink-0" />,
});
const ManagePanel = dynamic(() => import("@/components/inbox/manage-panel").then((m) => m.ManagePanel), {
  ssr: false,
  loading: () => <span data-loading="true" aria-hidden="true" className="inline-block h-8 w-24 shrink-0" />,
});

/**
 * The Conversations tab (Inbox phase 1): WhatsApp and storefront chats in one list, a thread beside it, and, below `lg`, the two as
 * separate views with a back button. Inbox phase 2 adds the Open / Needs you / Done chips, search, "Show more", Mark done, the customer
 * panel (beside the conversation from `xl`, a toggle below it), type-to-take-over, saved replies and Suggest a reply in the composer.
 * Every decision is in `lib/inbox-view.ts` and `lib/inbox-customer.ts` (tested); this is the markup and the wiring.
 */

/** Within this many pixels of the end counts as "at the bottom". */
const NEAR_BOTTOM_PX = 80;

/** One line of either kind of conversation: a storefront line has no source or author. */
interface Line {
  role: string;
  content: string;
  timestamp: string | null;
  source?: "phone" | "inbox";
  authorUserId?: string | null;
}

/**
 * What a lane says while it is waiting on the network.
 *
 * ★ONE SENTENCE, THREE LANES. A paused query never resolves and never errors, so without this the merchant watches placeholders
 * for ever with nothing to act on.
 */
export function WaitingForConnection({ what }: { what: string }) {
  return <p className="text-center text-xs text-muted-foreground">Waiting for a connection — your {what} will load when you&apos;re back online.</p>;
}

/** The card for a WhatsApp state that is not "ok": connect, reconnect, or not available yet. Never "Couldn't load". */
export function WaNoticeCard({ state }: { state: ReturnType<typeof waInboxState> }) {
  const notice = waNotice(state);
  if (!notice) return null;
  return (
    <div role="status" className="mb-2 rounded-lg border bg-muted/30 p-3 text-sm" data-testid="wa-notice">
      <p className="font-medium">{notice.title}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{notice.body}</p>
      {notice.cta && (
        <Button asChild size="sm" className="mt-2">
          <Link href={notice.cta.href}>{notice.cta.label}</Link>
        </Button>
      )}
    </div>
  );
}

/** Whether the viewport is `xl` or wider, where the customer panel sits beside the conversation. ★The panel is MOUNTED only when it can be seen: it reads a customer's orders live from Shopify, and a hidden panel would make that call for every conversation clicked through. */
function useIsXl(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = typeof window === "undefined" ? null : window.matchMedia("(min-width: 1280px)");
      m?.addEventListener("change", cb);
      return () => m?.removeEventListener("change", cb);
    },
    () => (typeof window === "undefined" ? false : window.matchMedia("(min-width: 1280px)").matches),
    () => false,
  );
}

/** The search text, sent to the api once typing pauses. ★The box shows what was typed; only the settled value drives the query. */
function useDebounced(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

export function ConversationsPane({
  role,
  selected,
  onSelect,
  composerStore,
}: {
  role: string | null;
  selected: string | null;
  onSelect: (threadId: string | null) => void;
  composerStore: ComposerStore;
}) {
  const { user, business } = useAuth();
  const [expiringOnly, setExpiringOnly] = useState(false);
  // ★THE CHANNEL AND STATUS CHIPS START FROM THE ADDRESS (`?channel=storefront&status=open`, from the Shopper assistant's tiles) and are written back to it, like the desk filters below
  const params = useSearchParams();
  const [channel, setChannel] = useState<ChannelFilter>(() => channelFromParam(params?.get("channel")));
  const [status, setStatus] = useState<StatusFilter>(() => statusFromParam(params?.get("status")));
  const [searchRaw, setSearchRaw] = useState("");
  const needs = useNeedsYou();
  const q = searchTerm(useDebounced(searchRaw, SEARCH_DEBOUNCE_MS));
  // ★TEAM DESK FILTERS LIVE IN THE URL (`?assignee=mine&tag=<id>`), like the lane does, so a reload, a bookmark or a shared link keeps them.
  //  Read once for the first render and written on every change; a new filter is a new query key, so the list starts from its first page.
  const router = useRouter();
  const pathname = usePathname();
  const { assignee: urlAssignee, tag: urlTag, priority: urlPriority, topic } = deskViewFromParams(params);
  // ★THE INSIGHT FILTER IS THE ADDRESS ALONE (`?topic=`): "See conversations" on an Insights card writes it and the banner below removes it,
  //  so there is no second copy in state to fall out of step with Back.
  const [assignee, setAssignee] = useState<AssigneeFilter>(urlAssignee);
  const [tag, setTag] = useState<string | null>(urlTag);
  const [priority, setPriority] = useState<PriorityFilter>(urlPriority);
  // ★AND THE URL IS FOLLOWED: Back, or a link followed while the Inbox is open, changes the address without touching this state. The
  //  state adopts the address when IT changes (once per change, so our own write, which arrives a render later, is a no-op).
  const [seenUrl, setSeenUrl] = useState(`${urlAssignee}|${urlTag ?? ""}|${urlPriority}`);
  if (seenUrl !== `${urlAssignee}|${urlTag ?? ""}|${urlPriority}`) {
    setSeenUrl(`${urlAssignee}|${urlTag ?? ""}|${urlPriority}`);
    setAssignee(urlAssignee);
    setTag(urlTag);
    setPriority(urlPriority);
  }
  function setDeskFilters(next: { assignee: AssigneeFilter; tag: string | null; priority?: PriorityFilter }, topicChange?: { topic: string | null }, chips?: { channel?: ChannelFilter; status?: StatusFilter }) {
    const nextPriority = next.priority ?? priority;
    setAssignee(next.assignee);
    setTag(next.tag);
    setPriority(nextPriority);
    // the address as it is NOW (a tab click's push may not have reached `params` yet), so the filters never undo it
    const current = typeof window === "undefined" ? params.toString() : window.location.search.replace(/^\?/, "");
    const written = new URLSearchParams(searchWithFilters(current, { ...next, priority: nextPriority }));
    // a saved view can name an Insights topic, and opening one replaces the topic too (the topic is the address alone)
    if (topicChange) {
      if (topicChange.topic) written.set("topic", topicChange.topic);
      else written.delete("topic");
    }
    // the chips go in the address too (the default is the absence of the field), so a reload keeps them; a value given now wins over the state a render behind
    const ch = chips?.channel ?? channel;
    const st = chips?.status ?? status;
    if (ch === "all") written.delete("channel");
    else written.set("channel", ch);
    if (st === DEFAULT_STATUS_FILTER) written.delete("status");
    else written.set("status", st);
    router.replace(`${pathname}?${written.toString()}`, { scroll: false });
  }
  function pickChannel(next: ChannelFilter) {
    setChannel(next);
    setDeskFilters({ assignee, tag, priority }, undefined, { channel: next });
  }
  function pickStatus(next: StatusFilter) {
    setStatus(next);
    setDeskFilters({ assignee, tag, priority }, undefined, { status: next });
  }
  const deskFiltered = assignee !== "all" || tag !== null || priority !== "all";
  const deskTags = useDeskTags().data?.tags;
  // ★A SEARCH LOOKS ACROSS EVERY CONVERSATION, not only the chip's: a customer whose conversation is Done must be found by their order number.
  const wa = useWaConversations({ expiringOnly, assignee, tag, priority, topic: q ? null : topic, ...(q ? { q } : { status }) });
  // a search can never match a storefront visitor (no name, number or order on the row), so that half is not asked
  const storefront = useStorefrontChats({ expiringOnly, status, assignee, tag, priority, topic, enabled: !q });
  // Messenger / Instagram chips show only for channels this business has a conversation on (read from the unfiltered list)
  const seenChannels = useMemo(() => wa.conversations.map((c) => dmChannelOf(c.channel)), [wa.conversations]);
  const isXl = useIsXl();
  const canChange = canChangeConversation(role);
  // ── saved views (SA-10): the page's filters as a view holds them, and opening one replaces them all ──────────────────────
  const pageFilters: PageFilters = { status, assignee, tag, topic, priority, channel };
  function applyPage(next: PageFilters) {
    setStatus(next.status);
    setChannel(next.channel as ChannelFilter);
    setDeskFilters({ assignee: next.assignee, tag: next.tag, priority: next.priority }, { topic: next.topic }, { channel: next.channel as ChannelFilter, status: next.status });
  }
  const team = useDeskTeam(canChange);

  // ── the list ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const waState = waInboxState({ data: wa.data, error: wa.error });
  // ★A 404 IS "NOT AVAILABLE YET", NOT A FAILURE: that half is settled (empty), and its card says so.
  const waFetch = waState === "not_available" ? "empty" : listFetchState(wa, wa.conversations.length);
  const sfFetch = q ? "empty" : listFetchState(storefront, storefront.chats.length);
  const rows = useMemo(
    () => mergeRows(waState === "not_available" ? [] : wa.conversations.map(rowOfWhatsApp), q ? [] : storefront.chats.map(rowOfStorefront), channel),
    [waState, wa.conversations, storefront.chats, channel, q],
  );
  // a filter ignores the half it does not show, so a failure there is not this list's
  const moreWa = channel !== "storefront" && wa.hasNextPage;
  const moreSf = (channel === "all" || channel === "storefront") && !q && storefront.hasNextPage;
  const pagesRemain = Boolean(moreWa || moreSf);
  const listState = combineListState(channel === "storefront" ? "empty" : waFetch, channel === "all" || channel === "storefront" ? sfFetch : "empty", rows.length, pagesRemain);
  const retryList = () => {
    if (channel !== "storefront") void wa.refetch();
    if ((channel === "all" || channel === "storefront") && !q) void storefront.refetch();
  };
  const loadingMore = wa.isFetchingNextPage || storefront.isFetchingNextPage;
  const notice = channel === "storefront" ? null : <WaNoticeCard state={waState} />;
  const expiry = expiryBanner(wa.expiringCount, wa.expiringFrom);
  // ★A COUNT ONLY WHEN IT IS KNOWN: the Needs-you queue's own count when the api gives one, else the active chip's rows once every page of
  //  them has loaded (a search narrows the list, so it is not a count). Never a 0 for "not read".
  const chipCountKey = chipOfFilters(status, assignee);
  const complete = listState === "ready" && !pagesRemain && !q && channel === "all" && !deskFiltered && topic === null;
  // ★a person who does not look after Support has the Inbox queue HIDDEN: no count of it, whatever the answer still carries
  const inboxHidden = needs.alsoWaitingHidden.includes("inbox");
  const chipCount = needsYouChipCount({ chipKey: chipCountKey, hidden: inboxHidden, alsoInbox: needs.alsoWaiting.inbox, complete, rowCount: rows.length });

  // ── the unread dot: kept in this browser ──────────────────────────────────────────────────────────────────────────────
  const marksKey = readMarksKey(user?._id, business?._id);
  // ★KEYED BY THE KEY IT WAS LOADED UNDER: when the person or business changes, the old marks are not the new ones. Held as one value so
  //  a save can never pair one key's marks with another key's name.
  const [loaded, setLoaded] = useState<{ key: string; marks: ReadMarks } | null>(null);
  const marks = loaded && loaded.key === marksKey ? loaded.marks : null;
  const setMarks = (next: ReadMarks) => setLoaded({ key: marksKey, marks: next });
  useEffect(() => {
    // read after mount: storage does not exist on the server render (and may not be reachable in the browser)
    setLoaded({ key: marksKey, marks: loadReadMarks(browserStorage(), marksKey, new Date()) });
  }, [marksKey]);
  // ★EVERY CHANGE IS SAVED, THE FIRST LOAD INCLUDED. The baseline ("this browser first saw the Inbox") is only a baseline if it
  //  survives a visit in which nothing was opened; saved only on a click, it was "now" again on every load and the dot missed
  //  everything that arrived while the merchant was away. (A side effect, so it is here and not inside a state updater.)
  useEffect(() => {
    if (marks) saveReadMarks(browserStorage(), marksKey, marks);
  }, [marks, marksKey]);

  // ── the open conversation ─────────────────────────────────────────────────────────────────────────────────────────────
  const selectedChannel = selected ? channelOfThread(selected) : null;
  const waThreadQuery = useWaThread(selectedChannel === "whatsapp" ? selected : null);
  const sfThreadQuery = useStorefrontThread(selectedChannel === "storefront" ? selected : null);
  const waThread = waThreadQuery.data;
  const sfThread = sfThreadQuery.data;
  const threadQuery = selectedChannel === "storefront" ? sfThreadQuery : waThreadQuery;
  // read by a code that finishes after the person has moved on (see the customer panel's onInsertReply)
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const waThreadRef = useRef(waThread);
  waThreadRef.current = waThread;
  const messages: Line[] | undefined = selectedChannel === "storefront" ? sfThread?.messages : waThread?.messages;
  // ★AND THE SAME `enabled`-GATED TRAP: with no thread selected the query is pending and idle for ever. Silent rather than false.
  const threadState = listFetchState(threadQuery, messages?.length ?? 0);
  const resume = useWaResume();
  const markDone = useMarkDone();
  const eraseContact = useDeleteContactData();
  const members = useOrgMembers();
  // ★A MESSENGER OR INSTAGRAM THREAD IS READ THROUGH WHATSAPP'S MOUNT BUT HAS NO WHATSAPP NUMBER: its line comes from the connected Pages.
  const isDmThread = dmChannelOfThread(selected) !== null;
  const connection = useWaConnection(selectedChannel === "whatsapp" && !isDmThread);
  const dmStatus = useDmStatus(isDmThread);
  const memberName = memberNameLookup(members.data);
  // the team's notes, laid into the timeline by time (the side panel reads the same query)
  const notesQuery = useThreadNotes(selected);
  const deleteNote = useDeleteNote(selected ?? "");
  const notes = useMemo(() => (selected ? (notesQuery.data?.notes ?? []) : []), [selected, notesQuery.data]);
  // ★NO HAND-BACK WHILE A REPLY IS IN FLIGHT (review R3): the api escalated before sending, and a Resume landing mid-send gives
  //  the shopper the AI's answer and the person's reply at once.
  const composerMemory = useComposerMemory(composerStore, selected ?? "");
  const replyInFlight = composerMemory.pending;
  // ── who else has this open (SA-10): a ping while it is open, "typing" while the composer holds words. Never for yourself. ──
  const pinged = usePresence(selected, composerMemory.pending || composerMemory.text.trim().length > 0);
  const [confirmErase, setConfirmErase] = useState(false);
  const [confirmHandBack, setConfirmHandBack] = useState(false);
  const [confirmDone, setConfirmDone] = useState(false);
  // below `xl` the customer panel and the conversation are two views of the same card
  const [showCustomer, setShowCustomer] = useState(false);
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (shownFor !== selected) {
    setShownFor(selected);
    setShowCustomer(false);
    setConfirmHandBack(false);
  }

  // ★THE OPEN CONVERSATION IS READ, HOWEVER IT WAS OPENED (a click, an alert email's link, the Manage list) AND WHILE IT STAYS OPEN:
  //  a message that arrives on the poll of a conversation you are looking at does not bring its dot back.
  const selectedActivity = selected ? (rows.find((r) => r.threadId === selected)?.activityAt ?? null) : null;
  // ...but only once it LOADED: a conversation that failed to open (a 404, offline) was not read
  const selectedLoaded = selectedChannel === "storefront" ? Boolean(sfThread) : Boolean(waThread);
  useEffect(() => {
    if (!selected || !marks || !selectedLoaded) return;
    const row = { threadId: selected, activityAt: selectedActivity };
    const unread = selectedActivity ? isUnread(row, marks) : marks.reads[selected] === undefined;
    if (unread) setMarks(markRead(marks, row, new Date()));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setMarks only closes over marksKey, which `marks` already tracks
  }, [selected, selectedActivity, selectedLoaded, marks]);

  // H2: conversation export is for owner and admin (the API enforces it; this only decides what to show)
  const canExport = canExportConversations(role);
  const [exporting, setExporting] = useState(false);
  async function runExport(path: string | null) {
    if (exporting) return; // one at a time: a double click would spend the rate limit on itself
    if (!path) {
      toast.error("Choose the first day to export from, and a last day only if you want one (a real date).");
      return;
    }
    setExporting(true);
    let out: Awaited<ReturnType<typeof downloadConversationExport>>;
    try {
      out = await downloadConversationExport(path);
    } finally {
      setExporting(false);
    }
    if (out.ok) toast.success(`Saved ${out.filename}`);
    else toast.error(out.message);
  }

  const hold = useThreadHoldFlow({ threadId: selected ?? "", held: (selectedChannel === "storefront" ? sfThread?.held : waThread?.held) ?? null, role });

  // ── open at the newest message ────────────────────────────────────────────────────────────────────────────────────────
  const scroller = useRef<HTMLDivElement>(null);
  const lastShown = (messages?.length ?? 0) + notes.length;
  // ★ONLY WHILE THE READER IS AT THE BOTTOM (or has just opened the conversation): the thread polls, and a new message must not
  //  yank someone away from the earlier ones they scrolled up to read.
  const atBottom = useRef(true);
  useEffect(() => {
    atBottom.current = true;
  }, [selected]);

  const timeline = useMemo(() => timelineOf(messages ?? [], notes), [messages, notes]);
  // ★EVERY TIME HERE IS IN THE BUSINESS'S ZONE, OR NOT DRAWN: with no zone (unset, unreadable, still loading) the messages show without times and day groups, and the prompt / Retry below says why (never UTC, never India time, never the browser's)
  const teamZoneState = useTeamTimeZone();
  const teamZone = teamZoneState.kind === "zone" ? teamZoneState.zone : null;
  const days = useMemo(() => groupByDay(timeline, new Date(), teamZone), [timeline, teamZone]);
  // a bubble's key is its place in the whole conversation, not in its day, so a message arriving never re-keys the ones before it
  const lineKeys = useMemo(() => new Map((messages ?? []).map((m, i) => [m, i] as const)), [messages]);
  const contactName = selectedChannel === "storefront" ? sfThread?.contactName : waThread?.contactName;
  const openThread = selectedChannel === "storefront" ? sfThread : waThread;
  // the real channel of the open thread (Messenger / Instagram / WhatsApp / Storefront), for the header chip and the WhatsApp-only parts
  const openChannel: Channel = selectedChannel === "storefront" ? "storefront" : dmChannelOf(waThread?.channel ?? rows.find((r) => r.threadId === selected)?.channel ?? channelOfThreadKey(selected));
  // the one name this conversation goes by: the list row's, else the same rule on the thread key's own channel and number (a deep link or a filter can leave the row out of the list)
  // ONE source for the name, so the header and the Send confirmation agree: a real name (the thread's, else the list row's), else the number from the key (WhatsApp), else "<App> contact"
  const realName = contactName?.trim() || rows.find((r) => r.threadId === selected)?.name?.trim() || null;
  // the list row's own title when it is in the list (the very string the list shows), else the same rule on the thread key
  const listRow = rows.find((r) => r.threadId === selected);
  const headerTitle = contactName?.trim() || listRow?.title || contactTitle(null, (selected ?? "").split(":").slice(2).join(":"), openChannel);
  // a WhatsApp chat promises an assistant reply only once the settings have answered that "Order messages only" is off
  const assistant = useChatAssistant(openChannel);
  const assistantReplies = assistant === "replies";
  // ── INBOX: who answers, from which number, and why a box may be missing ──
  const gate = threadGate({ selected: selected ?? "", thread: waThread, isError: waThreadQuery.isError, paused: waThreadQuery.fetchStatus === "paused", fetching: waThreadQuery.isFetching });
  const numberState = selectedChannel === "whatsapp" && !isDmThread && selected ? threadNumberState(selected, connection.data) : "unknown";
  const handOverNote = openThread && openThread.threadId === selected ? handOverNoteText(openThread) : null;
  // the note takes height from the messages, so a reader at the bottom is kept there when it appears
  useEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [selected, lastShown, handOverNote]);
  // ★THE DIALOG SPEAKS OF THE CHAT THAT IS OPEN (SA-12): a Messenger or Instagram chat is read through the WhatsApp mount, so the mount is not the channel
  const eraseWords = deleteCopy(channelOfThreadKey(selected));
  const threadStateOf: InboxState = openThread?.state ?? (waThread?.needsYou ? "needs_you" : "open");
  const storefrontRequest = readOrderRequest(sfThread?.orderRequest);
  const done = openThread ? doneAction(threadStateOf, canChange) : null;
  const updatedAtMs = waThread?.updatedAt ? Date.parse(waThread.updatedAt) : undefined;

  function handBack(threadId: string, thread: NonNullable<typeof waThread>) {
    resume.mutate(
      { threadId, thread },
      {
        onSuccess: () => toast.success(handBackToast(assistantReplies)),
        onError: (e: Error) => toast.error(statusErrorMessage(e, "hand back")),
      },
    );
  }

  // ★DONE ON A CHAT A PERSON HOLDS HANDS IT BACK TO THE ASSISTANT: it is the one Done that always asks (and names an unsent draft)
  const doneResumes = assistantReplies && selectedChannel !== "storefront" && waThread?.status === "escalated";
  function pressDone(threadId: string, kind: "done" | "reopen") {
    if (kind === "done" && doneResumes) setConfirmDone(true); // ★ALWAYS ASKS, draft or not: an accidental E must not hand a chat over
    else runDone(threadId, kind === "done");
  }

  function runDone(threadId: string, makeDone: boolean) {
    if (markDone.isPending) return; // a double click is one request
    markDone.mutate(
      { threadId, done: makeDone, ...(makeDone && updatedAtMs !== undefined && !Number.isNaN(updatedAtMs) ? { seenUpdatedAt: updatedAtMs } : {}) },
      {
        onSuccess: (r) =>
          // ★DONE IS ONE PRESS WITH AN UNDO: Reopen puts it back as it was. ★NOT WHEN IT HANDED THE CHAT BACK TO THE ASSISTANT (`r.resumed`): Reopen
          //  does not take the chat back from the assistant, so an Undo would promise what it cannot do. That case asks first (see `doneResumes`).
          toast.success(doneToast(r.done, r.resumed, assistant), r.done && !r.resumed ? { action: { label: "Undo", onClick: () => runDone(threadId, false) } } : undefined),
        onError: (e) => toast.error(actionError(e, makeDone ? "Marking this done" : "Reopening this")),
      },
    );
  }

  // ★STABLE, so a poll that changes no row does not redraw the list: the unread look comes from the row's `data-unread`, and the clock ticks a minute at a time
  const [minute, setMinute] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setMinute(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const viewerId = user?._id;
  const renderRow = useCallback(
    (row: InboxRow) => {
      const now = minute;
      // the right-hand time: how long a customer who needs you has waited, in the warning colour when the first-reply target is passed; "38m left" while the
      // 24 hours run out; else when it last moved. Times are India time.
      const activity = row.activityAt ? Date.parse(row.activityAt) : NaN;
      const hasWindow = row.channel === "whatsapp" || row.channel === "messenger" || row.channel === "instagram";
      const left = hasWindow && row.state !== "done" && row.activityAt ? windowLeftShort(new Date(activity + 24 * 3_600_000).toISOString(), now) : null;
      const waiting = row.state === "needs_you" && Number.isFinite(activity) ? waitedLabel(now - activity) : null;
      const late = left !== null || (waiting !== null && row.timer !== null && row.timer.state !== "ok");
      return (
        <>
          <ChannelAvatar name={row.title} channel={row.channel} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="hidden group-data-[unread]:contents">
                  <UnreadDot />
                </span>
                <span className="truncate text-sm font-medium group-data-[unread]:font-semibold">{row.title}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {row.priority === "high" && <Flag className="size-3.5 text-warning-on-tint" role="img" aria-label="High priority" />}
                <span className={`text-micro ${late ? "font-semibold text-warning-on-tint" : "text-muted-foreground"}`}>{left ?? waiting ?? previewTime(row.updatedAt, new Date(now))}</span>
              </span>
            </span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="min-w-0 flex-1 truncate">{row.preview || "…"}</span>
              {row.assignee && <span className="shrink-0">{row.assignee.userId === viewerId ? "You" : row.assignee.name.split(/\s+/)[0]}</span>}
            </span>
            {(row.test || row.held) && (
              <span className="flex flex-wrap items-center gap-1 text-micro text-muted-foreground">
                {row.test && <TestChip />}
                <HeldBadge held={row.held} />
              </span>
            )}
          </span>
        </>
      );
    },
    [viewerId, minute],
  );
  const rowUnread = useCallback((r: InboxRow) => (marks ? isUnread(r, marks) : false), [marks]);
  const rowKeys = useMemo(() => rows.map((r) => r.threadId), [rows]);
  useListShortcuts({ keys: rowKeys, selected, onSelect, enabled: true });

  const listHeader = (
    <>
      {notice}
      {/* ⚠️★★★`showsSkeleton` — `waiting` is a disabled query, and a skeleton for it never resolves. */}
      {showsSkeleton(listState) && (
        <div className="space-y-2 p-2" role="status" aria-label="Loading conversations">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      )}
      {listState === "paused" && (
        <div className="p-2">
          <WaitingForConnection what="conversations" />
        </div>
      )}
      {listState === "error" && <ErrorState what="your conversations" reason="This is a problem loading the list, not an empty inbox." onRetry={retryList} />}
      {listState === "empty" && (
        <div className="space-y-2 rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          <p>{emptyListText(channel, waState, { status, search: q, deskFiltered: deskFiltered || topic !== null })}</p>
          {(() => {
            const sw = emptyListSwitch({ status, assignee, search: q, deskFiltered: deskFiltered || topic !== null });
            return sw ? (
              <>
                <p>{sw.hint}</p>
                <Button size="sm" variant="outline" onClick={() => pickChip(sw.chip)}>
                  {sw.label}
                </Button>
              </>
            ) : null;
          })()}
        </div>
      )}
      {/* ⚠️★★★A FAILED REFRESH SAYS SO WITHOUT TAKING THE ROWS AWAY. This lane polls every thirty seconds, so `error` here is
          usually a failed BACKGROUND refetch with the last good list still behind it. */}
      {listState === "stale" && (
        <p className="px-2 pb-1 text-micro text-muted-foreground">
          Couldn&apos;t refresh just now — showing the last update.{" "}
          <button onClick={retryList} className="underline underline-offset-2">
            Try again
          </button>
        </p>
      )}
      {listState === "ready" && rows.length === 0 && (
        <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground" data-testid="keep-looking">
          None of the conversations loaded so far match. Show more conversations below to keep looking.
        </p>
      )}
    </>
  );
  const listFooter =
    showsRows(listState) && (moreWa || moreSf) ? (
      <div className="p-2 text-center">
        <Button
          size="sm"
          variant="outline"
          disabled={loadingMore}
          onClick={() => {
            if (moreWa) void wa.fetchNextPage();
            if (moreSf) void storefront.fetchNextPage();
          }}
        >
          {loadingMore ? "Loading…" : "Show more conversations"}
        </Button>
      </div>
    ) : null;

  function pickChip(chip: ConversationChip) {
    const f = filtersOfChip(chip);
    setStatus(f.status);
    if (chip === "mine") setDeskFilters({ assignee: "mine", tag }, undefined, { status: f.status });
    else if (assignee === "mine") setDeskFilters({ assignee: "all", tag }, undefined, { status: f.status });
    else setDeskFilters({ assignee, tag }, undefined, { status: f.status });
  }

  // ── the header's line, the ⋯ menu's extras, full screen ──────────────────────────────────────────────────────────────
  const [tagsOpen, setTagsOpen] = useState(false);
  const [full, setFull] = useState(false);
  const flagPriority = useSetPriority(selected ?? "");
  if (tagsOpen && !selected) setTagsOpen(false);
  // Esc leaves full screen, but only when no menu or dialog is open (Esc closes that first)
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector("[role=dialog],[role=alertdialog],[role=menu],[role=listbox][data-state=open]")) return;
      setFull(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [full]);
  const waitedMs = waThread?.lastInboundAt ? minute - Date.parse(waThread.lastInboundAt) : NaN;
  const viewing = viewersLine(pinged ?? openThread?.viewers ?? [], user?._id);
  const whoAction = useWhoAction({
    threadId: selected ?? "",
    thread: selectedChannel === "whatsapp" && gate.kind === "ready" ? waThread : null,
    role,
    channel: openChannel,
    numberState,
    assistantReplies,
    replyInFlight,
    onHandBack: () => setConfirmHandBack(true),
    handBackPending: resume.isPending,
  });
  const via = selected ? replyViaName(selected, dmStatus.data?.pages) : null; // ★which Page it goes from, only when there is more than one
  const subLine = (
    <>
      <span>{CHANNEL_LABEL[openChannel]}</span>
      {via && <span>· from {via}</span>}
      {/* ★THE FIRST-REPLY TIMER FOR EVERY CHANNEL (the api computes it); "waiting" is the fallback where there is none */}
      {openThread?.timer && <TimerChip timer={openThread.timer} />}
      {!openThread?.timer && threadStateOf === "needs_you" && Number.isFinite(waitedMs) && (
        <span className={openThread?.timer && openThread.timer.state !== "ok" ? "font-semibold text-warning-on-tint" : undefined}>· waiting {waitedLabel(waitedMs)}</span>
      )}
      {selectedChannel === "storefront" && sfThread?.test === true && <TestChip />}
      {openThread && <HeldBadge held={openThread.held ?? null} />}
      {viewing && <span>· {viewing}</span>}
      <CsatBadge csat={waThread?.csat} />
      {openThread && openThread.tagIds && openThread.tagIds.length > 0 && <TagChips tagIds={openThread.tagIds} tags={deskTags} max={2} />}
    </>
  );

  const threadCard = (
    <Card className={`flex min-h-0 flex-col overflow-hidden rounded-none border-0 p-0 shadow-none max-lg:h-[calc(100dvh-10rem)] lg:h-full`}>
      {!selected && <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">Select a conversation to view it.</div>}
      {selected && (
        <>
          <ThreadHeader
            title={headerTitle}
            channel={selected ? openChannel : "whatsapp"}
            sub={subLine}
            assign={
              openThread && openThread.threadId === selected ? (
                <ThreadDeskControls key={selected} threadId={selected} role={role} assignee={openThread.assignee ?? null} tagIds={openThread.tagIds ?? []} priority={openThread.priority ?? "normal"} compact />
              ) : null
            }
            onBack={() => onSelect(null)}
            done={done && openThread ? { kind: done.kind, pending: markDone.isPending, disabled: markDone.isPending || replyInFlight, onClick: () => pressDone(selected, done.kind), ...(done.kind === "done" && doneResumes ? { confirm: "Marks this chat done and hands it back to the assistant, which answers the customer's next message" } : {}) } : null}
            menu={{
              who: whoAction ? { label: whoAction.label === "Hand back" ? "Hand back to the assistant" : whoAction.label, disabled: whoAction.disabled || whoAction.pending, onSelect: whoAction.onClick } : null,
              customer: openThread
                ? {
                    shown: showCustomer,
                    onToggle: () => setShowCustomer((v) => !v),
                    // ★OPENS the panel and puts the cursor in the note box: it never closes a panel that is already open
                    onNote: () => {
                      setShowCustomer(true);
                      setTimeout(() => document.querySelector<HTMLElement>("textarea[aria-label='Add a note']")?.focus(), 50);
                    },
                  }
                : null,
              priority: openThread && canChange ? { high: openThread.priority === "high", disabled: flagPriority.isPending, onToggle: () => flagPriority.mutate(openThread.priority === "high" ? "normal" : "high", { onError: (e) => toast.error(actionError(e, "Changing the priority")) }) } : null,
              onTags: openThread && canChange ? () => setTagsOpen(true) : null,
              hold: { available: hold.available && (selectedChannel === "storefront" ? Boolean(sfThread) : Boolean(waThread)), label: hold.label, start: () => void hold.start() },
              canExport,
              exporting,
              onExport: () => runExport(threadExportPath(selected)),
              onDeleteContact: offersDeleteContact({ channel: selectedChannel === "storefront" ? "storefront" : openChannel, loaded: selectedChannel === "storefront" ? Boolean(sfThread) : Boolean(waThread), storefrontTest: sfThread?.test === true, role }) ? () => setConfirmErase(true) : null,
            }}
          />
          {hold.dialog}
          {tagsOpen && openThread && openThread.threadId === selected && <TagsDialog threadId={selected} role={role} tagIds={openThread.tagIds ?? []} onClose={() => setTagsOpen(false)} />}
          <ConfirmAction
            open={confirmHandBack && Boolean(waThread)}
            onOpenChange={setConfirmHandBack}
            title={`Hand back to the assistant?`}
            what={
              assistantReplies
                ? `It will answer ${realName ? `${realName.split(/\s+/)[0]}’s` : "their"} next message.`
                : "The conversation goes back to the assistant's queue, and nobody on your team is asked about it until it hands back again."
            }
            where={CHANNEL_LABEL[openChannel]}
            stops={draftAtRisk(composerMemory) ? (assistantReplies ? RESUME_DRAFT_BODY : RESUME_DRAFT_BODY_NO_ASSISTANT) : undefined}
            confirmLabel="Hand back"
            cancelLabel="Keep it with the team"
            pending={resume.isPending}
            onConfirm={() => {
              setConfirmHandBack(false);
              if (waThread && selected) handBack(selected, waThread);
            }}
          />
          <ConfirmAction
            open={confirmDone && Boolean(waThread)}
            onOpenChange={setConfirmDone}
            title="Mark done and hand back?"
            what={`It goes back to the assistant, which will answer ${realName ? `${realName.split(/\s+/)[0]}’s` : "their"} next message.`}
            where={CHANNEL_LABEL[openChannel]}
            stops={draftAtRisk(composerMemory) ? RESUME_DRAFT_BODY : undefined}
            confirmLabel={draftAtRisk(composerMemory) ? "Mark done anyway" : "Mark done"}
            cancelLabel={draftAtRisk(composerMemory) ? RESUME_DRAFT_KEEP : "Keep it with the team"}
            pending={markDone.isPending}
            onConfirm={() => {
              setConfirmDone(false);
              if (selected) runDone(selected, true);
            }}
          />
          <Dialog open={confirmErase} onOpenChange={(o) => (eraseContact.isPending ? undefined : setConfirmErase(o))}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{eraseWords.title}</DialogTitle>
                <DialogDescription>{eraseWords.body}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" disabled={eraseContact.isPending} onClick={() => setConfirmErase(false)}>
                  Keep their data
                </Button>
                <Button
                  variant="destructive"
                  disabled={eraseContact.isPending}
                  onClick={() =>
                    eraseContact.mutate(selected, {
                      onSuccess: (r) => {
                        toast.success(deleteContactToast(r, eraseWords.done));
                        setConfirmErase(false);
                        onSelect(null);
                      },
                      onError: (e) => toast.error(actionError(e, "Deleting this customer’s data")),
                    })
                  }
                >
                  {eraseContact.isPending ? "Deleting…" : eraseWords.confirm}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <div className="flex min-h-0 flex-1">
            <div className={`min-h-0 min-w-0 flex-1 flex-col ${showCustomer ? "hidden xl:flex" : "flex"}`}>
              <div
                ref={scroller}
                role="region"
                aria-label="Messages"
                tabIndex={0}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
                }}
                className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-muted/40 p-3"
              >
                {selectedChannel === "storefront" && sfThread && sfThread.threadId === selected && <HandoverCard thread={sfThread} store={composerStore} role={role} />}
                {threadState === "loading" && <Skeleton className="h-20 w-full" />}
                {threadState === "paused" && <WaitingForConnection what="messages" />}
                {threadState === "error" && (
                  <ErrorState what="this conversation" reason="It did not load, so what you see is not the whole chat." onRetry={() => void threadQuery.refetch()} />
                )}
                {(teamZoneState.kind === "unset" || teamZoneState.kind === "none") && <PickZonePrompt />}
                {teamZoneState.kind === "error" && (
                  <div role="alert" data-slot="zone-error" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                    <span>We could not read your business time zone, so times are not shown.</span>
                    <button type="button" className="font-medium underline underline-offset-2" onClick={teamZoneState.retry}>
                      Try again
                    </button>
                  </div>
                )}
                {days.map((g, gi) => (
                  <div key={g.key + gi} className="space-y-2">
                    <DaySeparator label={g.label} />
                    {g.items.map((item) =>
                      item.kind === "note" ? (
                        <NoteCard
                          key={`note-${item.note.id}`}
                          body={item.note.body}
                          author={item.note.authorName}
                          time={clockLabel(item.note.createdAt)}
                          label={notesQuery.data?.label ?? NOTE_LABEL}
                          deleting={deleteNote.isPending && deleteNote.variables === item.note.id}
                          mentions={mentionNames(item.note, team.data?.team ?? [])}
                          onDelete={
                            canDeleteNote(item.note, notesQuery.data?.me, role)
                              ? () => {
                                  if (!deleteNote.isPending) deleteNote.mutate(item.note.id, { onError: (e) => toast.error(actionError(e, "Deleting the note")) });
                                }
                              : null
                          }
                        />
                      ) : (
                        <Bubble
                          key={lineKeys.get(item.line) ?? 0}
                          role={item.line.role}
                          content={item.line.content}
                          media={(item.line as { media?: MessageMedia | null }).media ?? null}
                          threadId={selected ?? undefined}
                          time={clockLabel(item.line.timestamp)}
                          sender={senderLabel(item.line, { contactName: realName, currentUserId: user?._id ?? null, memberName })}
                        />
                      ),
                    )}
                  </div>
                ))}
                {threadState === "empty" && notes.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">No messages.</p>}
              </div>
              {/* What the shopper needs, for a website chat the assistant handed over (a WhatsApp, Messenger or Instagram chat says it in its own line, below) */}
              {selectedChannel === "storefront" && sfThread && sfThread.threadId === selected && handOverNote && !storefrontRequest && (
                <WhoLine who="team" needs={needsWords(handOverNote)} person={null} action={null} />
              )}
              {/* The website chat's order request is the same one line above its box (a website request always waits, so there is no automatic offer). */}
              {selectedChannel === "storefront" && selected && sfThread && sfThread.threadId === selected && storefrontRequest && (
                <RequestLine key={`or-${selected}-${storefrontRequest.id}-${storefrontRequest.state}`} threadId={selected} request={storefrontRequest} onDecided={() => {}} />
              )}
              {/* ★WHAT THE SHOPPER NEEDS STAYS IN VIEW under the request, as it does on WhatsApp */}
              {selectedChannel === "storefront" && sfThread && sfThread.threadId === selected && handOverNote && storefrontRequest && <NeedsLine needs={needsWords(handOverNote)} />}
              {/* SA-9: a storefront chat is read-only while the assistant has it; Take over (or the assistant's own hand-over) gives the team the reply box. */}
              {selectedChannel === "storefront" && sfThread && sfThread.threadId === selected && <StorefrontFooter key={selected} thread={sfThread} role={role} store={composerStore} />}
              {/* ONE line (who is replying, or what is more urgent), then the box. ★KEYED BY THREAD, so a draft written to one customer can never be sent to the next one opened.
                  It sits outside the scrolling pane, so on a phone it stays at the bottom while the messages scroll. */}
              {selectedChannel === "whatsapp" && gate.kind === "ready" && waThread && (
                <ReplyArea
                  key={selected}
                  threadId={selected}
                  thread={waThread}
                  role={role}
                  store={composerStore}
                  channel={openChannel}
                  businessId={business?._id ?? null}
                  currentUserId={user?._id ?? null}
                  memberName={memberName}
                  numberState={numberState}
                  assistantReplies={assistantReplies}
                  customerName={realName}
                  displayName={headerTitle}
                  replyInFlight={replyInFlight}
                  onHandBack={() => setConfirmHandBack(true)}
                  handBackPending={resume.isPending}
                />
              )}
              {/* INBOX: never an empty space where the box should be: a skeleton while the chat loads, a reason and Try again when it cannot. */}
              {selectedChannel === "whatsapp" && gate.kind !== "ready" && (
                <div className="sticky bottom-0 bg-background">
                  <ThreadUnavailable gate={gate} onRetry={() => void waThreadQuery.refetch()} retrying={waThreadQuery.isFetching} />
                </div>
              )}
            </div>
            {/* The customer panel: beside the conversation from `xl`; below it, the header's ⋯ menu swaps it in. */}
            {openThread && openThread.threadId === selected && (isXl || showCustomer) && (
              <aside
                aria-label="Customer"
                className={`min-h-0 overflow-y-auto border-l bg-background xl:block xl:w-[260px] xl:shrink-0 ${showCustomer ? "block flex-1" : "hidden xl:block"}`}
              >
                <CustomerPanel
                  key={selected}
                  threadId={selected}
                  role={role}
                  onInsertReply={(forThread, text) => {
                    // G1: a discount code goes into the reply box OF THE CONVERSATION IT WAS MADE FOR, for the person to edit and send. ★NEVER sent from here.
                    // It can arrive after the person opened another conversation (the answer is kept by the request, not by this panel), so the thread is explicit.
                    composerStore.update(forThread, (cur) => ({ text: appendToDraft(cur.text, text) }));
                    const here = selectedRef.current === forThread;
                    toast.success(
                      here
                        ? // a website chat has no 24-hour window: only a WhatsApp thread is judged by one
                          codeAddedToast(forThread.startsWith("storefront:") || replyWindow(waThreadRef.current?.replyWindowEndsAt, Date.now(), composerStore.get(forThread).closedFor).open)
                        : CODE_ADDED_ELSEWHERE,
                    );
                  }}
                />
                {/* Team desk (I3a): the team's notes, beside the customer's details. */}
                <NotesPanel key={`notes-${selected}`} threadId={selected} role={role} />
              </aside>
            )}
          </div>
        </>
      )}
    </Card>
  );

  const filterCount = (channel !== "all" ? 1 : 0) + (assignee !== "all" ? 1 : 0) + (tag !== null ? 1 : 0) + (priority !== "all" ? 1 : 0);
  const channelOptions = visibleChannelFilters(seenChannels, channel);

  return (
    <>
      {/* H2: the same count the weekly email states. Shown only when something is about to be deleted. */}
      {expiry && (
        <div role="status" className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="font-medium">{expiry.heading}</p>
          <p className="mt-0.5 text-muted-foreground">{expiry.body}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => setExpiringOnly((v) => !v)}>
            {expiringOnly ? "Show all conversations" : "Show only those"}
          </Button>
        </div>
      )}
      {/* H2: the way back from the filter even when the count is gone (the last expiring conversation was exported and aged out) */}
      {expiringOnly && !expiry && (
        <div className="mb-4 flex items-center gap-3 rounded-lg border p-3 text-sm">
          <p className="text-muted-foreground">Showing only conversations about to be deleted.</p>
          <Button size="sm" variant="outline" onClick={() => setExpiringOnly(false)}>
            Show all conversations
          </Button>
        </div>
      )}

      <AiPausedBanner />
      {topic && !full && <TopicFilterBanner topic={topic} />}

      {/* ★FULL SCREEN keeps this element and its children mounted (only the classes change), so an unsent reply stays in the box. */}
      <div
        data-slot="queue-split"
        data-full={full ? "true" : undefined}
        className={`grid overflow-hidden bg-card lg:grid-cols-[300px_minmax(0,1fr)] ${
          full ? "fixed inset-0 z-50 h-dvh lg:grid-cols-[320px_minmax(0,1fr)]" : "rounded-lg border lg:h-[calc(100dvh-13rem)] lg:min-h-[26rem]"
        }`}
      >
        <div data-slot="queue-list" className={`flex min-h-0 min-w-0 flex-col border-r ${selected ? "max-lg:hidden" : ""}`}>
          <div className="flex items-center gap-1.5 p-2.5 pb-1.5">
            <input
              type="search"
              aria-label="Search conversations"
              placeholder="Search chats"
              value={searchRaw}
              onChange={(e) => setSearchRaw(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border bg-background px-2.5 py-1.5 text-sm"
            />
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="icon-sm" aria-label={filterCount ? `Filters, ${filterCount} on` : "Filters"} className="relative">
                  <ListFilter className="size-4" />
                  {filterCount > 0 && <span aria-hidden="true" className="absolute -top-1 -right-1 size-2 rounded-full bg-primary" />}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-72 space-y-3 text-sm">
                <div role="group" aria-label="Channel" className="flex flex-wrap items-center gap-1.5">
                  {channelOptions.map((f) => (
                    <Button key={f.value} size="xs" variant={channel === f.value ? "secondary" : "ghost"} aria-pressed={channel === f.value} onClick={() => pickChannel(f.value)}>
                      {f.value === "all" ? "All channels" : f.value === "storefront" ? CHANNEL_LABEL.storefront : <ChannelLogo channel={f.value} showName />}
                    </Button>
                  ))}
                </div>
                <div role="group" aria-label="Assignee" className="flex flex-wrap items-center gap-1.5">
                  {ASSIGNEE_FILTERS.map((f) => (
                    <Button key={f.value} size="xs" variant={assignee === f.value ? "secondary" : "ghost"} aria-pressed={assignee === f.value} onClick={() => setDeskFilters({ assignee: assignee === f.value && f.value === "mine" ? "all" : f.value, tag })}>
                      {f.value === "mine" ? "Assigned to me" : f.label}
                    </Button>
                  ))}
                </div>
                {(deskTags?.length || tag) && (
                  <select
                    aria-label="Tag"
                    value={tag ?? ""}
                    onChange={(e) => setDeskFilters({ assignee, tag: tagFromParam(e.target.value) })}
                    className="h-8 w-full rounded-md border bg-background px-1.5 text-xs"
                  >
                    <option value="">All tags</option>
                    {(deskTags ?? []).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                    {tag && !(deskTags ?? []).some((t) => t.id === tag) && <option value={tag}>A tag that was removed</option>}
                  </select>
                )}
                <Button size="xs" variant={priority === "high" ? "secondary" : "ghost"} aria-pressed={priority === "high"} onClick={() => setDeskFilters({ assignee, tag, priority: priority === "high" ? "all" : "high" })}>
                  <Flag aria-hidden="true" />
                  High priority
                </Button>
                {(deskFiltered || channel !== "all") && (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setChannel("all");
                      setDeskFilters({ assignee: "all", tag: null, priority: "all" }, undefined, { channel: "all" });
                    }}
                  >
                    Clear filters
                  </Button>
                )}
                <SavedViews role={role} page={pageFilters} onApply={applyPage} />
                <div className="flex flex-wrap items-center gap-1.5 border-t pt-2">
                  <TeamDeskSheet role={role} />
                  {canSeeManagePanel(role, canExport) && <ManagePanel role={role} canExport={canExport} exporting={exporting} onRunExport={runExport} onOpenThread={(id) => onSelect(id)} />}
                </div>
              </PopoverContent>
            </Popover>
            <Button
              variant="outline"
              size="icon-sm"
              className={full ? "" : "max-lg:hidden"} /* ★never hidden while on: the exit button must stay reachable */
              aria-pressed={full}
              aria-label={full ? "Exit full screen" : "Full screen"}
              title={full ? "Exit full screen (Esc)" : "Full screen"}
              onClick={() => setFull((v) => !v)}
            >
              {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </Button>
          </div>
          <div role="group" aria-label="Which conversations" className="flex gap-0.5 border-b px-1.5">
            {CONVERSATION_TABS.map((t) => {
              // ★THE TEAM'S COUNT ONLY WHEN THE LIST IS THE TEAM'S: with a channel, assignee, tag or priority filter on, it would name rows the list does not show
              const count = t.key === "needs_you" && channel === "all" && !deskFiltered && topic === null ? needsYouTabCount({ chipKey: chipCountKey, chipCount, hidden: inboxHidden, alsoInbox: needs.alsoWaiting.inbox }) : null;
              return (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={status === t.key}
                  onClick={() => pickStatus(t.key)}
                  className={`whitespace-nowrap border-b-2 px-2 pt-1.5 pb-2 text-sm ${status === t.key ? "border-foreground font-semibold" : "border-transparent text-muted-foreground"}`}
                >
                  {t.label}
                  {typeof count === "number" && count > 0 ? ` ${count}` : ""}
                </button>
              );
            })}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {listHeader}
            {showsRows(listState) && <ConversationList rows={rows} selected={selected} onSelect={onSelect} renderRow={renderRow} isUnread={rowUnread} className="border-0" />}
            {showsRows(listState) && rows.length > 0 && <ListShortcutHint />}
            {listFooter}
          </div>
        </div>
        <div data-slot="queue-detail" className={`flex min-h-0 min-w-0 flex-col ${selected ? "" : "max-lg:hidden"}`}>
          {selected ? threadCard : <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">Select a conversation to view it.</div>}
        </div>
      </div>
    </>
  );
}
