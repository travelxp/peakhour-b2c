"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Button } from "@/components/inbox/sdk-button";
import { Input } from "@ui-sdk/react/input";
import { Textarea } from "@ui-sdk/react/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useInboxPrices, useSuggestReply, useWaReply, useWaStudioTemplates } from "@/hooks/use-wa-conversations";
import { SavedReplyPicker } from "@/components/inbox/saved-reply-picker";
import { actionError, confirmationName, priced } from "@/lib/inbox-customer";
import { CHANNEL_LABEL, channelOfThreadKey } from "@/lib/inbox-view";
import { listFetchState, showsSkeleton } from "@/lib/list-fetch-state";
import { windowRunningOut } from "@/lib/inbox-reply-line";
import { createSharedClock, deadlineDelay } from "@/lib/shared-clock";
import {
  attemptAfterError,
  attemptFor,
  clearAfterSend,
  composerMode,
  errorAfterEdit,
  insertSavedReply,
  maySend,
  mintIdempotencyKey,
  needsResendConfirm,
  pickableTemplates,
  replyErrorCopy,
  replySignature,
  replySuccessNote,
  sentToast,
  replyWindow,
  teachOfferFor,
  templateContentProblem,
  templateListTruncated,
  templatePayload,
  templatePreview,
  templateValueProblem,
  textProblem,
  STUDIO_LIST_CAP,
  WINDOW_TICK_MS,
  replyTextMax,
  savedReplyChannelFor,
  windowFor,
  type ComposerMemory,
  type ComposerStore,
  type ReplyPayload,
  type ReplyWindow,
} from "@/lib/wa-inbox-reply";

// ★LOADED ON DEMAND (bundle budget): the "/" menu and the template dialog pull ui-sdk's trigger-menu, dialog and listbox, which the thread
// does not need to show first. The reply box shows a plain textarea with the same draft while the menu code arrives.
const LazyQuickReply = lazy(() => import("@/components/inbox/quick-reply-textarea").then((m) => ({ default: m.QuickReplyTextarea })));
type QuickReplyProps = React.ComponentProps<typeof LazyQuickReply>;
/**
 * The reply box. Until the "/" menu code arrives it is a plain EDITABLE textarea on the same draft (typing is never blocked and the
 * draft always shows); the real one takes over with the same value, and focus and caret stay where they were.
 */
function QuickReplyTextarea(props: Omit<QuickReplyProps, "handoff">) {
  const handoff = useRef({ focused: false, start: 0, end: 0 });
  // the cleanup runs as the fallback leaves the page, while it still has (or has not) the focus
  const keep = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    return () => {
      handoff.current = { focused: document.activeElement === el, start: el.selectionStart, end: el.selectionEnd };
    };
  }, []);
  return (
    <Suspense
      fallback={
        <textarea
          ref={keep}
          data-loading="true"
          aria-label={props.label}
          value={props.value}
          onChange={(e) => props.onValueChange(e.target.value)}
          onKeyDown={props.onKeyDown}
          placeholder={props.placeholder}
          disabled={props.disabled}
          rows={3}
          className={props.className}
        />
      }
    >
      <LazyQuickReply {...props} handoff={handoff} />
    </Suspense>
  );
}
const WaRichSend = dynamic(() => import("@/components/inbox/wa-rich-send").then((m) => m.WaRichSend), {
  ssr: false,
  loading: () => <div data-loading="true" aria-hidden="true" className="h-6" />,
});
const TemplatePickerDialog = dynamic(() => import("@/components/inbox/template-picker-dialog").then((m) => m.TemplatePickerDialog), {
  ssr: false,
  loading: () => <div data-loading="true" aria-hidden="true" className="h-8" />,
});

/**
 * WA T4: the box under a WhatsApp thread that a team member replies from.
 *
 * ★★MARKUP ONLY. What it offers, which key a send goes out under and what each
 * refusal says are `lib/wa-inbox-reply.ts`'s, tested there: this repo's vitest
 * runs without a DOM, so a rule in here is a rule nothing asserts.
 *
 * ★THE DRAFT, THE KEY, THE LAST ERROR AND THE IN-FLIGHT FLAG LIVE IN THE PAGE'S
 * `ComposerStore`, per thread, not in this component. Switching to another
 * conversation unmounts this box; a send that settles afterwards still writes
 * its outcome, so coming back after "we can't tell whether this arrived" shows
 * that warning, not an empty box and a fresh key for the same words.
 */

/** One thread's memory, re-rendering when it changes. */
export function useComposerMemory(store: ComposerStore, threadId: string): ComposerMemory {
  const get = useCallback(() => store.get(threadId), [store, threadId]);
  return useSyncExternalStore(store.subscribe, get, get);
}

/** ★ONE CLOCK for the badge and the composer (review R2): two `useNow`s tick
 *  at different moments, and near the deadline they disagreed. */
const WINDOW_CLOCK = createSharedClock(WINDOW_TICK_MS);

/**
 * The 24h window as the badge AND the composer read it. ★ONE HOOK AND ONE
 * CLOCK FOR BOTH, so the badge cannot say "2m left" above a composer already
 * switched to templates. The clock ticks, so both move on an idle page; it is
 * read here rather than at the top of the page, so a tick re-renders the badge
 * and the box, not the whole Inbox. ★AND IT IS REFRESHED AT THE DEADLINE
 * ITSELF (review R2), so free text is not offered for up to a tick after the
 * window closed.
 */
export function useReplyWindow(store: ComposerStore, threadId: string, endsAt: string | null | undefined): ReplyWindow {
  const now = useSyncExternalStore(WINDOW_CLOCK.subscribe, WINDOW_CLOCK.now, WINDOW_CLOCK.now);
  useEffect(() => {
    let id: ReturnType<typeof setTimeout> | undefined;
    // ★RE-ARMED WHILE THE DEADLINE IS STILL AHEAD (review R3): a timer can
    //  fire a few ms before `Date.now()` reaches it (clock adjustments, sleep,
    //  coarsened timers), and a single shot then left free text on offer until
    //  the next 30s tick.
    const arm = () => {
      const ms = deadlineDelay(endsAt, Date.now());
      if (ms === null) return;
      id = setTimeout(() => {
        WINDOW_CLOCK.refresh();
        arm();
      }, ms);
    };
    arm();
    return () => clearTimeout(id);
  }, [endsAt]);
  const { closedFor } = useComposerMemory(store, threadId);
  return replyWindow(endsAt, now, closedFor);
}

/**
 * The time left to reply, ONLY WHILE IT IS RUNNING OUT (the last 2 hours of the 24; null before that and once it is over, when the box says so).
 * ★THE SAME HOOK AND CLOCK AS THE BOX (`useReplyWindow`), so the line cannot say "38 minutes left" above a box already switched to templates. X has
 * no window, so it never shows one.
 */
export function useWindowLine(store: ComposerStore, threadId: string, endsAt: string | null | undefined): ReturnType<typeof windowRunningOut> {
  const open = windowFor(threadId, useReplyWindow(store, threadId, endsAt)).open;
  const now = useSyncExternalStore(WINDOW_CLOCK.subscribe, WINDOW_CLOCK.now, WINDOW_CLOCK.now);
  return open && !threadId.startsWith("x:") ? windowRunningOut(endsAt, now) : null;
}

/**
 * "Suggest" (Inbox phase 2): an editable draft for the customer's last message, from the conversation, their orders and your
 * own knowledge. ★A DRAFT, NEVER SENT: it appears in a card with a reason; "Use this reply" puts it in the box for the person to edit and
 * send themselves, and "Dismiss" throws it away. The price is on the button before it is pressed, and the button is off while a
 * request is running (one press, one charge).
 */
export function SuggestedReply({ threadId, onUse, hasDraft, disabled }: { threadId: string; onUse: (reply: string) => void; hasDraft: boolean; disabled: boolean }) {
  const prices = useInboxPrices();
  const suggest = useSuggestReply(threadId);
  const [draft, setDraft] = useState<{ reply: string; rationale: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const price = priced("Suggest", prices.data?.suggestReply);
  // ★READ WHEN THE ANSWER ARRIVES, not when the button was pressed: words typed while it was drafting must not be replaced
  const hasDraftRef = useRef(hasDraft);
  useEffect(() => {
    hasDraftRef.current = hasDraft;
  }, [hasDraft]);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="xs"
          variant="outline"
          data-agent-confirm={`Drafts a reply with Peakhour. ${price.text.replace("Suggest · ", "Costs ")}.`}
          disabled={disabled || suggest.isPending || !price.available}
          onClick={() => {
            setError(null);
            suggest.mutate(undefined, {
              // ★THE TEXT LANDS IN AN EMPTY BOX and is never sent for the person. Over words already written it asks first (the card), so a draft is never lost.
              onSuccess: (r) => {
                if (hasDraftRef.current) return setDraft({ reply: r.reply, rationale: r.rationale });
                onUse(r.reply);
                toast.success("Suggestion added. Read it and change anything before you send.");
              },
              onError: (e) => setError(actionError(e, "Drafting a reply")),
            });
          }}
        >
          {suggest.isPending ? "Drafting…" : price.text}
        </Button>
        {!price.available && prices.isSuccess && <span className="text-micro text-muted-foreground">Suggested replies aren&apos;t available right now.</span>}
      </div>
      {error && (
        <p role="alert" className="text-xs text-warning-on-tint">
          {error}
        </p>
      )}
      {draft && (
        <div className="space-y-1.5 rounded-md border bg-muted/30 p-2" data-testid="suggested-reply">
          <p className="text-xs font-medium">Draft a reply</p>
          <Textarea
            aria-label="Draft reply text"
            value={draft.reply}
            onChange={(e) => setDraft({ ...draft, reply: e.target.value })}
            rows={4}
            className="w-full rounded-md border bg-background p-2 text-xs"
          />
          <p className="text-micro text-muted-foreground">{draft.rationale}</p>
          <div className="flex gap-2">
            <Button
              size="xs"
              disabled={draft.reply.trim().length === 0}
              onClick={() => {
                onUse(draft.reply);
                setDraft(null);
              }}
            >
              {hasDraft ? "Replace my text with this" : "Use in reply"}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setDraft(null)}>
              Discard draft
            </Button>
          </div>
          <p className="text-micro text-muted-foreground">Read it and change anything before you send. Nothing is sent until you press Send.</p>
        </div>
      )}
    </div>
  );
}

export function WaComposer({
  threadId,
  status,
  role,
  endsAt,
  store,
  customerName,
  displayName,
  numberState,
  teachFrom,
}: {
  threadId: string;
  status: string;
  role: string | null;
  endsAt: string | null | undefined;
  store: ComposerStore;
  /** The customer's name, for the Send confirmation; the number is masked when there is none. */
  customerName?: string | null;
  /** The name the conversation header shows, so the confirmation text names the same person as the list and the header when there is no name or number to give (two unnamed chats of one app read alike). */
  displayName?: string;
  /** INBOX: `threadNumberState`; "old" = the chat's number is not connected, so there is no box, only the reason. */
  numberState?: "current" | "old" | "unknown";
  /**
   * INBOX: the thread as it stood when this render was made, for "Teach the assistant this answer?". ★READ AT SEND, NOT AT SETTLE: the
   * send re-reads the thread and a person taking over clears `needsYou`, so the offer is judged on the thread the reply answered.
   */
  teachFrom?: Parameters<typeof teachOfferFor>[0]["thread"];
}) {
  const mem = useComposerMemory(store, threadId);
  const win = windowFor(threadId, useReplyWindow(store, threadId, endsAt));
  const mode = composerMode({ status, role, window: win, threadId, numberState });
  const reply = useWaReply(threadId);
  const templates = useWaStudioTemplates(mode.kind === "template");
  const update = (patch: Parameters<ComposerStore["update"]>[1]) => store.update(threadId, patch);

  if (mode.kind === "readonly") {
    return (
      <div className="border-t bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">{mode.reason}</p>
      </div>
    );
  }

  /** Send a reply. ★Answers whether it was sent (Inbox rich messages): the attachment and product panels clear only then. */
  async function send(payload: ReplyPayload): Promise<boolean> {
    const sig = replySignature(payload);
    const offerFrom = teachFrom;
    const prev = store.get(threadId).attempt;
    const attempt = attemptFor(prev, sig, mintIdempotencyKey);
    update({ attempt, error: null, note: null, pending: true });
    try {
      const res = await reply.mutateAsync({ payload, idempotencyKey: attempt.key });
      const channel = channelOfThreadKey(threadId);
      const note = replySuccessNote(res, channel);
      const teach = payload.kind === "text" && offerFrom ? teachOfferFor({ thread: offerFrom, sentText: payload.text, duplicate: res.duplicate, key: attempt.key }) : null;
      update((cur) => ({ ...clearAfterSend(cur, sig), attempt: null, error: null, note, pending: false, ...(teach ? { teach } : {}) }));
      if (!note) toast.success(sentToast(channel));
      return true;
    } catch (e) {
      const copy = replyErrorCopy(e, payload.kind, threadId);
      update({
        error: copy,
        attempt: attemptAfterError(attempt, copy, prev),
        pending: false,
        ...(copy.closesWindow && endsAt ? { closedFor: endsAt } : {}),
      });
      if (copy.refetchTemplates) void templates.refetch();
      return false;
    }
  }

  const status_ = (
    <>
      {mem.error && (
        <div role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">
          <p className="font-medium text-warning-on-tint">{mem.error.title}</p>
          <p className="mt-0.5 text-foreground">{mem.error.detail}</p>
        </div>
      )}
      {mem.note && <p className="text-xs text-muted-foreground">{mem.note}</p>}
    </>
  );

  if (mode.kind === "text") {
    const payload: ReplyPayload = { kind: "text", text: mem.text };
    const textMax = replyTextMax(threadId);
    const problem = textProblem(mem.text, textMax);
    const confirm = needsResendConfirm(mem.attempt);
    const submit = (via: "button" | "keyboard") => {
      if (!maySend({ problem, pending: mem.pending, confirm, via })) return;
      void send(payload);
    };
    return (
      <div className="space-y-2 border-t p-3">
        {status_}
        <QuickReplyTextarea
          value={mem.text}
          onValueChange={(text) => update((cur) => ({ text, error: errorAfterEdit(cur.error, cur.attempt) }))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              submit("keyboard");
            }
          }}
          channel={savedReplyChannelFor(threadId)}
          placeholder={`Reply to ${(customerName ?? "").trim().split(/\s+/)[0] || "them"} on ${CHANNEL_LABEL[channelOfThreadKey(threadId)]}`}
          label="Reply to the shopper"
          maxChars={textMax}
          className="w-full rounded-md border bg-background p-2 text-sm"
        />
        <SuggestedReply
          threadId={threadId}
          onUse={(reply) => update((cur) => ({ text: reply, error: errorAfterEdit(cur.error, cur.attempt) }))}
          hasDraft={mem.text.trim().length > 0}
          disabled={mem.pending}
        />
        {/* Inbox rich messages: an image or PDF, a product card, a checkout link. Free-form, so only here, inside the 24-hour window. */}
        {/* WhatsApp's only: a Messenger or Instagram conversation (this composer serves them too) takes text replies, and the api refuses the rest. */}
        {threadId.startsWith("whatsapp:") && (
          <WaRichSend threadId={threadId} disabled={mem.pending} unknownSig={mem.attempt?.unknown ? mem.attempt.sig : null} onSend={send} />
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-micro text-muted-foreground">
            {/* ★SAVED REPLIES ARE FREE TEXT, SO THEY ARE OFFERED ONLY HERE, INSIDE THE 24-HOUR WINDOW: outside it the box is the template picker. */}
            <SavedReplyPicker
              channel={savedReplyChannelFor(threadId)}
              draft={mem.text}
              disabled={mem.pending}
              onInsert={(body) => {
                const r = insertSavedReply(store.get(threadId).text, body, textMax);
                if (!r.ok) return false;
                update((cur) => ({ text: r.text, error: errorAfterEdit(cur.error, cur.attempt) }));
                return true;
              }}
            />
            <span>{mem.text.trim().length > textMax ? problem : `${mem.text.trim().length}/${textMax}`}</span>
          </span>
          <Button size="sm" disabled={Boolean(problem) || mem.pending} data-agent-detail={mem.text.trim()} data-agent-confirm={`Sends this reply to ${confirmationName(customerName, displayName, threadId)}: "${mem.text.trim().length > 120 ? `${mem.text.trim().slice(0, 120)}…` : mem.text.trim()}"`} onClick={() => submit("button")}>
            {mem.pending ? "Sending…" : confirm ? "Send again anyway" : "Send"}
          </Button>
        </div>
      </div>
    );
  }

  // ── template mode: the window has closed ──
  const list = templates.data?.templates;
  const { sendable, unsendable } = pickableTemplates(list);
  const state = listFetchState(templates, sendable.length);
  const truncated = templateListTruncated(list);
  const picked = sendable.find((s) => s.template._id === mem.templateId) ?? null;
  const header = picked ? Array.from({ length: picked.headerCount }, (_, i) => mem.header[i] ?? "") : [];
  const body = picked ? Array.from({ length: picked.bodyCount }, (_, i) => mem.body[i] ?? "") : [];
  const preview = picked ? templatePreview(picked.template, header, body) : "";
  const valueProblem =
    [...header, ...body].map(templateValueProblem).find(Boolean) ?? (picked ? templateContentProblem(preview) : null);
  const payload: ReplyPayload | null = picked ? templatePayload(picked.template._id, header, body) : null;
  const confirm = needsResendConfirm(mem.attempt);

  return (
    <div className="space-y-2 border-t p-3">
      <p className="text-xs text-muted-foreground">{mode.reason}</p>
      {status_}
      {showsSkeleton(state) && <Skeleton className="h-9 w-full" />}
      {state === "paused" && (
        <p className="text-xs text-muted-foreground">Waiting for a connection — your templates will load when you&apos;re back online.</p>
      )}
      {state === "error" && (
        <p className="text-xs text-muted-foreground">
          Couldn&apos;t load your templates.{" "}
          <button className="underline underline-offset-2" onClick={() => void templates.refetch()}>
            Retry
          </button>
        </p>
      )}
      {state === "empty" && (
        <p className="text-xs text-muted-foreground">
          {unsendable > 0
            ? `None of your approved templates can be sent from the Inbox (${unsendable} use a media header, a personalised link, named values, too many values or a verification code). `
            : truncated
              ? `None of your ${STUDIO_LIST_CAP} most recently updated templates is approved. `
              : "You have no approved templates yet. "}
          <Link href="/dashboard/content/whatsapp/templates" className="underline underline-offset-2">
            Open Message templates
          </Link>
        </p>
      )}
      {sendable.length > 0 && (
        <>
          <TemplatePickerDialog
            templates={sendable.map((x) => x.template)}
            pickedId={picked ? picked.template._id : null}
            onPick={(v) => update((cur) => ({ templateId: v, header: [], body: [], error: errorAfterEdit(cur.error, cur.attempt), note: null }))}
          />
          {unsendable > 0 && (
            <p className="text-micro text-muted-foreground">
              {unsendable} approved template{unsendable === 1 ? "" : "s"} can&apos;t be sent from the Inbox and {unsendable === 1 ? "isn't" : "aren't"} listed.
            </p>
          )}
        </>
      )}
      {truncated && state !== "empty" && (
        <p className="text-micro text-muted-foreground">
          Only your {STUDIO_LIST_CAP} most recently updated templates are checked here; older approved ones may be missing.
        </p>
      )}
      {picked && (
        <div className="space-y-2">
          {picked.template.category === "MARKETING" && (
            <p className="text-micro text-muted-foreground">
              A marketing template is only sent to a shopper who agreed to marketing messages.
            </p>
          )}
          {header.map((v, i) => (
            <Input
              key={`h${i}`}
              value={v}
              aria-label={`Header value {{${i + 1}}}`}
              placeholder={`Header {{${i + 1}}}`}
              onChange={(e) => {
                const next = [...header];
                next[i] = e.target.value;
                update((cur) => ({ header: next, error: errorAfterEdit(cur.error, cur.attempt) }));
              }}
            />
          ))}
          {body.map((v, i) => (
            <Input
              key={`b${i}`}
              value={v}
              aria-label={`Body value {{${i + 1}}}`}
              placeholder={`Body {{${i + 1}}}`}
              onChange={(e) => {
                const next = [...body];
                next[i] = e.target.value;
                update((cur) => ({ body: next, error: errorAfterEdit(cur.error, cur.attempt) }));
              }}
            />
          ))}
          <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-2 text-xs">
            {preview}
          </p>
          <div className="flex items-center justify-between gap-2">
            <span className="text-micro text-muted-foreground">{valueProblem ?? ""}</span>
            <Button
              size="sm"
              disabled={Boolean(valueProblem) || mem.pending || !payload}
              data-agent-confirm={`Sends this template to ${confirmationName(customerName, displayName, threadId)}`}
              onClick={() => payload && void send(payload)}
            >
              {mem.pending ? "Sending…" : confirm ? "Send again anyway" : "Send template"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
