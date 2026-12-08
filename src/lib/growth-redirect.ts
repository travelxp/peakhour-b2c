type Params = Record<string, string | string[] | undefined>;

/** `to` with the incoming query string carried over (repeated keys kept), so a deep link keeps its `?channel=`, `?adAccount=` and so on. Pure, for tests. */
export function withQuery(to: string, params: Params | undefined, drop: readonly string[] = []): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) {
    if (drop.includes(k) || v === undefined) continue;
    for (const x of Array.isArray(v) ? v : [v]) q.append(k, x);
  }
  const s = q.toString();
  if (!s) return to;
  return `${to}${to.includes("?") ? "&" : "?"}${s}`;
}
