type Params = Record<string, string | string[] | undefined>;

/**
 * The address to `redirect()` to: `to`, carrying the incoming query string (an OAuth `?integration=connected`, a `?window=`) and any `extra` params.
 * Used by the pre-redesign routes that now live at a new address; each page calls `redirect(...)` itself.
 */
export function withQuery(to: string, searchParams: Params, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams)) {
    if (Array.isArray(v)) for (const x of v) q.append(k, x);
    else if (v !== undefined) q.set(k, v);
  }
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  const s = q.toString();
  return s ? `${to}?${s}` : to;
}
