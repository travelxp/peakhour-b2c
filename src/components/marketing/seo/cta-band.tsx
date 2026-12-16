import { KitFinal } from "@/components/concept/kit";
import type { Cta } from "./content-types";

/** The closing band of the concept: a yellow band, the headline, and an ink card with one line and the page's primary action and an optional second. */
export function CtaBand({
  headline,
  body,
  primary,
  secondary,
}: {
  headline: string;
  body: string;
  primary: Cta;
  secondary?: Cta;
}) {
  return <KitFinal headline={headline} body={body} primary={primary} secondary={secondary} />;
}
