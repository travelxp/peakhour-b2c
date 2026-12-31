import { Fragment, type ReactNode } from "react";
import { PeaksGlyph } from "./peaks-glyph";

/** Every Peaks amount carries the Peaks icon (owner, 2026-12-28). The coin is aria-hidden, so what is read and spoken is the words alone. */
export function PeaksAmount({ children }: { children: ReactNode }) {
  return (
    // never split from its number at a line end
    <span className="whitespace-nowrap" data-slot="peaks-amount">
      <PeaksGlyph size={14} className="mr-[3px] align-[-2px]" />
      {children}
    </span>
  );
}

const NUMBER = String.raw`\d[\d,]*(?:\.\d+)?`;
/**
 * "240 Peaks", "1 Peak", "40 of 500 Peaks", and two amounts written without their word: the balance in "You need 240 Peaks and have 100." and the old one in the api's
 * "8,000 Peaks a month instead of 10,000".
 */
const AMOUNT = new RegExp(String.raw`((?:${NUMBER} of )?${NUMBER} Peaks?\b|(?<=Peaks and have |Peaks a month instead of )${NUMBER})`);

/**
 * A finished sentence or label with the icon put before each Peaks amount in it, so the copy stays one plain string (aria-labels and toasts
 * use the same string as is). A string with no amount is returned untouched.
 */
export function PeaksText({ children }: { children: string }) {
  // split on one capture group: the odd parts are the amounts
  const parts = children.split(AMOUNT);
  if (parts.length === 1) return <>{children}</>;
  // one element, so a flex button lays the label out as one piece
  return <span data-slot="peaks-text">{parts.map((p, i) => (i % 2 ? <PeaksAmount key={i}>{p}</PeaksAmount> : <Fragment key={i}>{p}</Fragment>))}</span>;
}
