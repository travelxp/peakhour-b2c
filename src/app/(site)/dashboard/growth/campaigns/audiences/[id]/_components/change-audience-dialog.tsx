"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { audienceLibraryApi, type AudienceSet } from "@/lib/api/audiences";
import { audienceShape } from "@/lib/audience-library-rules";

/** The words for what the api refuses, in the order a person meets them. A refusal says what to do, never "something went wrong". */
export function reviseErrorMessage(err: unknown): string {
  const code = err instanceof ApiError ? err.code : undefined;
  if (code === "NO_CHANGE") return "That is what this audience already says.";
  if (code === "LIBRARY_FULL") return err instanceof ApiError ? err.message : "Your audience library is full. Discard some audiences first.";
  if (code === "RATE_LIMITED") return "That is a lot of changes at once. Give it a moment.";
  if (code === "FORBIDDEN") return "Viewers can't change an audience.";
  if (code === "NO_HYPOTHESIS") return "This audience was read off a campaign, so there is nothing here to change.";
  return "We couldn't save that change. Nothing was changed.";
}

/**
 * One value per line: blanks dropped, a repeat (any case) kept once. ★NEVER SPLIT ON COMMAS: a value can hold one ("Director, Human Resources" is one
 * job title), and splitting it would save two audiences' worth of people the person never named.
 */
export function splitValues(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const v = raw.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

/** What is sent: the stored values exactly as they are while the box is untouched, the lines of what was typed once it is edited. */
export function valuesToSend(stored: string[], typed: string | undefined): string[] {
  return typed === undefined ? stored : splitValues(typed);
}

/** A captured audience's exact channel choices are not carried to the copy; it is matched again from the names. */
export const REMATCH_NOTE = "Peakhour will match these people again from their names, so the exact choices from your campaign may shift.";
/** Captured from a campaign: user_defined with no correction yet (a changed copy always carries its own correction). */
export const fromCampaign = (set: Pick<AudienceSet, "source" | "userEdits">): boolean => set.source === "user_defined" && (set.userEdits ?? []).length === 0;

/**
 * "Change…": correct one part of who they are. ★IT SAVES A NEW AUDIENCE, and says so: the one you are on stays as it was, the new one is
 * recorded as your correction and opens when saved. Channel answers are not carried over (they were for the old people), so the new one is
 * checked again, which spends no ad budget.
 */
export function ChangeAudienceDialog({ set }: { set: AudienceSet }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const parts = audienceShape(set);
  const [open, setOpen] = useState(false);
  const [attribute, setAttribute] = useState<string>();
  const [text, setText] = useState<string>();
  const chosen = parts.find((p) => p.attribute === (attribute ?? parts[0]?.attribute));
  const shown = text ?? chosen?.values.join("\n") ?? "";
  const values = valuesToSend(chosen?.values ?? [], text);

  const save = useMutation({
    mutationFn: () => audienceLibraryApi.reviseSet(set.id, { attribute: chosen!.attribute, values }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["audience-sets"] });
      if (res.rematched) toast.info(REMATCH_NOTE);
      close();
      router.push(`/dashboard/growth/campaigns/audiences/${encodeURIComponent(res.set.id)}`);
    },
  });

  /** ★ONE CLOSE, for the X, Escape, Cancel and a save alike: it also forgets what was typed, so the next open starts from the stored values. */
  function close() {
    setOpen(false);
    save.reset();
    setText(undefined);
    setAttribute(undefined);
  }

  if (parts.length === 0) return null;
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">Change…</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change who they are</DialogTitle>
          <DialogDescription>This saves a new audience with your change. This one stays as it is, and the new one is checked on each channel again.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="change-audience-part">Which part</Label>
            <Select value={chosen?.attribute} onValueChange={(v) => { setAttribute(v); setText(undefined); }}>
              <SelectTrigger id="change-audience-part"><SelectValue /></SelectTrigger>
              <SelectContent>
                {parts.map((p) => <SelectItem key={p.attribute} value={p.attribute}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="change-audience-values">{chosen?.label ?? "Value"}</Label>
            <Textarea id="change-audience-values" value={shown} onChange={(e) => setText(e.target.value)} rows={Math.min(8, Math.max(3, values.length + 1))} aria-describedby="change-audience-hint" />
            <p id="change-audience-hint" className="text-xs text-muted-foreground">One per line. A comma stays part of the value.</p>
          </div>
          {fromCampaign(set) ? <p role="note" className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{REMATCH_NOTE}</p> : null}
          {save.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{reviseErrorMessage(save.error)}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || values.length === 0}>{save.isPending ? "Saving…" : "Save as a new audience"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
