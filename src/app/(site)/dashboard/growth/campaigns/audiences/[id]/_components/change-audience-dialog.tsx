"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

/** "HR, Admin managers" → ["HR", "Admin managers"]: commas or new lines, blanks dropped, repeats (any case) kept once. */
export function splitValues(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n]/)) {
    const v = raw.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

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
  const shown = text ?? chosen?.values.join(", ") ?? "";
  const values = splitValues(shown);

  const save = useMutation({
    mutationFn: () => audienceLibraryApi.reviseSet(set.id, { attribute: chosen!.attribute, values }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["audience-sets"] });
      setOpen(false);
      router.push(`/dashboard/growth/campaigns/audiences/${encodeURIComponent(res.set.id)}`);
    },
  });

  if (parts.length === 0) return null;
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { save.reset(); setText(undefined); setAttribute(undefined); } }}>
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
            <Input id="change-audience-values" value={shown} onChange={(e) => setText(e.target.value)} aria-describedby="change-audience-hint" />
            <p id="change-audience-hint" className="text-xs text-muted-foreground">Separate several with commas.</p>
          </div>
          {save.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{reviseErrorMessage(save.error)}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || values.length === 0}>{save.isPending ? "Saving…" : "Save as a new audience"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
