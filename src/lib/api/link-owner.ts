import { api } from "@/lib/api";

/** Which business of the organisation holds a link's thing (the 404 page). `match: false` is also what another organisation's link answers. */
export type LinkOwner = { match: false } | { match: true; kind: string; businessId: string; businessName: string };

export function getLinkOwner(path: string): Promise<LinkOwner> {
  return api.get<LinkOwner>("/v1/link-owner", { path });
}
