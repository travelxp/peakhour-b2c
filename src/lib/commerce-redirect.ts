/**
 * Where a renamed Commerce address sends the visitor: the new route with the old query kept (`?item=`, `?filter=`, `?window=`).
 * A parameter the old address carries wins over one the new route sets, except `tab`, which the redirect itself chooses.
 */
export function redirectTarget(base: string, incoming: Record<string, string | string[] | undefined>): string {
  const [path, query = ""] = base.split("?");
  const out = new URLSearchParams(query);
  for (const [k, v] of Object.entries(incoming)) {
    if (typeof v !== "string") continue;
    if (k === "tab" && out.has("tab")) continue;
    out.set(k, v);
  }
  const q = out.toString();
  return q ? `${path}?${q}` : (path ?? base);
}
