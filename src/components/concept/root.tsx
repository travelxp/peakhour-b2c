import type { ReactNode } from "react";
import { preload } from "react-dom";
import "./concept.css";
import { RevealObserver } from "./reveal";

/**
 * The scope of the concept design (Ink, Day and Peak, the three tokens in concept.css) on the home page and /shopify. Its tokens and
 * fonts (Bricolage Grotesque, Instrument Sans, Geist Mono, from /public/concept/fonts) live under `.cx`, so the Header
 * and Footer around it, and every other page, are not restyled.
 */
export function ConceptRoot({ children, className }: { children: ReactNode; className?: string }) {
  preload("/concept/fonts/instrument.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <div className={className ? `cx ${className}` : "cx"}>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <RevealObserver />
      <main id="main">{children}</main>
    </div>
  );
}
