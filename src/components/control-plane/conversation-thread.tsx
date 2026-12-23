"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { MessagesSquare, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { displayTimeZone } from "@/lib/control-plane-activity";
import {
  CONVERSATION_FAILED_TEXT,
  CONVERSATION_LEDE,
  CONVERSATION_OFFLINE_TEXT,
  CONVERSATION_RECENT_NOTE,
  CONVERSATION_REFUSED_TITLE,
  CONVERSATION_SCOPE_NOTE,
  CONVERSATION_TITLE,
  conversationEmptyCopy,
  conversationEmptyReason,
  conversationRefusedText,
  conversationView,
  latestAnchor,
  orderedMessages,
  senderLabel,
  type ConversationAnchor,
} from "@/lib/control-plane-conversation";
import {
  CHAT_NO_MATCH,
  CHAT_NO_MESSAGES,
  SHOW_OLDER_DAYS,
  TAPPED_BUTTON_TEXT,
  chatSubtitle,
  chatTitle,
  clockTime,
  defaultPerson,
  groupChatByDay,
  highlightParts,
  messageMeta,
  searchPlaceholder,
  showsPersonPicker,
} from "@/lib/whatsapp-people";
import { useConversation } from "@/hooks/use-control-plane-conversation";
import { useDayNow } from "@/hooks/use-day-now";
import { useZoneProblem, ZoneProblem } from "@/providers/business-zone-provider";
import { useMerchantContacts, useWhatsAppPeople } from "@/hooks/use-control-plane";
import { PersonPicker } from "@/components/control-plane/person-picker";

/**
 * Settings > Peakhour on WhatsApp > Conversation: one person's chat with
 * Peakhour on this business, a day at a time with Today first.
 *
 * Owner decisions 2026-12-14: an owner or admin picks whose chat (the api
 * refuses anyone else's); every other role sees only their own, with no picker.
 * Days run newest first and messages inside a day oldest to latest, in the
 * BUSINESS's time zone; "Show older days" pages back (the api's cursor).
 *
 * Every decision is in `lib/whatsapp-people.ts` and `lib/control-plane-conversation.ts`;
 * this file does layout and the hydration-safe clock.
 */

/**
 * The zone the dates are in, and `null` until the browser has mounted AND the business's own zone is known: the business's zone only (owner 2026-12-23), never the viewer's old saved zone, the
 * browser's or UTC. (`preference` is kept for callers and is not read.)
 */
export function useDisplayZone(businessZone: string | null | undefined): string | null {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return mounted ? displayTimeZone(businessZone) : null;
}

function Skeleton({ label }: { label: string }) {
  return (
    <div className="space-y-2" role="status" aria-label={label}>
      <div className="h-10 w-2/3 rounded bg-muted animate-pulse" />
      <div className="ml-auto h-10 w-1/2 rounded bg-muted animate-pulse" />
      <div className="h-10 w-3/5 rounded bg-muted animate-pulse" />
    </div>
  );
}

export function ConversationThread({
  currentUserId,
  isAdmin,
  numbersHref,
}: {
  /** The viewer's own zone, when they have set one (used only when the business has none). */
  /** Not read any more (owner 2026-12-23: the business zone only); callers may still pass it. */
  timeZonePreference?: string | null | undefined;
  currentUserId: string | null;
  isAdmin: boolean;
  /** The Settings tab, with the page's other parameters kept. */
  numbersHref: string;
}) {
  const people = useWhatsAppPeople();
  const timeZone = useDisplayZone(people.data?.timeZone);
  const zoneProblem = useZoneProblem();
  const contacts = useMerchantContacts();

  const [picked, setPicked] = useState<string | null>(null);
  const list = people.data?.people ?? [];
  const selected = list.find((p) => p.contactId === picked) ?? defaultPerson(list);
  const contactId = selected?.contactId ?? null;

  // ★No fetch until the zone is known: the recent window is calendar days in it.
  const anchor = useMemo<ConversationAnchor | null>(() => (timeZone ? latestAnchor(timeZone) : null), [timeZone]);
  // The search box: the chat is searched a moment after typing stops, and a new person keeps the words.
  const [searchText, setSearchText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setQ(searchText.trim()), 300);
    return () => window.clearTimeout(t);
  }, [searchText]);
  const conversation = useConversation(anchor, contactId, q);
  const pages = conversation.data?.pages;
  const view = conversationView({ entries: pages, status: conversation.status, fetchStatus: conversation.fetchStatus });

  // "Now" moves when the business's day does (focus, tab shown, once a minute), so a tab left open past midnight stays right.
  const nowMs = useDayNow(timeZone);
  const days = useMemo(
    () => (pages && timeZone ? groupChatByDay(orderedMessages(pages), { nowMs, timeZone }) : []),
    [pages, timeZone, nowMs],
  );

  const header = (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <MessagesSquare className="size-4" aria-hidden />
        <h2 className="text-base font-semibold">{CONVERSATION_TITLE}</h2>
      </CardTitle>
      <CardDescription>
        {CONVERSATION_LEDE}
        {people.data?.platformNumber ? ` It messages you from Peakhour's number, ${people.data.platformNumber}.` : ""}
      </CardDescription>
    </CardHeader>
  );
  const busy = conversation.isFetching || people.isFetching;

  // ── The people could not be read ──
  if (people.isError && !people.data) {
    return (
      <Card>
        {header}
        <CardContent className="space-y-3">
          <div role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
            {CONVERSATION_FAILED_TEXT}
          </div>
          <Button variant="outline" size="sm" onClick={() => void people.refetch()} disabled={people.isFetching}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const contactsWaiting = contacts.isPending && contacts.fetchStatus === "fetching";
  // ★NO ZONE: unset or unreadable says so (with the fix / Retry); the skeleton is only for the read in flight
  if (!timeZone && !people.isLoading && zoneProblem) {
    return (
      <Card>
        {header}
        <CardContent>
          <ZoneProblem />
        </CardContent>
      </Card>
    );
  }
  if (people.isLoading || !timeZone || (list.length === 0 && contactsWaiting)) {
    return (
      <Card>
        {header}
        <CardContent>
          <Skeleton label="Loading the chat" />
        </CardContent>
      </Card>
    );
  }

  // ── Nobody is verified (for this viewer): say why ──
  if (list.length === 0) {
    const copy = conversationEmptyCopy(conversationEmptyReason(contacts.data, currentUserId), isAdmin);
    return (
      <Card>
        {header}
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {copy.text}
            {copy.link && (
              <>
                {" "}
                {/* `replace`, as the page's own tab switch: a tab is not a place, so Back leaves the page. */}
                <Link href={numbersHref} replace scroll={false} className="underline">
                  {copy.link.label}
                </Link>
              </>
            )}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void people.refetch();
              void contacts.refetch();
            }}
            disabled={busy}
          >
            {people.isFetching ? "Checking…" : "Check again"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  // The picker is for an owner or admin with somebody to pick: every other role has only their own chat.
  const picker =
    showsPersonPicker(isAdmin, list) ? (
      <PersonPicker label="Chat with:" people={list} value={selected?.contactId ?? ""} onChange={setPicked} nowMs={nowMs} timeZone={timeZone} />
    ) : null;

  const who = selected && (
    <div className="space-y-0.5">
      <h3 className="text-sm font-semibold">{chatTitle(selected)}</h3>
      <p className="text-xs text-muted-foreground">{chatSubtitle(selected, timeZone, nowMs)}</p>
    </div>
  );
  const search = selected && (
    <Input
      type="search"
      value={searchText}
      onChange={(e) => setSearchText(e.target.value)}
      placeholder={searchPlaceholder(selected)}
      aria-label={searchPlaceholder(selected).replace("…", "")}
      className="h-8 max-w-xs"
    />
  );

  function body() {
    if (view.kind === "refused") {
      return (
        <>
          <div role="alert" className="flex gap-3 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div className="space-y-1">
              <p className="font-medium">{CONVERSATION_REFUSED_TITLE}</p>
              <p>{conversationRefusedText(view.reason)}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => void conversation.refetch()} disabled={conversation.isFetching}>
            {conversation.isFetching ? "Checking…" : "Check again"}
          </Button>
        </>
      );
    }
    if (view.kind === "failed") {
      return (
        <>
          <div role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
            {CONVERSATION_FAILED_TEXT}
          </div>
          <Button variant="outline" size="sm" onClick={() => void conversation.refetch()} disabled={busy}>
            Try again
          </Button>
        </>
      );
    }
    if (view.kind === "offline") {
      return (
        <p role="status" className="text-sm text-muted-foreground">
          {CONVERSATION_OFFLINE_TEXT}
        </p>
      );
    }
    if (view.kind === "loading") return <Skeleton label="Loading the chat" />;
    if (view.kind === "empty") {
      return (
        <>
          <p role="status" className="text-sm text-muted-foreground">{q ? CHAT_NO_MATCH : CHAT_NO_MESSAGES}</p>
          <Button variant="outline" size="sm" onClick={() => void conversation.refetch()} disabled={busy}>
            {conversation.isFetching ? "Checking…" : "Check for new messages"}
          </Button>
        </>
      );
    }

    return (
      <>
        {days.length === 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            No messages in the last few days.
          </p>
        )}
        <ol className="space-y-5" aria-label={selected ? chatTitle(selected) : CONVERSATION_TITLE}>
          {days.map((day) => (
            <li key={day.key} className="space-y-2">
              <p className="text-center">
                <span className="inline-block rounded-full bg-muted px-3 py-0.5 text-xs font-medium text-muted-foreground">{day.label}</span>
              </p>
              <ol className="space-y-2">
                {day.items.map((message, i) => {
                  const key = `${message.sentAt}|${message.sender}|${day.items.slice(i + 1).filter((o) => o.sentAt === message.sentAt && o.sender === message.sender).length}`;
                  const mine = message.sender === "merchant";
                  return (
                    <li key={key} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                      <div className={cn("max-w-[85%] rounded-lg px-3 py-2 text-sm", mine ? "bg-primary text-primary-foreground" : "bg-muted text-foreground")}>
                        <p className="sr-only">{senderLabel(message.sender)}:</p>
                        <p className="whitespace-pre-wrap break-words">
                          {highlightParts(message.text, q).map((part, n) =>
                            part.match ? (
                              <mark key={n} className="rounded-sm bg-accent px-0.5 text-accent-foreground">
                                {part.text}
                              </mark>
                            ) : (
                              part.text
                            ),
                          )}
                        </p>
                        {message.buttons && message.buttons.length > 0 && (
                          <ul aria-label="Reply buttons" className="mt-2 flex flex-wrap gap-1.5">
                            {message.buttons.map((b) => (
                              <li key={b} className="rounded-full border border-border bg-background px-2.5 py-0.5 text-xs text-foreground">
                                {b}
                              </li>
                            ))}
                          </ul>
                        )}
                        {message.tapped && <p className="mt-1 text-xs italic opacity-80">{TAPPED_BUTTON_TEXT}</p>}
                        <time
                          dateTime={message.sentAt}
                          className={cn("mt-1 block text-right text-xs tabular-nums", mine ? "text-primary-foreground/80" : "text-muted-foreground")}
                        >
                          {messageMeta(message.sender, clockTime(Date.parse(message.sentAt), timeZone!))}
                        </time>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>

        {conversation.isFetchNextPageError && (
          <p role="alert" className="text-xs text-destructive">
            Couldn&apos;t load older days.
          </p>
        )}
        {conversation.hasNextPage && (
          <div className="flex justify-center">
            <Button variant="outline" size="sm" onClick={() => void conversation.fetchNextPage()} disabled={busy}>
              {conversation.isFetchingNextPage ? "Loading…" : conversation.isFetchNextPageError ? "Try again" : SHOW_OLDER_DAYS}
            </Button>
          </div>
        )}
        {conversation.isError && !conversation.isFetchNextPageError && (
          <p role="status" className="text-xs text-muted-foreground">
            Could not check for new messages. Showing the chat as it was last loaded.
          </p>
        )}
        {!q && conversation.hasNextPage && days.length > 0 && <p className="text-xs text-muted-foreground">{CONVERSATION_RECENT_NOTE}</p>}
        <p className="text-xs text-muted-foreground">Read only here. Reply from WhatsApp on your phone.</p>
        <Button variant="outline" size="sm" onClick={() => void conversation.refetch()} disabled={busy}>
          {conversation.isFetching && !conversation.isFetchingNextPage ? "Checking…" : "Check for new messages"}
        </Button>
      </>
    );
  }

  return (
    <Card>
      {header}
      <CardContent className="space-y-4">
        {picker}
        {who}
        {search}
        {body()}
        <p className="text-xs text-muted-foreground">{CONVERSATION_SCOPE_NOTE}</p>
      </CardContent>
    </Card>
  );
}
