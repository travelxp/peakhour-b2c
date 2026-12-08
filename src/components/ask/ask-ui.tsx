"use client";

import type { ComponentProps } from "react";
import type * as React from "react";
import { Button } from "@ui-sdk/react/button";
import { cn } from "@/lib/utils";
import { priceLabel, type ConsolePrice } from "@/components/console/price";

/**
 * Ask's button: a ui-sdk Button (so agents can find and press it) in the Console's look. ui-sdk ships no styles here: the look is these
 * tokens, and state comes from its data attributes. An icon-only button must carry `aria-label`.
 */
const BASE =
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-disabled:pointer-events-none data-disabled:opacity-50 data-pending:cursor-progress aria-disabled:opacity-50 disabled:pointer-events-none disabled:opacity-50";

const VARIANT = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  outline: "border bg-background hover:bg-muted",
  ghost: "hover:bg-muted data-pressed:bg-muted",
  danger: "border border-destructive/40 text-destructive hover:bg-destructive/10",
} as const;

const SIZE = {
  default: "h-9 px-3",
  sm: "h-8 px-2.5 text-xs",
  xs: "h-7 px-2 text-micro",
  icon: "size-9",
  "icon-sm": "size-7",
} as const;

export function askButtonClass(variant: keyof typeof VARIANT = "outline", size: keyof typeof SIZE = "default", className?: string) {
  return cn(BASE, VARIANT[variant], SIZE[size], className);
}

export function AskButton({ variant = "outline", size = "default", className, ...props }: ComponentProps<typeof Button> & { variant?: keyof typeof VARIANT; size?: keyof typeof SIZE }) {
  return <Button className={askButtonClass(variant, size, typeof className === "string" ? className : undefined)} {...props} />;
}

/** A confirming button that carries its price ("· 8 Peaks", "· free"), as every priced Console button does. */
export function AskPriceButton({ price, children, ...props }: Omit<ComponentProps<typeof AskButton>, "children"> & { price?: ConsolePrice; children?: React.ReactNode }) {
  const label = priceLabel(price);
  const priced = typeof price === "number" ? price > 0 : !!price;
  const confirm = priced && !("data-agent-confirm" in props) ? { "data-agent-confirm": `Spends Peaks${label ? ` (${label.replace(/^\s*·\s*/, "")})` : ""}.` } : {};
  return (
    <AskButton {...props} {...confirm}>
      {children}
      {label && <span className="font-normal opacity-75" data-slot="price">{label}</span>}
    </AskButton>
  );
}
