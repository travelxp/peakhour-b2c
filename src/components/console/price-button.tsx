"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { priceLabel, type ConsolePrice } from "./price";
import { PeaksText } from "@/components/peaks/peaks-text";

/**
 * A Button that carries its price (rule E3). `price`: a number gives "· N Peaks", 0 gives "· free", `{ upTo: n }` gives "up to N Peaks",
 * undefined shows no figure (quote still loading; consider `disabled`). `peaksIcon` puts the Peaks icon before the figure. All other props are Button's.
 * Example: `<PriceButton price={quote?.peaks} onClick={draft}>Draft reply</PriceButton>`
 */
export function PriceButton({ price, peaksIcon, children, ...props }: React.ComponentProps<typeof Button> & { price?: ConsolePrice; peaksIcon?: boolean }) {
  const label = priceLabel(price);
  return (
    <Button {...props}>
      {children}
      {label && <span className="font-normal opacity-75" data-slot="price">{peaksIcon ? <PeaksText>{label}</PeaksText> : label}</span>}
    </Button>
  );
}
