"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * A box that exists only after a button is pressed (Plan decision 7: confirm boxes, edit panels and menus appear only when pressed).
 * Nothing is rendered while closed. On open, focus moves to the first control inside; Escape closes it and puts focus back on `returnFocusTo`.
 */
export function PressBox({
  open,
  onClose,
  label,
  returnFocusTo,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** The box's accessible name; name the row it is for when it is for one row ("Get ideas for Pongal"). */
  label: string;
  returnFocusTo?: React.RefObject<HTMLElement | null>;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLElement>(null);
  const wasOpen = React.useRef(false);
  React.useEffect(() => {
    if (open) {
      // never a paid button: focus the box's heading (tabIndex -1) when it has one, else the first field, else the box itself
      const target = ref.current?.querySelector<HTMLElement>("[data-press-focus], input, textarea, select") ?? ref.current;
      target?.focus();
    } else if (wasOpen.current) {
      returnFocusTo?.current?.focus();
    }
    wasOpen.current = open;
  }, [open, returnFocusTo]);
  if (!open) return null;
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      data-slot="press-box"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      className={cn("flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5", className)}
    >
      {children}
    </section>
  );
}
