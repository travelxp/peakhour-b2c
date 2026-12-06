"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { AskPriceButton } from "@/components/ask/ask-ui";
import { ApiError } from "@/lib/api";
import { roleAtLeast, runConfirm, type AskActionCard } from "@/lib/api/ask";
import { useAuth } from "@/providers/auth-provider";

/**
 * The generic Ask card (`action_card`): a title, a body, a price, and ONE confirm that goes through the same route the page itself uses.
 * Ask only proposes; the member's press is the action. The role notice is courtesy: the api checks the role again on the route.
 */
export function roleNotice(minRole: string): string {
  if (minRole === "owner") return "Only the owner can do this.";
  if (minRole === "admin") return "Only an owner or admin can do this.";
  return "Your role cannot do this.";
}

export function useMemberRole(): string | null {
  const { org, orgs } = useAuth();
  return orgs?.find((o) => o._id === org?._id)?.role ?? null;
}

export function ActionCardView({ card, confirmLabel }: { card: AskActionCard; confirmLabel?: string }) {
  const role = useMemberRole();
  const qc = useQueryClient();
  const [state, setState] = useState<"idle" | "pending" | "done" | "error">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const allowed = roleAtLeast(role, card.confirm.minRole);

  // Returned to the ui-sdk button, which stays pending (and ignores a second press) until it settles.
  async function confirm() {
    setState("pending");
    setProblem(null);
    try {
      await runConfirm(card);
      setState("done");
      void qc.invalidateQueries();
    } catch (err) {
      setState("error");
      setProblem(err instanceof ApiError ? (err.status === 403 ? roleNotice(card.confirm.minRole) : err.message) : "That did not work. Please try again.");
    }
  }

  return (
    <div data-slot="action-card" data-kind={card.kind} className="flex w-full max-w-[85%] flex-col gap-1.5 rounded-lg border bg-background p-3 text-sm">
      <b>{card.title}</b>
      {card.body && <p className="whitespace-pre-wrap text-muted-foreground">{card.body}</p>}
      {!allowed && state !== "done" && <span className="text-micro text-warning-on-tint">{roleNotice(card.confirm.minRole)}</span>}
      {state === "done" ? (
        <span aria-live="polite" className="inline-flex items-center gap-1 text-micro font-medium text-success">
          <Check className="size-3.5" aria-hidden /> Done
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <AskPriceButton
            variant="primary"
            size="sm"
            price={card.cost ?? 0}
            onClick={confirm}
            disabled={!allowed}
            data-agent-confirm={`${card.title}${card.cost ? `. Costs ${card.cost} Peaks` : ""}`}
          >
            {state === "error" ? "Try again" : (confirmLabel ?? `Confirm: ${card.title}`)}
          </AskPriceButton>
        </div>
      )}
      {problem && <span aria-live="assertive" className="text-micro text-destructive">{problem}</span>}
    </div>
  );
}
