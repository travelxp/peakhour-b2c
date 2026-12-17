"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/inbox/sdk-button";
import { AutoOfferLine, NeedsLine, RequestLine, WhoLine, WindowLine } from "@/components/inbox/reply-line";
import { TeachAssistantCard } from "@/components/inbox/reply-clarity";
import { WaComposer, useComposerMemory, useWindowLine } from "@/components/inbox/wa-composer";
import { useWaHandoff, type WaThread } from "@/hooks/use-wa-conversations";
import { useDeskSettings, useSetWhatsappOrderOnly } from "@/hooks/use-inbox-desk";
import { canPauseAssistant } from "@/lib/inbox-desk";
import { actionError } from "@/lib/inbox-customer";
import { chooseReplyLine, needsWords, offerSnoozed, offersAutomaticAddress, snoozeOffer, whoHolds } from "@/lib/inbox-reply-line";
import { readOrderRequest } from "@/lib/order-request";
import { browserStorage, handoverAction } from "@/lib/inbox-view";
import { canReply, handOverNoteText, statusErrorMessage, takeOverOffered, type ComposerStore } from "@/lib/wa-inbox-reply";

/**
 * INBOX: the fixed bottom of a WhatsApp, Messenger or Instagram conversation: ONE line, then the reply box.
 *
 * The line is the most urgent of: an order request waiting (or one that did not go through), the offer to make address changes automatic, the offer to
 * save an answer, the reply time running out, and who is replying (with Take over or Hand back). What each says and when is `lib/inbox-reply-line.ts`'s.
 * ★KEYED BY THE THREAD by the caller, so a draft, an offer or a question never follows the person to another customer.
 */
export function ReplyArea({
  threadId,
  thread,
  role,
  store,
  channel,
  businessId,
  currentUserId,
  memberName,
  numberState,
  assistantReplies,
  customerName,
  replyInFlight,
  onHandBack,
  handBackPending,
}: {
  threadId: string;
  thread: WaThread;
  role: string | null;
  store: ComposerStore;
  channel: string;
  businessId: string | null;
  currentUserId: string | null;
  memberName: (userId: string) => string | null;
  numberState: "current" | "old" | "unknown";
  assistantReplies: boolean;
  customerName?: string | null;
  replyInFlight: boolean;
  onHandBack: () => void;
  handBackPending: boolean;
}) {
  const mem = useComposerMemory(store, threadId);
  const windowLeft = useWindowLine(store, threadId, thread.replyWindowEndsAt);
  const settings = useDeskSettings();
  const setOrderOnly = useSetWhatsappOrderOnly();
  const handoff = useWaHandoff();
  const [autoOffer, setAutoOffer] = useState(false);
  const request = readOrderRequest(thread.orderRequest);
  const holds = whoHolds(thread, currentUserId);
  const mayReply = canReply(role) && numberState !== "old";
  const showTakeOver = takeOverOffered({ status: thread.status, channel, role, numberState, assistantReplies });
  const returnToAi = handoverAction(thread.status);
  const note = handOverNoteText(thread);

  const whoAction =
    holds.who === "ai"
      ? showTakeOver
        ? {
            label: "Take over",
            pending: handoff.isPending,
            disabled: replyInFlight,
            confirm: "Takes this conversation over, so the assistant stays silent on it until someone hands it back.",
            onClick: () =>
              handoff.mutate(threadId, {
                onSuccess: () => toast.success("You took over."),
                onError: (e) => toast.error(statusErrorMessage(e, "take over")),
              }),
          }
        : null
      : returnToAi && mayReply
        ? { label: "Hand back", pending: handBackPending, disabled: handBackPending || replyInFlight, confirm: "Hands this conversation back to the assistant.", onClick: onHandBack }
        : null;

  // the assistant is only said to be replying when the settings say it does; before that the line is silent about it
  const sayWho = holds.who !== "ai" || showTakeOver;
  const kind = chooseReplyLine({
    request: request ? request.state : null,
    autoOffer,
    teach: Boolean(mem.teach),
    windowRunningOut: Boolean(windowLeft) && mayReply,
    who: holds.who,
  });

  function decided(done: Parameters<React.ComponentProps<typeof RequestLine>["onDecided"]>[0]) {
    const on = settings.data?.whatsappOrderOnly?.autoAddressChanges;
    if (
      offersAutomaticAddress({
        kind: done.request.kind,
        channel: done.request.channel,
        decision: done.decision,
        admin: canPauseAssistant(role),
        settingOn: typeof on === "boolean" ? on : null,
        snoozed: offerSnoozed(browserStorage(), businessId, Date.now()),
      })
    )
      setAutoOffer(true);
  }

  function turnOn() {
    setOrderOnly.mutate(
      { autoAddressChanges: true },
      {
        onSuccess: () => {
          setAutoOffer(false);
          toast.success("On. Change this in Settings › Autonomy.", {
            action: {
              label: "Undo",
              onClick: () => setOrderOnly.mutate({ autoAddressChanges: false }, { onError: (e) => toast.error(actionError(e, "Turning it back off")) }),
            },
          });
        },
        onError: (e) => toast.error(actionError(e, "Turning on automatic address changes")),
      },
    );
  }

  let line: React.ReactNode = null;
  if (kind === "request" || kind === "request_failed" || kind === "request_unknown") {
    line = request ? <RequestLine key={`or-${request.id}-${request.state}`} threadId={threadId} request={request} onDecided={decided} /> : null;
  } else if (kind === "auto_offer") {
    line = (
      <AutoOfferLine
        pending={setOrderOnly.isPending}
        onTurnOn={turnOn}
        onNotNow={() => {
          snoozeOffer(browserStorage(), businessId, Date.now());
          setAutoOffer(false);
        }}
      />
    );
  } else if (kind === "teach" && mem.teach) {
    line = <TeachAssistantCard key={mem.teach.key} threadId={threadId} store={store} offer={mem.teach} />;
  } else if (mayReply && kind === "window" && windowLeft) {
    line = (
      <WindowLine
        by={windowLeft.by}
        left={windowLeft.left}
        action={
          whoAction && (
            <Button size="xs" variant="outline" disabled={whoAction.disabled || whoAction.pending} data-agent-confirm={whoAction.confirm} onClick={whoAction.onClick}>
              {whoAction.pending ? "…" : whoAction.label}
            </Button>
          )
        }
      />
    );
  } else if (mayReply && sayWho) {
    line = <WhoLine who={holds.who} needs={needsWords(note)} person={holds.who === "me" && !holds.mine ? (memberName(holds.by ?? "") ?? "A teammate") : null} action={whoAction} note={note} />;
  }
  // ★WHAT THE SHOPPER NEEDS STAYS IN VIEW while a person holds the chat and another line (a request, the countdown, an offer) has the slot
  const needsAlone = Boolean(note) && holds.who !== "ai" && mayReply && !(kind === "team" || kind === "me");

  return (
    <div className="sticky bottom-0 bg-background" data-testid="reply-area">
      {line}
      {needsAlone && <NeedsLine needs={needsWords(note)} />}
      <WaComposer
        key={threadId}
        threadId={threadId}
        status={thread.status}
        role={role}
        endsAt={thread.replyWindowEndsAt}
        store={store}
        customerName={customerName}
        numberState={numberState}
        {...(channel === "whatsapp" ? { teachFrom: thread } : {})}
      />
    </div>
  );
}
