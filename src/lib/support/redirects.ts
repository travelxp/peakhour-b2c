/** Where the old ticket addresses go now. Pure so the pages and the tests agree. */

export const SUPPORT_ROUTE = "/dashboard/support";
export const STAFF_SUPPORT_ROUTE = "/cms/support";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** /dashboard/settings/tickets?item=<id>&status=done  ->  /dashboard/support?ticket=<id>&tab=done */
export function ticketsRedirect(params: Params): string {
  const q = new URLSearchParams();
  const item = one(params.item);
  if (item) q.set("ticket", item);
  const status = one(params.status);
  if (status === "done") q.set("tab", "done");
  else if (status === "open") q.set("tab", "open");
  const s = q.toString();
  return s ? `${SUPPORT_ROUTE}?${s}` : SUPPORT_ROUTE;
}

/** /dashboard/settings/feedback-admin(/<id>) and /cms/feedback(/<id>)  ->  /cms/support(?ticket=<id>) */
export function staffRedirect(id?: string): string {
  return id ? `${STAFF_SUPPORT_ROUTE}?ticket=${encodeURIComponent(id)}` : STAFF_SUPPORT_ROUTE;
}
