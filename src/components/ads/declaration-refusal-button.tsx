"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AdvertisingDeclarationDialog } from "@/components/ads/advertising-declaration-dialog";

/**
 * DC-2 safety net: a create that the api still refused for the declaration (a stale status, a country the record lacks) shows
 * the api's message and, beside it, this button, which opens the same dialog. The merchant fixes it and presses Create again.
 */
export function DeclarationRefusalButton({ onDeclared }: { onDeclared?: () => void } = {}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        Confirm your declaration
      </Button>
      <AdvertisingDeclarationDialog
        open={open}
        onOpenChange={setOpen}
        onDeclared={() => {
          setOpen(false);
          onDeclared?.();
        }}
      />
    </>
  );
}
