"use client";

import { useState } from "react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog";
import { Listbox, ListboxItem } from "@ui-sdk/react/listbox";
import { Button } from "@ui-sdk/react/button";
import { buttonVariants } from "@/components/ui/button";
import type { StudioTemplate } from "@/lib/wa-inbox-reply";

/**
 * The approved-template picker (C1), a Dialog opened from the composer once the 24-hour window has closed.
 * It lists only what `pickableTemplates` already allowed; choosing one closes it and the composer shows that template's value fields.
 * `priceOf` gives a row's price in Peaks when the rate card has one for it (null: no price is shown, never "Free").
 */
export function TemplatePickerDialog({
  templates,
  pickedId,
  onPick,
  priceOf,
}: {
  templates: readonly StudioTemplate[];
  pickedId: string | null;
  onPick: (id: string) => void;
  priceOf?: (t: StudioTemplate) => string | null;
}) {
  const [open, setOpen] = useState(false);
  const picked = templates.find((t) => t._id === pickedId) ?? null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={buttonVariants({ variant: "outline", size: "sm" }) + " w-full justify-between"} aria-label="Approved template">
        {picked ? `${picked.name} · ${picked.language}` : "Pick an approved template"}
      </DialogTrigger>
      <DialogContent className="fixed top-1/2 left-1/2 z-50 w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-3 rounded-lg border bg-background p-4 shadow-lg">
        <DialogTitle className="text-base font-semibold">Send a template message</DialogTitle>
        <DialogDescription className="text-sm text-muted-foreground">
          The 24-hour window has closed, so only an approved template can be sent. Pick one, then fill in its values.
        </DialogDescription>
        <Listbox
          aria-label="Approved templates"
          activation="manual"
          value={pickedId}
          onValueChange={(v) => {
            if (typeof v === "string") {
              onPick(v);
              setOpen(false);
            }
          }}
          className="max-h-72 overflow-y-auto rounded-md border"
        >
          {templates.map((t) => {
            const price = priceOf?.(t) ?? null;
            return (
              <ListboxItem
                key={t._id}
                value={t._id}
                label={t.name}
                className="flex cursor-pointer items-center justify-between gap-2 border-t px-3 py-2 text-sm first:border-t-0 data-highlighted:bg-muted/60 data-selected:bg-muted"
              >
                <span className="min-w-0 truncate">
                  {t.name} · {t.language}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t.category === "MARKETING" ? "Marketing" : "Utility"}
                  {price ? ` · ${price}` : ""}
                </span>
              </ListboxItem>
            );
          })}
        </Listbox>
        <div className="flex justify-end">
          <DialogClose render={<Button className={buttonVariants({ variant: "ghost", size: "sm" })} />}>Cancel</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
