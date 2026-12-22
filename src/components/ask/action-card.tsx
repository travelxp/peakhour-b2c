"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { AskPriceButton } from "@/components/ask/ask-ui";
import { ApiError } from "@/lib/api";
import { roleAtLeast, runConfirm, type AskActionCard } from "@/lib/api/ask";
import { useOrgRole } from "@/hooks/use-autonomy-page";

/** Refusals whose own sentence says who may do it ("Only the approvers named for this business ..."): shown as the api wrote them, not as a role. */
const NAMED_REFUSALS = new Set(["NOT_AN_APPROVER", "NOT_AUTHORISED"]);

/**
 * The generic Ask card (`action_card`): a title, a body, a price, and ONE confirm that goes through the same route the page itself uses.
 * Ask only proposes; the member's press is the action. The role notice is courtesy: the api checks the role again on the route.
 */
export function roleNotice(minRole: string): string {
  if (minRole === "owner") return "Only the owner can do this.";
  if (minRole === "admin") return "Only an owner or admin can do this.";
  return "Your role cannot do this.";
}

export function ActionCardView({ card, confirmed = false, onConfirmed }: { card: AskActionCard; confirmed?: boolean; onConfirmed?: () => void }) {
  const role = useOrgRole();
  const qc = useQueryClient();
  const [state, setState] = useState<"idle" | "pending" | "done" | "error">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  // Both must agree: the api's `canConfirm` (its view of the session) and this app's own role check. The route checks again.
  // An approve-decision card follows the ROUTE's rule (a named approver), which the api works out and sends as `canConfirm`: a role cannot say it, so the api's word stands.
  const allowed = card.canConfirm !== false && ((card.kind === "approve_decision" && card.canConfirm === true) || roleAtLeast(role, card.confirm.minRole));
  const done = confirmed || state === "done";

  // Returned to the ui-sdk button, which stays pending (and ignores a second press) until it settles.
  async function confirm() {
    setState("pending");
    setProblem(null);
    try {
      await runConfirm(card);
      setState("done");
      onConfirmed?.();
      void qc.invalidateQueries();
    } catch (err) {
      setState("error");
      setProblem(err instanceof ApiError ? (err.status === 403 && !NAMED_REFUSALS.has(err.code) ? roleNotice(card.confirm.minRole) : err.message) : "That did not work. Please try again.");
    }
  }

  return (
    <div data-slot="action-card" data-kind={card.kind} data-readonly={card.verb ? undefined : ""} className="flex w-full max-w-[85%] flex-col gap-1.5 rounded-lg border bg-background p-3 text-sm">
      <b>{card.verb ?? "Suggested action"}</b>
      <p className="text-muted-foreground">{card.title}</p>
      {card.body && <p className="whitespace-pre-wrap text-muted-foreground">{card.body}</p>}
      {!card.verb && <span className="text-micro text-muted-foreground">Ask cannot run this one. Open the page to do it yourself.</span>}
      {card.verb && !allowed && !done && <span className="text-micro text-warning-on-tint">{card.roleNotice ?? roleNotice(card.confirm.minRole)}</span>}
      {card.verb && done && (
        <span aria-live="polite" className="inline-flex items-center gap-1 text-micro font-medium text-success">
          <Check className="size-3.5" aria-hidden /> Done
        </span>
      )}
      {card.verb && !done && (
        <div className="flex flex-wrap items-center gap-1.5">
          <AskPriceButton
            variant="primary"
            size="sm"
            price={card.cost ?? 0}
            onClick={confirm}
            disabled={!allowed}
            data-agent-confirm={`${card.verb}: ${card.title}${card.cost ? `. Costs ${card.cost} Peaks` : ""}`}
          >
            {state === "error" ? "Try again" : card.verb}
          </AskPriceButton>
        </div>
      )}
      {card.openHref && (
        <a href={card.openHref} className="self-start text-micro font-medium text-primary underline-offset-2 hover:underline">
          Open
        </a>
      )}
      {problem && <span aria-live="assertive" className="text-micro text-destructive">{problem}</span>}
    </div>
  );
}
