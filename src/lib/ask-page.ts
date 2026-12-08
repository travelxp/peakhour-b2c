import { PILLAR_COPY, SUB_COPY } from "@/lib/nav-copy";

/**
 * The name of the page Ask is using as a hint, for the "Using: ..." chip. Reads the nav label of the page, or of its nearest parent
 * (a detail page such as /dashboard/studio/c/<id> falls back to Studio). Null when the page has no nav label.
 */
export function askPageLabel(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const parts = pathname.split("/").filter(Boolean);
  for (let n = parts.length; n >= 2; n--) {
    const href = `/${parts.slice(0, n).join("/")}`;
    const c = SUB_COPY[href] ?? PILLAR_COPY[href];
    if (c) return c.label;
  }
  return null;
}
