"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useCreateRail, useRails } from "@/hooks/use-commerce-rails";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { NEW_RAIL_KINDS, railFailure } from "@/lib/api/commerce-rails";

/**
 * The header's "New rail" (Commerce > Smart rails). Pick a kind Peakhour fills and keeps fresh, optionally name it; it is made as a Draft, free,
 * and shoppers see nothing until it is published from the table. Own rules and pinned products stay in the Shopify app (the page says so).
 * Drawn only for an owner or admin on a Shopify store: everyone else reads the page, and the read-only note says why there is no button.
 */
export function NewRailButton() {
  const q = useRails();
  const access = useCommerceAccess();
  const [open, setOpen] = useState(false);
  if (!q.data?.supported || !q.data.canDecide || !access.canDecide) return null;
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>New rail</Button>
      {open && <NewRailDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function NewRailDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateRail();
  const [railType, setRailType] = useState<string>("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (!railType || create.isPending) return;
    setError(null);
    const heading = title.trim();
    create.mutate({ railType, ...(heading ? { title: heading } : {}) }, {
      onSuccess: () => {
        toast.success("Added as a draft. Publish it when you are ready.");
        onClose();
      },
      onError: (e) => setError(railFailure(e, "create")),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !create.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New rail</DialogTitle>
          <DialogDescription>Peakhour fills it and keeps it up to date. It stays a draft, and shoppers see nothing, until you publish it.</DialogDescription>
        </DialogHeader>
        <RadioGroup value={railType} onValueChange={setRailType} disabled={create.isPending} aria-label="What the rail shows" data-slot="new-rail-kinds">
          {NEW_RAIL_KINDS.map((k) => (
            <div key={k.railType} className="flex items-start gap-2">
              <RadioGroupItem value={k.railType} id={`new-rail-${k.railType}`} className="mt-0.5" />
              <Label htmlFor={`new-rail-${k.railType}`} className="flex flex-col items-start gap-0 font-normal">
                <span className="font-medium">{k.name}</span>
                <span className="text-sm text-muted-foreground">{k.about}</span>
              </Label>
            </div>
          ))}
        </RadioGroup>
        <div className="grid gap-1.5">
          <Label htmlFor="new-rail-title">Heading (optional)</Label>
          <Input id="new-rail-title" value={title} maxLength={256} placeholder="Peakhour writes one if you leave this empty" onChange={(e) => setTitle(e.target.value)} disabled={create.isPending} />
        </div>
        <p className="text-sm text-muted-foreground">Want your own rules or products you pick? Build that rail in Peakhour in your Shopify admin.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={create.isPending}>Cancel</Button>
          <Button type="button" onClick={submit} disabled={!railType || create.isPending}>
            {create.isPending ? "Adding…" : <>Add rail <span className="text-muted-foreground">· free</span></>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
