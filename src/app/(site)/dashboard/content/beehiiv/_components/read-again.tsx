"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { priceLabel } from "@/components/console/price";
import { shownPeaks } from "@/lib/newsletter-view";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { useNewsletterOverview, NEWSLETTER_COVERAGE_KEY, NEWSLETTER_OVERVIEW_KEY } from "@/lib/api/newsletter-page";

interface RetagResponse {
  success: boolean;
  error?: string;
}

/** The api's retag errors (some carry code prefixes such as `preflight:image_only`) in words a person can act on. Unknown errors pass through unchanged. */
export function friendlyRetagError(raw: string | undefined): string {
  if (!raw) return "Peakhour could not read it just now. Try again in a minute.";
  if (raw.startsWith("preflight:image_only")) return "Can't be read: this issue is one picture with no words in it.";
  if (raw.startsWith("preflight:content_too_short")) return "There are not enough words in this issue to read.";
  if (raw.startsWith("preflight:")) return "This issue did not pass the checks for reading. Open it on the web to look.";
  if (raw.startsWith("peaks:")) return "Your Peaks are low, so the issue was not read and nothing was charged.";
  if (raw.includes("sub-skills failed")) return "Peakhour could not read it just now. Try again in a minute.";
  return raw;
}

/**
 * "Read again · N Peaks": a priced action behind a confirm that says what is replaced (the Kind a person set stays). One component for the list rows and the issue page.
 * The price is the rate card's own (`readPeaksEach` on the overview read); with no price nothing is offered. `label` is the button's words ("Read again", "Read it now").
 */
export function ReadAgain({ draftId, title, label = "Read again", variant = "link", onDone }: { draftId: string; title: string; label?: string; variant?: "link" | "outline" | "default"; onDone?: () => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const note = useRoleNote("edit", "read issues");
  const raw = useNewsletterOverview().data?.readPeaksEach ?? null;
  const price = raw === null ? null : shownPeaks(raw);
  const m = useMutation({
    mutationFn: () => api.post<RetagResponse>(`/v1/content/drafts/${draftId}/retag`),
    onSuccess: (data) => {
      if (data.success) toast.success("Done. The topics are up to date.");
      else toast.warning(friendlyRetagError(data.error));
      for (const key of [["content-library-all"], ["content-stats"], ["newsletter-issue", draftId], NEWSLETTER_OVERVIEW_KEY, NEWSLETTER_COVERAGE_KEY]) void qc.invalidateQueries({ queryKey: key });
      onDone?.();
    },
    onError: (err) => toast.error(err instanceof Error ? friendlyRetagError(err.message) : "Peakhour could not read it just now. Try again in a minute."),
  });
  if (price === null) return null;
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={variant}
        className={variant === "link" ? "h-auto p-0 text-xs" : undefined}
        disabled={m.isPending || note !== null}
        title={note ?? undefined}
        aria-label={`${label} ${title}${priceLabel(price) ? ` ${priceLabel(price)}` : ""}`}
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {m.isPending ? "Reading…" : label}
        <span className="ml-1 font-normal opacity-75">{priceLabel(price)}</span>
      </Button>
      <ConfirmAction
        open={open}
        onOpenChange={setOpen}
        title={label === "Read again" ? `Read this issue again for ${price} Peaks?` : `Read this issue for ${price} Peaks?`}
        what={label === "Read again" ? "The topics, rating and search words on the page are replaced. The newsletter itself does not change. The Kind you chose stays." : "Peakhour finds the topics, rating and search words. The newsletter itself does not change. The Kind you chose stays."}
        cost={price}
        confirmLabel={label === "Read again" ? "Read it again" : label}
        cancelLabel="Keep this reading"
        onConfirm={() => m.mutate()}
      />
    </>
  );
}
