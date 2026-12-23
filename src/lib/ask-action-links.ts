/**
 * The clickable buttons under an Ask answer (row ASKACT). A tool output may carry `actions: [{ label, href, about? }]`; the api builds each href from a record it read
 * (scoped by organization and business) and only for a Console route on ITS list (api `src/v1/ai/ask/actions.ts`). This file is the matching list. The client checks again,
 * because a tool output is model-adjacent data and an old thread holds whatever was stored: an action whose href fails here is dropped, never drawn.
 *
 * An action only NAVIGATES. Whatever the page does next (a Peaks price, a Write it button, an Approve) is the page's own flow with its own confirmation.
 * A new Console page or query key is added here, in the api's list and in the Ask README together.
 */

export interface AskActionLink {
  label: string;
  href: string;
  /** What it is about when several records are shown (a product's title). */
  about: string | null;
}

const ID = "[A-Za-z0-9_-]{1,64}";

/** The Console routes an action may open. Same list as the api's `ASK_ACTION_ROUTES`. */
export const ASK_ACTION_ROUTES: readonly RegExp[] = [
  /^\/dashboard$/,
  /^\/dashboard\/commerce(?:\/(?:products|catalog|stock|pricing|carts|autopilot|promos|assistant|reviews|offers|orders|rails))?$/,
  new RegExp(`^/dashboard/content/(?:comments|needs-ok|news|create|plan|results|linkedin|x|beehiiv|tiktok|threads|facebook|instagram|whatsapp|repurposed/${ID})$`),
  /^\/dashboard\/studio(?:\/(?:shortlist|library|learned))?$/,
  new RegExp(`^/dashboard/pages(?:/${ID})?$`),
  /^\/dashboard\/calendar$/,
  new RegExp(`^/dashboard/growth(?:/(?:decisions|rules|start|goals|channels|working|campaigns|campaigns/${ID}|campaigns/(?!(?:audiences|creatives|reports|tracking|new)/)${ID}/started|campaigns/new/plan))?$`),
  /^\/dashboard\/inbox(?:\/(?:asks|results))?$/,
  /^\/dashboard\/leads(?:\/companies)?$/,
  /^\/dashboard\/presence(?:\/(?:requests|reviews|listing))?$/,
  /^\/dashboard\/integrations$/,
  // The platform tool's catalog (api ASKKNOW): every Console area and the pages a capability opens.
  /^\/dashboard\/content$/,
  /^\/dashboard\/website\/(?:pages|traffic|search)$/,
  /^\/dashboard\/(?:ads|drive|peaks|overview|activity|support)$/,
  /^\/dashboard\/settings(?:\/(?:team|autonomy|billing|preferences|whatsapp))?$/,
];

/** One id rule for a record in an address (`?item=`): the allowlist's own, and the Products page's one-product read, so they cannot drift. */
export const ASK_ITEM_ID = /^[A-Za-z0-9_.:~-]{1,250}$/;

/** The query keys an action may carry, and the values each takes: an id or a short word, never free text. */
export const ASK_ACTION_QUERY: Readonly<Record<string, RegExp>> = {
  item: ASK_ITEM_ID,
  post: /^[A-Za-z0-9_-]{1,64}$/,
  batch: /^[A-Za-z0-9_-]{1,64}$/,
  draft: /^[A-Za-z0-9_-]{1,64}$/,
  fix: /^(?:details|seo)$/,
  filter: /^[a-z_]{1,30}$/,
  status: /^[a-z_]{1,30}$/,
  channel: /^[a-z_]{1,30}$/,
  tab: /^[a-z_]{1,30}$/,
};

const MAX_QUERY_KEYS = 3;
/** Buttons one answer shows, over every tool it read. */
export const ASK_ACTIONS_SHOWN = 6;

/** Whether `href` is a Console path on the list, with only allowed query keys and values. */
export function askActionAllowed(href: unknown): href is string {
  if (typeof href !== "string" || href.length > 400) return false;
  const [path, query, ...rest] = href.split("?");
  if (rest.length > 0 || !path || !path.startsWith("/dashboard") || href.includes("#") || href.includes("\\") || /[\s\u0000-\u001f]/.test(href)) return false;
  if (!ASK_ACTION_ROUTES.some((r) => r.test(path))) return false;
  if (query === undefined) return true;
  const params = query.split("&");
  if (params.length === 0 || params.length > MAX_QUERY_KEYS) return false;
  const seen = new Set<string>();
  for (const p of params) {
    const [k, v, ...more] = p.split("=");
    if (!k || v === undefined || more.length > 0 || seen.has(k) || !Object.prototype.hasOwnProperty.call(ASK_ACTION_QUERY, k)) return false;
    seen.add(k);
    // Exactly as the api checks it: a value that changes when decoded (an encoded slash, space or dot) is refused.
    let decoded: string;
    try {
      decoded = decodeURIComponent(v);
    } catch {
      return false;
    }
    if (decoded !== v || !ASK_ACTION_QUERY[k]!.test(v)) return false;
    // A WhatsApp thread id carries the shopper's number: never a link.
    if (k === "item" && /^whatsapp:/i.test(v)) return false;
  }
  return true;
}

/** The actions a tool output carries, read defensively: each needs a label and an allowed href; repeats of one href are dropped. */
export function readActions(raw: unknown): AskActionLink[] {
  if (!Array.isArray(raw)) return [];
  const out: AskActionLink[] = [];
  const seen = new Set<string>();
  for (const a of raw) {
    if (!a || typeof a !== "object") continue;
    const { label, href, about } = a as Record<string, unknown>;
    if (typeof label !== "string" || !label.trim() || !askActionAllowed(href) || seen.has(href)) continue;
    seen.add(href);
    out.push({ label: label.trim().slice(0, 60), href, about: typeof about === "string" && about.trim() ? about.trim().slice(0, 80) : null });
  }
  return out;
}
