/**
 * For tests that read a whole sentence out of static markup: the Peaks icon (and the two spans that carry it) sit inside the sentence, so they
 * are taken out again. A test about the icon itself renders with react-dom/server directly.
 */
import { renderToStaticMarkup as render } from "react-dom/server";

export function withoutPeaksIcons(html: string): string {
  let out = html.replace(/<span aria-hidden="true" class="inline-grid[^"]*"[^>]*><svg.*?<\/svg><\/span>/g, "");
  for (const slot of [/<span class="whitespace-nowrap" data-slot="peaks-amount">([^<]*)<\/span>/g, /<span data-slot="peaks-text">([^<]*)<\/span>/g]) out = out.replace(slot, "$1");
  return out;
}

export const renderToStaticMarkup = (node: React.ReactElement): string => withoutPeaksIcons(render(node));
