"use client";

import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useActionCost } from "@/components/dashboard/action-cost";
import { ApiError } from "@/lib/api";
import { actionCostSentence } from "@/lib/action-cost";
import { checkPost, rewriteContent, type PostCheckPart, type PostCheckResult } from "@/lib/api/content";
import { BAND_WORD, CHECK_DEBOUNCE_MS, CHECK_MIN_CHARS, REWRITE_ACTIONS, TONES, changeLine, checkChannelOf, fixesOf, outcomeOf, type RewriteActionKey, type ToneKey } from "@/lib/post-check";
import { cn } from "@/lib/utils";
import type { LiveText } from "./use-create-session";

/** Puts the words on the clipboard, or - when the browser refuses - shows them to copy by hand. Never lets a result the merchant paid for be lost. */
export async function copyOrShow(text: string): Promise<void> {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
    await navigator.clipboard.writeText(text);
    toast.success("Copied.");
  } catch {
    window.prompt("Copy your post from here:", text);
  }
}

const BAND_TONE = { strong: "text-success-on-tint", fair: "text-state-info-on-tint", weak: "text-warning-on-tint" } as const;
const BAR_TONE = { strong: "bg-success", fair: "bg-state-info", weak: "bg-warning" } as const;

/** The text, held back until the merchant pauses (the check is free, but a request on every key is not a kindness to anyone). */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(text), CHECK_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [text]);
  return settled;
}

function PartRow({ part }: { part: PostCheckPart }) {
  return (
    <li className="space-y-1.5">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium">{part.label}</span>
        <span className={cn("ml-auto tabular-nums", BAND_TONE[part.band])}>{part.score}<span className="text-muted-foreground"> / 100</span></span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${part.label} ${part.score} out of 100`}>
        <div className={cn("h-full rounded-full", BAR_TONE[part.band])} style={{ width: `${part.score}%` }} />
      </div>
      <ul className="space-y-0.5 text-xs text-muted-foreground">
        {part.reasons.map((r, i) => (
          <li key={i} className="flex gap-1.5">
            <span aria-hidden className={r.ok ? "text-success-on-tint" : "text-warning-on-tint"}>{r.ok ? "✓" : "•"}</span>
            <span><span className="sr-only">{r.ok ? "Good: " : "To fix: "}</span>{r.text}</span>
          </li>
        ))}
      </ul>
    </li>
  );
}

interface Done {
  /** What the box held before: Undo puts it back. */
  before: string;
  after: string;
  action: RewriteActionKey;
  /** Set when the rewrite was NOT applied because the merchant kept typing; they choose whether to use it. */
  offered: boolean;
}

/** Said after a rewrite, so the change is never silent. */
const DONE_WORD: Record<RewriteActionKey, string> = { improve: "Improved", shorten: "Shortened", expand: "Expanded", tone: "Tone changed" };
/** "Your shortened post is ready": the same, as an adjective, for a result that has nowhere to land. */
const READY_WORD: Record<RewriteActionKey, string> = { improve: "improved", shorten: "shortened", expand: "expanded", tone: "re-toned" };

/**
 * The post check for one version on Content > Create: a score for the hook, the body and the call to action (free, as the merchant types), the fixes worth making, and
 * the rewrites Improve, Shorten, Expand and Change tone. Every rewrite spends Peaks, so each opens a small box with its price and runs only on the second press; the
 * result replaces the text with Undo beside it, and a rewrite that comes back after the merchant kept typing is offered, never forced in.
 *
 * ONE ENGINE: the check is `/v1/content/check` and the rewrites are `/v1/content/rewrite`, for every channel; this card carries no per-channel rule.
 */
export function PostCheckCard({
  platform,
  name,
  text,
  checkText,
  onApply,
  liveText,
  onRunning,
  disabled,
  rewriteBlocked,
}: {
  platform: string;
  name: string;
  /** The words in the box this card rewrites. */
  text: string;
  /** What is checked, when it is more than the box (an X thread is checked as a whole, parts joined). Defaults to `text`. */
  checkText?: string;
  onApply: (next: string) => void;
  /** What the box holds NOW, read from the session (its words, or why there is no box: the page was left, the version was removed, it was scheduled or published). A rewrite that finishes after this card left the screen reads it. */
  liveText: () => LiveText;
  /** Told when a rewrite starts and ends, so the page holds Schedule and Post while one runs. */
  onRunning?: (on: boolean) => void;
  disabled?: boolean;
  /** Why the rewrites are off for this version (a thread of several posts: a rewrite would reshape the parts). The check still runs. */
  rewriteBlocked?: string;
}) {
  const channel = checkChannelOf(platform);
  const settled = useSettled(checkText ?? text);
  const trimmed = settled.trim();
  const enough = trimmed.length >= CHECK_MIN_CHARS;
  const check = useQuery({
    queryKey: ["post-check", channel, trimmed],
    queryFn: () => checkPost({ platform: channel!, text: trimmed }),
    enabled: !!channel && enough,
    placeholderData: keepPreviousData,
    // the same words give the same answer: nothing to refresh
    staleTime: Infinity,
    retry: false,
  });
  const cost = useActionCost("composerRewrite");
  const [open, setOpen] = useState<RewriteActionKey | null>(null);
  const [tone, setTone] = useState<ToneKey>("punchier");
  const [running, setRunning] = useState<RewriteActionKey | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const live = useRef(text);
  const liveTextRef = useRef(liveText);
  const arrived = useRef(false);
  useEffect(() => {
    live.current = text;
    liveTextRef.current = liveText;
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  // Undo is for the words the rewrite wrote: once the box moves away from them (typed over, another Undo, a reset) the result bar goes, so Undo can never put back an older text over newer words.
  useEffect(() => {
    if (!done || done.offered) {
      arrived.current = false;
      return;
    }
    if (text === done.after) arrived.current = true;
    else if (arrived.current) {
      arrived.current = false;
      setDone(null);
    }
  }, [text, done]);

  if (!channel) return null;

  const result: PostCheckResult | undefined = enough ? check.data : undefined;
  // the check on screen is for the words that were checked: while the merchant is mid-edit it is the last answer, dimmed
  const fresh = enough && check.data !== undefined && !check.isPlaceholderData && trimmed === (checkText ?? text).trim();
  const priced = cost.state === "priced" || cost.state === "free";
  const fixes = fixesOf(result);
  const busy = running !== null || !!disabled || !!rewriteBlocked;
  // One `off` for a rewrite button: the trigger and the confirm inside its box read the same answer
  const offFor = (a: (typeof REWRITE_ACTIONS)[number]) => busy || !enough || (a.needsFixes && (fixes.length === 0 || !fresh));
  // the box of a rewrite that has just become unavailable closes (state set while rendering is allowed, and settles at once)
  const openAction = open ? REWRITE_ACTIONS.find((a) => a.key === open) : undefined;
  if (openAction && offFor(openAction)) setOpen(null);

  async function run(action: RewriteActionKey) {
    const def = REWRITE_ACTIONS.find((a) => a.key === action)!;
    const sent = live.current;
    setOpen(null);
    setFailed(null);
    setDone(null);
    setRunning(action);
    onRunning?.(true);
    try {
      const extras = action === "improve" ? { fixes: fixesOf(result) } : action === "tone" ? { targetTone: tone } : undefined;
      const res = await rewriteContent({ op: def.op, text: sent, platform: channel!, ...(extras ? { extras } : {}) });
      if (!mounted.current) {
        // The merchant left this tab while it was written. The Peaks are spent, so the result is never lost and never silent.
        const now = liveTextRef.current();
        if (now.kind !== "text") {
          // There is no box to put it in: the page was left, the version was removed, or it was scheduled or published meanwhile. Never applied; handed over to copy.
          const why =
            now.kind === "left" ? "because you left the page" : now.kind === "gone" ? "because that version was removed" : "because that version has been scheduled or published, so its words are fixed";
          toast.message(`Your ${READY_WORD[action]} post is ready.`, {
            description: `It was not placed in your ${name} post, ${why}. Copy it to keep it.`,
            duration: 30_000,
            action: { label: "Copy", onClick: () => void copyOrShow(res.text) },
          });
          return;
        }
        // Same page, another tab: compare with what the box holds now (the session's own words, not a copy kept here).
        const late = outcomeOf(sent, now.text, res.text);
        if (late === "apply") {
          onApply(res.text);
          toast.success(`${DONE_WORD[action]} your ${name} post. ${changeLine(sent, res.text)}.`, {
            action: {
              label: "Undo",
              onClick: () => {
                // Undo only while the box still holds the rewrite: never over words typed since.
                const again = liveTextRef.current();
                if (again.kind === "text" && again.text === res.text) onApply(sent);
                else toast.message(`Your ${name} post has changed since, so Undo was not applied.`);
              },
            },
          });
        } else if (late === "same") {
          toast.message(`${def.label} gave back the same words for your ${name} post, so nothing changed.`);
        } else {
          toast.message(`The ${def.label.toLowerCase()} for your ${name} post finished, but the words had changed, so it was not applied.`);
        }
        return;
      }
      const outcome = outcomeOf(sent, live.current, res.text);
      if (outcome === "same") {
        setFailed(`${def.label} gave back the same words, so nothing changed. Try again, or edit it yourself.`);
      } else if (outcome === "apply") {
        onApply(res.text);
        setDone({ before: sent, after: res.text, action, offered: false });
      } else {
        setDone({ before: sent, after: res.text, action, offered: true });
      }
    } catch (e) {
      if (!mounted.current) {
        toast.error(`${def.label} on your ${name} post did not work. Nothing was changed.`);
        return;
      }
      setFailed(e instanceof ApiError ? e.message : `${def.label} did not work. Nothing was changed.`);
    } finally {
      onRunning?.(false);
      if (mounted.current) setRunning(null);
    }
  }

  return (
    <section aria-label={`${name} post check`} className="space-y-3 rounded-lg border bg-card p-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="font-display text-sm font-semibold">Check this post</h3>
        <span className="text-xs text-muted-foreground">Free. Scores the hook, the body and the call to action.</span>
        {result && (
          <span className={cn("ml-auto text-sm tabular-nums", BAND_TONE[result.band], !fresh && "opacity-60")} aria-live="polite">
            <span className="text-lg font-semibold">{result.score}</span> / 100 · {BAND_WORD[result.band]}
          </span>
        )}
      </div>

      {result?.note && <p className="text-xs text-muted-foreground">{result.note}</p>}
      {!enough && <p role="status" className="text-sm text-muted-foreground">Write a few more words and Peakhour checks the hook, the body and the call to action.</p>}
      {enough && check.isPending && <p role="status" className="text-sm text-muted-foreground">Checking the post.</p>}
      {enough && check.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive-on-tint">
          <span className="min-w-0 flex-1">The check could not be read{check.error instanceof ApiError ? `: ${check.error.message}` : ""}. Your post is safe.</span>
          <Button size="sm" variant="outline" onClick={() => void check.refetch()}>Try again</Button>
        </div>
      )}

      {result && (
        <div className={cn("space-y-3", !fresh && "opacity-60")} aria-busy={!fresh}>
          <ul className="grid gap-3 sm:grid-cols-3" aria-label="Scores">
            {result.parts.map((p) => <PartRow key={p.key} part={p} />)}
          </ul>
          {result.suggestions.length > 0 ? (
            <div>
              <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Suggested improvements</h4>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                {result.suggestions.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing left to fix. Rewrite it only if you want a different feel.</p>
          )}
        </div>
      )}

      {rewriteBlocked && <p className="border-t pt-3 text-sm text-muted-foreground">{rewriteBlocked}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t pt-3" role="group" aria-label="Rewrite this post" hidden={!!rewriteBlocked}>
        {REWRITE_ACTIONS.map((a) => {
          const off = offFor(a);
          return (
            <Popover key={a.key} open={open === a.key} onOpenChange={(o) => setOpen(o ? a.key : null)}>
              <PopoverTrigger asChild>
                <Button size="sm" variant="outline" disabled={off} aria-busy={running === a.key} title={a.needsFixes && fixes.length === 0 && enough ? "Nothing to improve: the check found nothing to fix." : undefined}>
                  {running === a.key ? `${a.label}…` : a.label}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 space-y-3">
                <h4 className="text-sm font-semibold">{a.asks}</h4>
                <p className="text-xs text-muted-foreground">{a.does}</p>
                {a.key === "tone" && (
                  <fieldset className="space-y-1">
                    <legend className="text-xs font-medium">Tone</legend>
                    <div className="flex flex-wrap gap-1.5">
                      {TONES.map((t) => (
                        <Button key={t.key} type="button" size="sm" variant={tone === t.key ? "secondary" : "outline"} aria-pressed={tone === t.key} className="h-7 px-2.5 text-xs" onClick={() => setTone(t.key)}>
                          {t.label}
                        </Button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {a.key === "improve" && fixes.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-5 text-xs">{fixes.map((f, i) => <li key={i}>{f}</li>)}</ul>
                )}
                <p className="text-xs" data-cost-state={cost.state}>{actionCostSentence(cost)} You can undo it.</p>
                <div className="flex gap-2">
                  <Button size="sm" disabled={!priced || off} onClick={() => void run(a.key)}>{a.label}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
                </div>
              </PopoverContent>
            </Popover>
          );
        })}
        {running && <span role="status" className="text-xs text-muted-foreground">Rewriting. Please wait.</span>}
      </div>

      {failed && (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive-on-tint">
          <span className="min-w-0 flex-1">{failed}</span>
          <Button size="sm" variant="ghost" onClick={() => setFailed(null)}>Dismiss</Button>
        </p>
      )}

      {done && !done.offered && text === done.after && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-md border border-success bg-success/10 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1"><strong className="font-semibold">{DONE_WORD[done.action]}.</strong> {changeLine(done.before, done.after)}.</span>
          <Button size="sm" variant="outline" onClick={() => { onApply(done.before); setDone(null); }}>Undo</Button>
          <Button size="sm" variant="ghost" aria-label="Dismiss" onClick={() => setDone(null)}>Dismiss</Button>
        </p>
      )}
      {done?.offered && (
        <div role="status" className="space-y-2 rounded-md border border-warning bg-warning/10 px-3 py-2 text-sm">
          <p><strong className="font-semibold">You kept typing while it was written, so your words were not replaced.</strong> The {DONE_WORD[done.action].toLowerCase()} version is ready ({changeLine(done.before, done.after)}).</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => { const before = live.current; onApply(done.after); setDone({ before, after: done.after, action: done.action, offered: false }); }}>Use it instead</Button>
            <Button size="sm" variant="ghost" onClick={() => setDone(null)}>Keep mine</Button>
          </div>
        </div>
      )}
    </section>
  );
}
