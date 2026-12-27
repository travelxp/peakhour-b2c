"use client";

import { Suspense, lazy, memo, useState, useSyncExternalStore } from "react";
import type { UIMessage } from "ai";
import { AlertCircle, Check, Copy, ExternalLink, Loader2, RotateCcw, Search, ThumbsDown, ThumbsUp } from "lucide-react";
import { AskButton } from "@/components/ask/ask-ui";
import { cn } from "@/lib/utils";
import { AskText } from "@/components/ask/ask-markdown-lazy";
import { LazyBoundary } from "@/components/ask/lazy-boundary";
import Link from "next/link";
import { ActionCardView } from "@/components/ask/action-card";
import { SwitchBusinessCardView, switchCardsFrom } from "@/components/ask/switch-business-card";
import { readOutput, toolNameOf, type AskSource } from "@/lib/api/ask";
import { ASK_ACTIONS_SHOWN, type AskActionLink } from "@/lib/ask-action-links";
import { UI_TOOL, readUiParts, type AnswerMeta, type KeyedPart } from "@/lib/api/ask-parts";
import { FOLLOWUPS_TOOL, toolChipLabel } from "@/lib/ask-tool-label";

/** The interactive answer parts (K11) load only when a message has one, so a plain answer pays nothing for them. */
const AnswerParts = lazy(async () => ({ default: (await import("@/components/ask/answer-parts")).AnswerParts }));

/** The Presence change cards (and the presence code behind them) load only when a message has one, so a plain answer pays nothing for them. */
const makeLazyCards = () => lazy(async () => ({ default: (await import("@/components/ask/listing-change-card")).ListingChangeCards }));

/** The cards carry Approve, so a failed load offers "Try again" (with a fresh lazy: a failed one stays failed). A message drawn later starts fresh too. */
// One lazy for every message, so once the code is in, a message drawn later (a thread switch) shows its card on its first commit with no skeleton.
// Only "Try again" replaces it (a failed lazy stays failed).
let SharedCards = makeLazyCards();
let cardsVersion = 0;
const cardsListeners = new Set<() => void>();
const subscribeCards = (l: () => void) => {
  cardsListeners.add(l);
  return () => cardsListeners.delete(l);
};
function replaceCards() {
  SharedCards = makeLazyCards();
  cardsVersion++;
  for (const l of cardsListeners) l();
}

function LazyCards({ outputs }: { outputs: readonly unknown[] }) {
  const version = useSyncExternalStore(subscribeCards, () => cardsVersion, () => 0);
  const Cards = SharedCards;
  return (
    <LazyBoundary
      resetKey={version}
      fallback={(retry) => (
        <p className="flex items-center gap-2 px-1 text-micro text-muted-foreground">
          Could not load this card.
          <AskButton
            size="xs"
            onClick={() => {
              replaceCards();
              retry();
            }}
          >
            Try again
          </AskButton>
        </p>
      )}
    >
      {/* Room is kept for the card, so the answer below it does not jump down when it lands. */}
      <Suspense fallback={<div aria-hidden className="h-24 w-full max-w-[92%] animate-pulse rounded-lg bg-muted" />}>
        <Cards outputs={outputs} />
      </Suspense>
    </LazyBoundary>
  );
}

/** The Presence engine's tools that return change cards (PE-09). */
const CARD_TOOLS = new Set(["propose_listing_change", "presence_waiting"]);

export interface AskPart {
  type: string;
  text?: string;
  toolName?: string;
  toolCallId?: string;
  state?: string;
  output?: unknown;
}

export type Feedback = "up" | "down";

const EMPTY_ANSWERED: ReadonlyMap<string, string> = new Map();

export function isToolPart(p: AskPart): boolean {
  return p.type.startsWith("tool-") || p.type === "dynamic-tool";
}

/** The plain text of an answer, for Copy. */
export function messageText(message: UIMessage): string {
  return ((message.parts ?? []) as AskPart[])
    .filter((p) => p.type === "text" && p.text)
    .map((p) => p.text)
    .join("\n\n");
}

/** The sources named by a message's tool outputs, one per link. */
export function sourcesOf(parts: AskPart[]): Array<AskSource & { asOf: string | null; window: string | null }> {
  const seen = new Map<string, AskSource & { asOf: string | null; window: string | null }>();
  for (const p of parts) {
    if (!isToolPart(p) || p.state !== "output-available") continue;
    const o = readOutput(p.output);
    if (o.type === "answer" && o.source && !seen.has(o.source.href)) seen.set(o.source.href, { ...o.source, asOf: o.asOf, window: o.window });
  }
  return [...seen.values()];
}

/** The action buttons of the message: every tool output's own, one per link, at most `ASK_ACTIONS_SHOWN`. Each was checked against the allowlist when the output was read. */
export function actionsOf(parts: AskPart[]): AskActionLink[] {
  const seen = new Map<string, AskActionLink>();
  for (const p of parts) {
    if (!isToolPart(p) || p.state !== "output-available") continue;
    const o = readOutput(p.output);
    if (o.type === "answer") for (const a of o.actions) if (!seen.has(a.href)) seen.set(a.href, a);
  }
  return [...seen.values()].slice(0, ASK_ACTIONS_SHOWN);
}

/** Buttons under the answer that open the page on the record the answer is about. They navigate inside the app (the docked panel stays open) and change nothing. */
export function ActionButtons({ actions }: { actions: AskActionLink[] }) {
  if (actions.length === 0) return null;
  // Two buttons with one label are told apart by the record they are about.
  const named = new Set(actions.map((a) => a.about).filter(Boolean)).size > 1;
  return (
    <ul data-slot="ask-action-buttons" aria-label="Actions" className="flex max-w-[92%] flex-wrap items-center gap-1.5 px-1">
      {actions.map((a) => (
        <li key={a.href}>
          <AskButton size="sm" variant="primary" aria-label={a.about ? `${a.label}: ${a.about}` : a.label} title={a.about ?? undefined} render={<Link href={a.href} />}>
            {a.label}
            {named && a.about ? <span className="ml-1 max-w-40 truncate font-normal opacity-75">· {a.about}</span> : null}
          </AskButton>
        </li>
      ))}
    </ul>
  );
}

/** The follow-up questions of the message, from its `followups` tool output. At most 3, no repeats. */
export function followupsOf(parts: AskPart[]): string[] {
  const out: string[] = [];
  for (const p of parts) {
    if (!isToolPart(p) || p.state !== "output-available") continue;
    const o = readOutput(p.output);
    if (o.type === "followups") for (const q of o.questions) if (!out.includes(q)) out.push(q);
  }
  return out.slice(0, 3);
}

/** A tool call as a status chip: running, done, could not read, or not available. */
export function ToolChip({ label, state }: { label: string; state: "running" | "done" | "error" | "na" }) {
  return (
    <div data-slot="tool-chip" data-state={state} className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground">
      {state === "running" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : state === "done" ? <Check className="size-3 text-success" aria-hidden /> : <AlertCircle className="size-3 text-warning-on-tint" aria-hidden />}
      <Search className="size-3 opacity-60" aria-hidden />
      <span>{state === "error" ? `Could not read: ${label}` : state === "na" ? `${label}: not available` : label}</span>
    </div>
  );
}

/** `live`: this message is still streaming. A read with no result in a message that is no longer streaming never finished (a failed or reloaded turn): it is shown as not read, not as a spinner that never ends. */
function chipState(p: AskPart, live: boolean): "running" | "done" | "error" | "na" {
  if (p.state === "output-error") return "error";
  if (p.state !== "output-available") return live ? "running" : "error";
  return readOutput(p.output).type === "notAvailable" ? "na" : "done";
}

export function NotAvailableNote({ label, reason, connectHref }: { label: string | null; reason: string; connectHref: string | null }) {
  return (
    <div data-slot="not-available" className="flex w-full max-w-[85%] flex-col gap-1 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning-on-tint">
      <b>{label ? `${label}: not available` : "Not available"}</b>
      <span>{reason}</span>
      {connectHref && (
        <a href={connectHref} className="font-medium underline underline-offset-2">
          Connect it
        </a>
      )}
    </div>
  );
}

function MessageViewImpl({
  message,
  isLast,
  busy,
  threadBusy = busy,
  stopped,
  feedback,
  onFeedback,
  onRetry,
  onAsk,
  ordinal = 1,
  labels,
  confirmedCards,
  onCardConfirmed,
  answered,
  answeredBy,
  onAnswer,
  onPartAnswered,
}: {
  message: UIMessage;
  isLast: boolean;
  busy: boolean;
  /** True while ANY reply streams (not only this message's): no answer part may submit then. */
  threadBusy?: boolean;
  stopped?: boolean;
  feedback?: Feedback | null;
  onFeedback?: (messageId: string, value: Feedback) => void;
  onRetry?: () => void;
  onAsk?: (question: string) => void;
  /** The answer's place in the thread: it makes each answer's buttons ("Copy answer 3") unique for people using a screen reader and for agents. */
  ordinal?: number;
  /** The api's chip words by tool name (`useAskLabels`), for a chip whose tool has not finished. */
  labels?: Record<string, string> | null;
  /** toolCallIds of cards already confirmed (the api's list and this session's): they show Done and never re-arm. */
  confirmedCards?: ReadonlySet<string>;
  onCardConfirmed?: (toolCallId: string) => void;
  /** Answer-part keys already answered in this thread, each with the person's reply in words: such a part is read-only. */
  answered?: ReadonlyMap<string, string>;
  /** Who answered each part and when ("Picked by Tara"), by part key. */
  answeredBy?: ReadonlyMap<string, { by: string; at: string }>;
  /** A choice or form was submitted: the reply goes to the thread as the next message. */
  onAnswer?: (text: string, meta: AnswerMeta, key: string) => void;
  /** A part was answered with no message (a saved setting): the thread remembers it. */
  onPartAnswered?: (key: string) => void;
}) {
  const isUser = message.role === "user";
  const parts = (message.parts ?? []) as AskPart[];
  const textParts = parts.filter((p) => p.type === "text" && p.text);
  const toolParts = parts.filter(isToolPart);
  const done = toolParts.filter((p) => p.state === "output-available");
  const [copied, setCopied] = useState(false);

  const outputs = done.map((p) => readOutput(p.output));
  const cardOutputs = done.filter((p) => CARD_TOOLS.has(toolNameOf(p))).map((p) => p.output);
  const actionCards = done.flatMap((p, i) => {
    const o = outputs[i];
    const id = p.toolCallId ?? `${i}`;
    if (o.type === "action_card") return [{ card: o.card, id: p.toolCallId ?? `${o.card.confirm.route}:${i}` }];
    // A helper's envelope may carry cards of its own: the first is keyed by the tool call id, the n-th by `<id>.<n>` (the api's key for it).
    return o.type === "answer" ? o.cards.map((card) => ({ card, id: card.index ? `${id}.${card.index}` : id })) : [];
  });
  const notAvailable = done.flatMap((p, i) => {
    const o = outputs[i];
    return o.type === "notAvailable" ? [{ n: o, id: p.toolCallId ?? `na:${i}` }] : [];
  });
  const answerParts: KeyedPart[] = isUser ? [] : done.flatMap((p) => (toolNameOf(p) === UI_TOOL ? readUiParts(p.toolCallId, p.output) : []));
  const sources = sourcesOf(parts);
  const actions = isUser ? [] : actionsOf(parts);
  const followups = isLast && !busy ? followupsOf(parts) : [];
  const text = messageText(message);
  const finished = !isUser && textParts.length > 0 && !(isLast && busy);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div data-slot="ask-message" data-role={message.role} className={cn("flex flex-col gap-1.5", isUser ? "items-end" : "items-start")}>
      {!isUser && toolParts.some((p) => toolNameOf(p) !== FOLLOWUPS_TOOL && toolNameOf(p) !== UI_TOOL) && (
        <div className="flex flex-wrap gap-1.5">
          {toolParts
            .filter((p) => toolNameOf(p) !== FOLLOWUPS_TOOL && toolNameOf(p) !== UI_TOOL && readOutput(p.output).type !== "action_card")
            .map((p, i) => (
              <ToolChip key={p.toolCallId ?? `chip:${i}`} label={toolChipLabel(toolNameOf(p), p.output, labels)} state={chipState(p, busy)} />
            ))}
        </div>
      )}
      {!isUser && notAvailable.map(({ n, id }) => <NotAvailableNote key={id} label={n.label} reason={n.reason} connectHref={n.connectHref} />)}
      {/* Listing change cards (PE-09): built by the api from the stored change, with Approve. One per change, however many tool calls name it. */}
      {!isUser && cardOutputs.length > 0 && <LazyCards outputs={cardOutputs} />}
      {!isUser && switchCardsFrom(done.map((p) => p.output)).map((c) => <SwitchBusinessCardView key={c.businessId} card={c} />)}
      {!isUser && actionCards.map(({ card, id }) => <ActionCardView key={id} card={card} confirmed={confirmedCards?.has(id) ?? false} onConfirmed={() => onCardConfirmed?.(id)} />)}
      {textParts.map((p, i) =>
        isUser ? (
          <div key={i} className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm leading-relaxed text-primary-foreground">
            {p.text}
          </div>
        ) : (
          <AskText key={i} text={p.text ?? ""} className="max-w-[92%] rounded-2xl rounded-bl-md bg-muted px-3.5 py-2 text-sm leading-relaxed" />
        ),
      )}
      {!isUser && textParts.length > 0 && actions.length > 0 && <ActionButtons actions={actions} />}
      {answerParts.length > 0 && onAnswer && (
        <Suspense fallback={<div aria-hidden className="h-24 w-full max-w-[92%] animate-pulse rounded-lg bg-muted" />}>
          <AnswerParts parts={answerParts} answered={answered ?? EMPTY_ANSWERED} {...(answeredBy ? { answeredBy } : {})} env={{ ordinal, busy: threadBusy, onSend: onAnswer, onAnswered: (key) => onPartAnswered?.(key) }} />
        </Suspense>
      )}
      {!isUser && stopped && isLast && (
        <span data-slot="stopped" className="px-1 text-micro text-muted-foreground">
          Stopped. You can ask it again or ask something else.
        </span>
      )}
      {!isUser && finished && sources.length > 0 && (
        <ul data-slot="ask-sources" aria-label="Sources" className="flex flex-wrap items-center gap-1.5 px-1">
          {sources.map((s) => (
            <li key={s.href}>
              <AskButton
                size="xs"
                className="bg-card font-medium"
                render={<a href={s.href} target={s.href.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer" title={[s.window, s.asOf ? `as of ${s.asOf}` : null].filter(Boolean).join(" · ") || undefined} />}
              >
                <ExternalLink className="size-3" aria-hidden />
                Open {s.label}
              </AskButton>
            </li>
          ))}
        </ul>
      )}
      {!isUser && finished && (
        <div data-slot="ask-actions" className="flex items-center gap-0.5 px-0.5">
          <AskButton variant="ghost" size="icon-sm" onClick={copy} aria-label={copied ? `Copied answer ${ordinal}` : `Copy answer ${ordinal}`} title="Copy">
            {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          </AskButton>
          {onFeedback && (
            <>
              <AskButton variant="ghost" size="icon-sm" className={cn(feedback === "up" && "text-success")} aria-pressed={feedback === "up"} aria-label={`Good answer ${ordinal}`} title="Good answer" onClick={() => onFeedback(message.id, "up")}>
                <ThumbsUp className="size-3.5" aria-hidden />
              </AskButton>
              <AskButton variant="ghost" size="icon-sm" className={cn(feedback === "down" && "text-destructive")} aria-pressed={feedback === "down"} aria-label={`Bad answer ${ordinal}`} title="Bad answer" onClick={() => onFeedback(message.id, "down")}>
                <ThumbsDown className="size-3.5" aria-hidden />
              </AskButton>
            </>
          )}
          {isLast && onRetry && (
            <AskButton variant="ghost" size="xs" onClick={onRetry}>
              <RotateCcw className="size-3" aria-hidden /> Regenerate answer
            </AskButton>
          )}
        </div>
      )}
      {followups.length > 0 && onAsk && (
        <div data-slot="ask-followups" className="flex flex-wrap gap-1.5">
          {followups.map((q) => (
            <AskButton key={q} size="xs" className="h-auto rounded-full px-3 py-1 text-left text-xs font-normal whitespace-normal" onClick={() => onAsk(q)}>
              {q}
            </AskButton>
          ))}
        </div>
      )}
    </div>
  );
}

/** Memoised: while the last answer streams, the earlier messages keep the same props and are not drawn again. */
export const MessageView = memo(MessageViewImpl);
