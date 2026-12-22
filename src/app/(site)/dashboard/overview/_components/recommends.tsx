"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import type { HomeIdeaWire, IdeaReason, IdeaUnlockWire } from "@/lib/api/do-next";
import { checkingLine, ideaPrice } from "@/lib/home-v2";

const REASONS: Array<[IdeaReason, string]> = [["already_done", "Already done"], ["not_for_us", "Not for us"], ["not_now", "Not now"]];

interface Props {
  ideas: HomeIdeaWire[];
  /** What Peakhour checks and what would unlock more ideas. Both optional: an older api omits them. */
  watching?: string[];
  unlock?: IdeaUnlockWire[];
  /** Names of reads that failed. With no ideas, this shows the error instead of the empty lines. */
  failed?: string[];
  status: "ok" | "error" | "loading";
  onRetry: () => void;
  drop: (key: string) => void;
  restore: () => void;
  send: (v: { key: string; action: "ignore" | "open" | "clear" | "later"; reason?: IdeaReason }) => Promise<unknown>;
}

/**
 * Peakhour recommends: at most three chances to grow, each from something real. "Why this?" shows the facts. Ignore saves at once and asks one short
 * question, so the next ideas fit better; skipping the question is fine, and Undo brings the idea back.
 */
export function Recommends({ ideas, watching = [], unlock = [], failed = [], status, onRetry, drop, restore, send }: Props) {
  const [why, setWhy] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState<string | null>(null);

  const ignore = async (idea: HomeIdeaWire) => {
    setAsking(idea.key);
    try {
      await send({ key: idea.key, action: "ignore" });
    } catch {
      setAsking(null);
      toast.error("Couldn't save that. The idea is still here.");
    }
  };
  const because = async (idea: HomeIdeaWire, reason: IdeaReason) => {
    setAsking(null);
    drop(idea.key);
    try {
      await send({ key: idea.key, action: "ignore", reason });
      toast("Thanks. Your next ideas will use this.", { duration: 5000, action: { label: "Undo", onClick: () => void send({ key: idea.key, action: "clear" }).catch(() => toast.error("Couldn't undo that.")).finally(restore) } });
    } catch {
      restore();
      toast.error("Couldn't save that. The idea is still here.");
    }
  };
  const later = async (idea: HomeIdeaWire) => {
    drop(idea.key);
    try {
      await send({ key: idea.key, action: "later" });
      toast("Back in 7 days.", { duration: 5000, action: { label: "Undo", onClick: () => void send({ key: idea.key, action: "clear" }).catch(() => toast.error("Couldn't undo that.")).finally(restore) } });
    } catch {
      restore();
      toast.error("Couldn't save that. The idea is still here.");
    }
  };
  const undo = async (idea: HomeIdeaWire) => {
    setAsking(null);
    try {
      await send({ key: idea.key, action: "clear" });
    } catch {
      toast.error("Couldn't undo that.");
    } finally {
      restore();
    }
  };

  return (
    <section data-slot="recommends" aria-label="Peakhour recommends" className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
      <h2 className="font-display text-[0.9375rem] font-semibold">Peakhour recommends</h2>
      {status === "loading" ? (
        <LoadingState shape="list" label="Loading ideas" className="[&>div]:border-0 [&>div]:p-0" />
      ) : status === "error" ? (
        <ErrorState what="ideas" onRetry={onRetry} />
      ) : (
        <div className="flex flex-col">
          {ideas.length === 0 && !asking ? (failed.length > 0 ? <ErrorState what="ideas" onRetry={onRetry} /> : <EmptyIdeas watching={watching} unlock={unlock} />) : null}
          {ideas.map((idea) =>
            asking === idea.key ? (
              <div key={idea.key} className="flex flex-col gap-1.5 border-t py-3 text-sm first:border-t-0 first:pt-0.5">
                <b className="font-semibold">Why not this one?</b>
                <div className="flex flex-wrap items-center gap-1">
                  {REASONS.map(([r, label]) => (
                    <Button key={r} type="button" size="sm" variant="outline" onClick={() => void because(idea, r)}>
                      {label}
                    </Button>
                  ))}
                  <Button type="button" size="sm" variant="ghost" onClick={() => void undo(idea)}>
                    Undo
                  </Button>
                </div>
              </div>
            ) : (
              <div key={idea.key} className="flex flex-col gap-1.5 border-t py-3 text-sm first:border-t-0 first:pt-0.5">
                <div className="flex items-start gap-2">
                  <b className="flex-1 font-semibold">{idea.title}</b>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" size="icon" variant="ghost" className="-my-1 size-7" aria-label={`More: ${idea.title}`}>
                        <MoreHorizontal className="size-4" aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => void later(idea)}>
                        Do later <span className="ml-auto pl-4 text-muted-foreground">in 7 days</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void ignore(idea)}>Ignore</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <span className="text-micro text-muted-foreground">{idea.evidence}</span>
                {why === idea.key ? (
                  <ul id={`why-${idea.key}`} className="flex list-disc flex-col gap-0.5 rounded-lg bg-background py-2 pl-6 pr-3 text-micro">
                    {idea.facts.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                ) : null}
                <div className="flex flex-wrap items-center gap-1">
                  <Button asChild size="sm" variant="outline">
                    <Link href={idea.button.href} onClick={() => void send({ key: idea.key, action: "open" }).catch(() => undefined)}>
                      {idea.button.label}
                      {ideaPrice(idea.button.peaks) ? <span className="ml-1 font-normal opacity-75">· {ideaPrice(idea.button.peaks)}</span> : null}
                    </Link>
                  </Button>
                  <Button type="button" size="sm" variant="ghost" aria-expanded={why === idea.key} aria-controls={`why-${idea.key}`} onClick={() => setWhy(why === idea.key ? null : idea.key)}>
                    Why this?
                  </Button>
                </div>
              </div>
            ),
          )}
        </div>
      )}
    </section>
  );
}

/** No ideas: say what would bring more, then what Peakhour checks. Both empty keeps the plain line. */
function EmptyIdeas({ watching, unlock }: { watching: string[]; unlock: IdeaUnlockWire[] }) {
  const checking = checkingLine(watching);
  if (unlock.length === 0 && !checking) return <p className="text-sm">New ideas come as your customers and the season change.</p>;
  return (
    <>
      {unlock.map((u) => (
        <div key={u.key} data-slot="idea-unlock" className="flex flex-col gap-1.5 border-t py-3 text-sm first:border-t-0 first:pt-0.5">
          <b className="font-semibold">{u.title}</b>
          <span className="text-micro text-muted-foreground">{u.line}</span>
          <div className="flex flex-wrap items-center gap-1">
            <Button asChild size="sm" variant="outline">
              <Link href={u.href}>{u.verb}</Link>
            </Button>
          </div>
        </div>
      ))}
      {checking ? <p className="border-t pt-3 text-micro text-muted-foreground first:border-t-0 first:pt-0.5">{checking}</p> : null}
    </>
  );
}
