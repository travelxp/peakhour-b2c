"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleAlert, CircleHelp, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { LOOK_LIMITS } from "@/components/support-look/words";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCreateSupportTicket, useSupportSummary } from "@/hooks/use-support";
import { captureFeedbackContext } from "@/hooks/use-feedback-context";
import { ApiError } from "@/lib/api";
import { supportApi, type Blocking, type CreatedTicket, type MatchResult, type TicketContext } from "@/lib/api/support";
import { lastFailedRequest } from "@/lib/last-error";
import type { RaiseRequest } from "@/lib/dashboard-events";
import { aboutText } from "@/lib/support/about";
import {
  ACCEPT,
  applyRemoved,
  browserLabel,
  clearDraft,
  draftScope,
  KIND_COPY,
  lastErrorLine,
  loadDraft,
  MATCH_DEBOUNCE_MS,
  MATCH_MIN_CHARS,
  MAX_FILES,
  MAX_TEXT,
  maskEmail,
  resolveLastError,
  saveDraft,
  type ContextRow,
  type RaiseKind,
} from "@/lib/support/raise";
import { ticketLabel } from "@/lib/support/words";
import { useAuth } from "@/providers/auth-provider";
import { imagesFromClipboard, useTicketFiles } from "./use-ticket-files";
import { TicketFileList } from "./ticket-files";

export interface RaiseDialogRequest extends RaiseRequest {
  /** Changes on every open, so the dialog starts over each time it is asked. */
  n: number;
}

type Step = 1 | 2 | 3;

const KIND_CHOICES: ReadonlyArray<{ kind: RaiseKind; title: string; text: string; Icon: typeof CircleAlert; tone: string }> = [
  { kind: "bug", title: "Something isn't working", text: "Report a problem. We see the page you're on.", Icon: CircleAlert, tone: "bg-destructive/12 text-destructive-on-tint" },
  { kind: "question", title: "Ask a question", text: "Peakhour answers at once, free. Our team if it can't.", Icon: CircleHelp, tone: "bg-state-info/12 text-state-info-on-tint" },
  { kind: "idea", title: "Suggest an improvement", text: "Something new, or something that could work better.", Icon: Sparkles, tone: "bg-brand-soft text-brand-ink" },
];

/**
 * Raise a ticket: three kinds, one box to type in, files, what is sent with it, and a free answer or a known problem when one fits.
 * Opened by openFeedback() from the header Help button, the Support page, empty states and every "Report this". It is loaded the
 * first time one of those is pressed, never in the first paint. The draft lives in sessionStorage until the ticket is sent.
 */
/** A question's answer is a bonus: give up on it after this long. */
const LOOKUP_TIMEOUT_MS = 10_000;

export default function RaiseTicketDialog({ request }: { request: RaiseDialogRequest }) {
  const pathname = usePathname() ?? "";
  const { user, business, orgs, org } = useAuth();
  const role = orgs.find((o) => o._id === org?._id)?.role ?? undefined;
  const create = useCreateSupportTicket();
  const summary = useSupportSummary();
  const filesState = useTicketFiles();

  const [open, setOpen] = useState(true);
  const [step, setStep] = useState<Step>(1);
  const [kind, setKind] = useState<RaiseKind>("bug");
  const [text, setText] = useState("");
  const [blocking, setBlocking] = useState<Blocking>("no");
  const [removed, setRemoved] = useState<ReadonlySet<ContextRow["id"]>>(new Set());
  const [match, setMatch] = useState<{ text: string; result: MatchResult } | null>(null);
  const [answerHidden, setAnswerHidden] = useState(false);
  /** A question's free answer is being fetched (after Continue): the "Peakhour is looking…" line. */
  const [looking, setLooking] = useState(false);
  /** The question text Peakhour was last asked about (once, when the person moves on from the question; never while they type). */
  const [asked, setAsked] = useState("");
  const [knownHidden, setKnownHidden] = useState(false);
  /** "Let Peakhour support look" (owners and admins). ★Never ticked for them, and never kept in a draft. */
  const [letLook, setLetLook] = useState(false);
  const mayLetLook = role === "owner" || role === "admin";
  const [done, setDone] = useState<{ created: CreatedTicket; added?: string } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  /** The daily ticket limit: waiting will not help, so no Try again; the way on is to reply on an open ticket. */
  const [limited, setLimited] = useState(false);
  const [ctx, setCtx] = useState(() => captureFeedbackContext(pathname));
  const lastMatched = useRef("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const scope = draftScope(user?._id, business?._id);
  /** A dialog opened by Report this starts blank and keeps no draft: the stored problem draft is for a plain open. */
  const fromError = useRef(false);
  const kindRef = useRef(kind);
  useEffect(() => {
    kindRef.current = kind;
  }, [kind]);

  /** The look-up in flight: its id (a reply for any other id is stale) and its controller (aborted on cancel and after LOOKUP_TIMEOUT_MS). */
  const lookRef = useRef<{ id: number; text: string; ctrl: AbortController; timer: ReturnType<typeof setTimeout> } | null>(null);
  const lookSeq = useRef(0);
  /** Cancels the look-up in flight, if any: its reply is ignored and the looking line goes. */
  const cancelLook = useCallback(() => {
    const cur = lookRef.current;
    if (cur) {
      clearTimeout(cur.timer);
      cur.ctrl.abort();
      lookRef.current = null;
      // a dropped look-up never answered: Continue comes back for this text
      setAsked("");
    }
    setLooking(false);
  }, []);
  useEffect(() => cancelLook, [cancelLook]);

  // Each ask starts the dialog again: the kind it names, or the saved draft, or the first step.
  useEffect(() => {
    const wanted = request.error ? "bug" : request.kind;
    // An explicit kind (or Report this) reads only that kind's draft; the other kinds' unsent drafts are left alone.
    fromError.current = !!request.error;
    const draft = request.error ? null : loadDraft(wanted, scope);
    setOpen(true);
    setDone(null);
    setSendError(null);
    setRemoved(new Set());
    setMatch(null);
    cancelLook();
    setAsked("");
    setAnswerHidden(false);
    setKnownHidden(false);
    setLetLook(false);
    lastMatched.current = "";
    setCtx(captureFeedbackContext(pathname));
    // Files stay with their draft: closing and reopening the same problem keeps them; a different kind, or no draft, starts clean.
    if (!draft || (wanted ?? draft.kind) !== kindRef.current) filesState.clear();
    if (wanted) {
      setKind(wanted);
      setStep(2);
      const same = draft && draft.kind === wanted;
      // An unsent draft of this kind wins over the link's line. The line is not saved until the person types.
      setText(same ? draft.text : aboutText(request.about));
      setBlocking(same ? draft.blocking : "no");
    } else if (draft) {
      setKind(draft.kind);
      setText(draft.text);
      setBlocking(draft.blocking);
      setStep(2);
    } else {
      setKind("bug");
      setText("");
      setBlocking("no");
      setStep(1);
    }
    // Only a new request restarts the dialog; the path and the hook handles are read as they are at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.n]);

  // A draft is written only when the person types, never because the dialog opened or a kind was picked.
  const edit = (nextText: string, nextBlocking: Blocking) => {
    // the text changed: a look-up for the old words is dropped (its reply would be for text that is no longer there)
    if (lookRef.current && lookRef.current.text !== nextText.trim()) cancelLook();
    setText(nextText);
    setBlocking(nextBlocking);
    if (!fromError.current) saveDraft({ kind, text: nextText, blocking: nextBlocking }, scope);
  };

  useEffect(() => {
    if (step === 3) headingRef.current?.focus();
  }, [step]);

  // A known problem (bug): the look-up reads titles only, no model, so it runs by itself 600 ms after typing stops. A question's answer is a model call: it is NOT asked while the
  // person types, only once when they move on (Continue, below).
  useEffect(() => {
    if (step !== 2 || kind !== "bug") return;
    const t = text.trim();
    if (t.length < MATCH_MIN_CHARS || t === lastMatched.current) return;
    let stale = false;
    const timer = setTimeout(() => {
      lastMatched.current = t;
      supportApi
        .match({ category: KIND_COPY[kind].category, description: t, module: ctx.module })
        .then((result) => {
          if (stale) return;
          setMatch({ text: t, result });
          setKnownHidden(false);
        })
        .catch(() => {
          if (!stale) setMatch(null);
        });
    }, MATCH_DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [step, kind, text, ctx.module]);

  /** Peakhour's free answer to the question, asked once for this text. It never blocks sending: Send stays on, and sends at once, while it runs. */
  const lookUp = (t: string) => {
    // already being asked for these words (a double click that beat the re-render): ask once
    if (lookRef.current?.text === t) return;
    cancelLook();
    const id = ++lookSeq.current;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), LOOKUP_TIMEOUT_MS);
    lookRef.current = { id, text: t, ctrl, timer };
    setAsked(t);
    setLooking(true);
    const settle = () => {
      if (lookRef.current?.id !== id) return false; // cancelled, or a newer look-up has taken over: this reply is stale
      clearTimeout(timer);
      lookRef.current = null;
      setLooking(false);
      return true;
    };
    supportApi
      .match({ category: KIND_COPY.question.category, description: t, module: ctx.module }, ctrl.signal)
      .then((result) => {
        if (!settle()) return;
        setMatch({ text: t, result });
        setAnswerHidden(false);
      })
      .catch(() => {
        if (!settle()) return;
        // a failed look-up leaves `asked` unset so Continue tries again
        setAsked("");
        setMatch(null);
      });
  };

  const lastError = useMemo(
    () => (kind === "bug" ? resolveLastError(request.error, lastFailedRequest()) : undefined),
    // the ring is read when the dialog opens or the kind changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, request.n, request.error],
  );

  const rows = useMemo<ContextRow[]>(() => {
    const out: ContextRow[] = [];
    if (ctx.pageLabel || ctx.url) out.push({ id: "page", label: "Page", value: ctx.pageLabel ?? ctx.url, keys: ["url", "pageLabel"] });
    if (business?.name) out.push({ id: "business", label: "Business", value: business.name, keys: [] });
    if (user) out.push({ id: "you", label: "You", value: [user.name || user.email, role].filter(Boolean).join(" · "), keys: [] });
    if (lastError) out.push({ id: "error", label: "Last error", value: lastErrorLine(lastError), keys: ["lastError"], bugOnly: true });
    if (ctx.entityId) out.push({ id: "item", label: "Item open", value: `${ctx.entityType ?? "Item"} · ${ctx.entityId.slice(-6)}`, keys: ["entityType", "entityId"] });
    out.push({
      id: "device",
      label: "Device",
      value: [browserLabel(ctx.userAgent), ctx.viewport.replace("x", "×"), ctx.timeZone].filter(Boolean).join(" · "),
      keys: ["userAgent", "viewport", "timeZone", "appVersion"],
    });
    return out;
  }, [ctx, business?.name, user, role, lastError]);

  const sentCount = rows.filter((r) => !removed.has(r.id)).length;
  const copy = KIND_COPY[kind];
  const trimmed = text.trim();
  /** An answer was put in front of the person for THIS text (even if they then chose to send it to the team anyway). */
  const answerWasShown = kind === "question" && !!match?.result.answer && match.text === trimmed;
  const wantsFiles = kind !== "question";

  const toggleRow = (id: ContextRow["id"]) =>
    setRemoved((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const buildBody = useCallback(
    (joinKnownIssueId?: string) => {
      const base: TicketContext = {
        url: ctx.url,
        pageLabel: ctx.pageLabel,
        module: ctx.module,
        entityType: ctx.entityType,
        entityId: ctx.entityId,
        userAgent: ctx.userAgent,
        viewport: ctx.viewport,
        timeZone: ctx.timeZone,
        role,
        appVersion: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
        ...(lastError ? { lastError } : {}),
      };
      const context = applyRemoved(base, removed, rows);
      for (const k of Object.keys(context) as Array<keyof TicketContext>) if (context[k] === undefined) delete context[k];
      return {
        category: copy.category,
        description: trimmed,
        context,
        ...(kind === "bug" ? { blocking } : {}),
        ...(wantsFiles && filesState.readyIds.length ? { attachmentIds: filesState.readyIds } : {}),
        ...(joinKnownIssueId ? { joinKnownIssueId } : {}),
        // the team reads the question knowing Peakhour's answer was put in front of the person first
        ...(answerWasShown ? { answerShown: true } : {}),
        ...(mayLetLook && letLook ? { letSupportLook: true as const } : {}),
      };
    },
    [ctx, role, lastError, removed, rows, copy.category, trimmed, kind, blocking, wantsFiles, filesState.readyIds, answerWasShown, mayLetLook, letLook],
  );

  const send = (joinKnownIssueId?: string, addedTitle?: string) => {
    cancelLook();
    setSendError(null);
    setLimited(false);
    create.mutate(buildBody(joinKnownIssueId), {
      onSuccess: (created) => {
        if (!fromError.current) clearDraft(kind, scope);
        filesState.clear();
        setDone({ created, added: addedTitle });
        setStep(3);
      },
      onError: (e) => {
        if (e instanceof ApiError && (e.code === "TOO_MANY_TICKETS" || e.status === 429)) {
          setLimited(true);
          setSendError(e.message || "You've raised a lot of tickets today. Try again tomorrow, or reply on an open ticket.");
          return;
        }
        setSendError(e instanceof ApiError && e.status === 403 ? "You can't raise tickets with this sign-in. Sign in again and try again." : "Couldn't send your ticket. What you wrote and your files are still here.");
      },
    });
  };

  const close = () => setOpen(false);
  const pickKind = (k: RaiseKind) => {
    cancelLook();
    if (k !== kind) {
      filesState.clear();
      const saved = loadDraft(k, scope);
      setText(saved?.text ?? "");
      setBlocking(saved?.blocking ?? "no");
      lastMatched.current = "";
      setAsked("");
      setMatch(null);
    }
    setKind(k);
    setStep(2);
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (step !== 2 || !wantsFiles) return;
    const images = imagesFromClipboard(e.clipboardData);
    if (images.length === 0) return;
    if (!e.clipboardData.getData("text/plain")) e.preventDefault();
    void filesState.add(images);
  };

  const showAnswer = answerWasShown && !answerHidden;
  const showKnown = kind === "bug" && match?.result.knownIssue && !knownHidden && match.text === trimmed;
  const waiting = filesState.busy;
  const canSend = trimmed.length > 0 && !waiting && filesState.failed === 0 && !create.isPending;
  /** A question long enough to be worth an answer, not yet looked up: the button says Continue and the answer is fetched once. */
  const needsLook = kind === "question" && trimmed.length >= MATCH_MIN_CHARS && asked !== trimmed;
  const title = step === 1 ? "How can we help?" : step === 3 ? "Thanks" : copy.title;
  const email = maskEmail(user?.email);
  const openCount = summary.data?.open;
  const waitingOnYou = summary.data?.waitingOnYou ?? 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] gap-3.5 overflow-y-auto p-4 sm:max-w-[620px] sm:p-5" onPaste={onPaste}>
        <DialogTitle ref={headingRef} tabIndex={-1} className="font-display text-lg outline-none">
          {title}
        </DialogTitle>
        <DialogDescription className="sr-only">Raise a ticket to Peakhour support. It is free.</DialogDescription>

        {step === 1 && (
          <div className="flex flex-col gap-3">
            <div className="grid gap-2">
              {KIND_CHOICES.map(({ kind: k, title: t, text: d, Icon, tone }) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => pickKind(k)}
                  className="flex items-center gap-3 rounded-lg border bg-card p-3 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-full ${tone}`}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <b className="block text-sm font-semibold">{t}</b>
                    <span className="block text-sm text-muted-foreground">{d}</span>
                  </span>
                </button>
              ))}
            </div>
            {openCount !== undefined && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  Your tickets: <b>{openCount} open</b>
                  {waitingOnYou > 0 ? <>, <b>{waitingOnYou} waiting on you</b></> : null}
                </span>
                <Button asChild size="sm" variant="outline">
                  <Link href="/dashboard/support" onClick={close}>
                    Open Support
                  </Link>
                </Button>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <form
            className="flex flex-col gap-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (canSend) send();
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="raise-text">{copy.label}</Label>
              <Textarea
                id="raise-text"
                autoFocus
                rows={4}
                maxLength={MAX_TEXT}
                value={text}
                onChange={(e) => edit(e.target.value, blocking)}
                placeholder={copy.placeholder}
                className="min-h-24 resize-none"
              />
            </div>

            {kind === "question" && looking && (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 aria-hidden className="size-4 animate-spin" />
                Peakhour is looking…
              </p>
            )}

            {kind === "question" && !looking && asked === trimmed && match?.text === trimmed && !match.result.answer && (
              <p role="status" className="text-sm text-muted-foreground">
                No instant answer — send it to the team
              </p>
            )}

            {showAnswer && match?.result.answer && (
              <div role="region" aria-label="Peakhour's answer" className="grid gap-2 rounded-lg border bg-brand-soft/40 p-3 text-sm">
                <b>Peakhour&apos;s answer · free</b>
                <span className="whitespace-pre-wrap">{match.result.answer.text}</span>
                {match.result.answer.sourceLabel ? <span className="text-micro text-muted-foreground">From {match.result.answer.sourceLabel}</span> : null}
                <span className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      clearDraft(kind, scope);
                      close();
                    }}
                  >
                    That answers it
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setAnswerHidden(true)}>
                    Send to the team anyway
                  </Button>
                </span>
              </div>
            )}

            {showKnown && match?.result.knownIssue && (
              <div role="region" aria-label="A problem we already know about" className="grid gap-2 rounded-lg border bg-warning/10 p-3 text-sm">
                <span>
                  <b>We&apos;re already fixing this.</b> “{match.result.knownIssue.title}”. Add yourself and we&apos;ll tell you when it&apos;s fixed.
                </span>
                <span className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" disabled={!canSend} onClick={() => send(match.result.knownIssue?.id, match.result.knownIssue?.title)}>
                    Add me to it
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setKnownHidden(true)}>
                    Mine is different
                  </Button>
                </span>
              </div>
            )}

            {kind === "bug" && (
              <div className="grid gap-1.5">
                <span id="raise-blocking" className="text-sm font-medium">
                  Is this stopping you from selling or serving customers?
                </span>
                <ToggleGroup type="single" variant="outline" aria-labelledby="raise-blocking" value={blocking} onValueChange={(v) => v && edit(text, v as Blocking)}>
                  <ToggleGroupItem value="yes">Yes</ToggleGroupItem>
                  <ToggleGroupItem value="partly">Partly</ToggleGroupItem>
                  <ToggleGroupItem value="no">No</ToggleGroupItem>
                </ToggleGroup>
              </div>
            )}

            {wantsFiles && <DropArea files={filesState} />}

            {mayLetLook && (
              <div className="flex gap-2.5 text-sm">
                <Checkbox id="raise-look" className="mt-0.5" checked={letLook} onCheckedChange={(v) => setLetLook(v === true)} aria-describedby="raise-look-limits" />
                <span>
                  <Label htmlFor="raise-look">Let Peakhour support look at {business?.name ?? "this business"}</Label>
                  <span id="raise-look-limits" className="mt-1 block text-muted-foreground">
                    {LOOK_LIMITS}
                  </span>
                </span>
              </div>
            )}

            <details className="rounded-lg border bg-muted/30 text-sm">
              <summary className="cursor-pointer px-3 py-2 font-medium">
                Sent with your ticket · {sentCount} {sentCount === 1 ? "thing" : "things"}
              </summary>
              <div className="grid gap-1.5 border-t px-3 py-2">
                {rows.map((r) => {
                  const off = removed.has(r.id);
                  return (
                    <div key={r.id} className="flex flex-wrap items-center gap-2">
                      <span className="w-20 shrink-0 text-muted-foreground">{r.label}</span>
                      <span className={`min-w-0 flex-1 break-words ${off ? "text-muted-foreground line-through" : ""}`}>{r.value}</span>
                      {off && <span className="text-micro text-muted-foreground">Not sent</span>}
                      {r.keys.length > 0 && (
                        <Button type="button" size="sm" variant="ghost" aria-label={`${off ? "Add back" : "Remove"} ${r.label}`} onClick={() => toggleRow(r.id)}>
                          {off ? "Add back" : "Remove"}
                        </Button>
                      )}
                    </div>
                  );
                })}
                <span className="text-micro text-muted-foreground">Never sent: passwords, card numbers, what you typed into forms, or your customers&apos; messages.</span>
              </div>
            </details>

            {waiting && (
              <p role="status" className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                <b>Files still uploading.</b> Send waits until they finish; you can keep writing.
              </p>
            )}
            {filesState.failed > 0 && !waiting && (
              <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive-on-tint">
                Some files didn&apos;t upload. Try them again or remove them, then send.
              </p>
            )}
            {sendError && (
              <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive-on-tint">
                <span className="min-w-0 flex-1">{sendError}</span>
                {limited ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href="/dashboard/support" onClick={close}>
                      Open Support
                    </Link>
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" disabled={!canSend} onClick={() => send()}>
                    Try again
                  </Button>
                )}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 text-sm text-muted-foreground">{answerWasShown && answerHidden ? "Usually answered within 3 working days" : copy.eta}</span>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  cancelLook();
                  setStep(1);
                }}
              >
                Back
              </Button>
              {kind === "question" && trimmed.length >= MATCH_MIN_CHARS && (
                // its own button, so a double click cannot turn Continue into Send; it stays in place (disabled) once the look-up has been asked
                <Button type="button" variant="outline" disabled={!canSend || looking || !needsLook} onClick={() => lookUp(trimmed)}>
                  Continue
                </Button>
              )}
              <Button type="submit" disabled={!canSend}>
                {create.isPending ? (
                  <>
                    <Loader2 aria-hidden className="mr-1.5 size-4 animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    Send<span className="font-normal opacity-75"> · free</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        )}

        {step === 3 && done && (
          <div className="flex flex-col gap-3.5">
            <div role="status" className="grid gap-1 rounded-lg border p-4 text-sm">
              <b className="text-base">{done.added ? `Added · “${done.added}”` : `Sent · ticket ${ticketLabel(done.created.ticketNumber)}`}</b>
              <span className="text-muted-foreground">
                {done.added
                  ? "We'll tell you here, by email and on WhatsApp the moment it's fixed. Nothing else to do."
                  : `We'll answer in Support${email ? ` and email you at ${email}` : ""}. ${kind === "idea" ? "We'll tell you what we decide." : done.created.replyTimeLabel ? `You'll usually hear from us ${done.created.replyTimeLabel}.` : ""}`}
              </span>
              {done.created.supportCanLook === true && <span className="text-muted-foreground">Peakhour support can look at {business?.name ?? "this business"}. You can stop it on the ticket.</span>}
              {done.created.supportCanLook === false && <span className="text-muted-foreground">Peakhour support can’t look yet: that part didn’t work. You can let them on the ticket.</span>}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button asChild variant="outline">
                <Link href={`/dashboard/support?ticket=${done.created._id}`} onClick={close}>
                  Open the ticket
                </Link>
              </Button>
              <Button type="button" onClick={close}>
                Done
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DropArea({ files }: { files: ReturnType<typeof useTicketFiles> }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void files.add(Array.from(e.dataTransfer.files));
      }}
      className={`grid gap-2 rounded-lg border border-dashed p-3 text-sm ${over ? "border-primary bg-primary/5" : ""}`}
    >
      <span className="text-muted-foreground">
        <b className="text-foreground">Screenshots or a video</b> · drag here, paste a screenshot (Ctrl+V) or{" "}
        <button type="button" className="underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring" disabled={files.full} onClick={() => input.current?.click()}>
          choose files
        </button>
        . Up to {MAX_FILES} files, videos up to 2 minutes.
      </span>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={ACCEPT}
        data-testid="raise-file-input"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length) void files.add(picked);
        }}
      />
      {files.notices.length > 0 && (
        <ul role="alert" className="grid gap-0.5 text-destructive-on-tint">
          {files.notices.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <TicketFileList files={files.files} onRemove={files.remove} onRetry={files.retry} />
    </div>
  );
}
