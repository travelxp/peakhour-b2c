import { api } from "@/lib/api";
import type { ReviewSummaryResponse } from "@/lib/review-summary";
import type { PlaceReviewsResponse } from "@/lib/review-places";
import type { ReviewKit } from "@/lib/review-kit";
import type { ReviewAsk, ReviewAskInput } from "@/lib/presence-review-ask";
import type { ReviewAutonomy, ReviewFilter, ReviewQueueResponse, AutonomyMode, AutonomySource, SimilarReview } from "@/lib/presence-reviews";
import type { FoundByResponse } from "@/lib/presence-found-by";
import type { PresenceOverviewAnswer } from "@/lib/presence-overview";
import type { ConnectableNetwork, PresenceInsightsResponse, PresenceListingResponse } from "@/lib/presence-panels";

/**
 * `/v1/presence/*` — the Presence pillar's read surface.
 *
 * ⚠️EVERY FIGURE THIS RETURNS IS ABSENT TODAY. `sup_inbox` holds no
 * `google_review` row for anybody until the Pub/Sub notification topic is
 * provisioned (plan S0·1), so `state` comes back `awaiting_reviews` and every
 * computed figure is `null`. That is an answer, not a failure — see
 * `lib/review-summary.ts`, which is where it is turned into words.
 */
/** `?days=&location=&network=`, leaving out what is not set. `network` picks which network's connection answers. */
export function presenceQuery(p: { days?: number | undefined; location?: string | undefined; network?: string | undefined; limit?: number | undefined }): string {
  const q = new URLSearchParams();
  if (p.days) q.set("days", String(p.days));
  if (p.location) q.set("location", p.location);
  if (p.network) q.set("network", p.network);
  if (p.limit) q.set("limit", String(p.limit));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export const presenceApi = {
  /** The Reviews queue: every place's reviews, most urgent first, in groups, with four exact counts. */
  reviewQueue: (filter: ReviewFilter, location?: string, network?: string, item?: string) => {
    const q = new URLSearchParams({ filter });
    if (item) q.set("item", item);
    if (location) q.set("location", location);
    if (network) q.set("network", network);
    return api.get<ReviewQueueResponse>(`/v1/presence/reviews/queue?${q.toString()}`);
  },

  /** "Show the 2": the replied reviews a waiting review was matched with (its `similar.ids`, at most 5). Free: a read. */
  similarReviews: (ids: string[]) => api.get<{ items: SimilarReview[] }>(`/v1/presence/reviews/similar?ids=${ids.join(",")}`),

  /** "Mark as likely spam": stored on the review, which leaves Waiting on you. Nothing is reported to Google and nothing is deleted. */
  markReviewSpam: (id: string) => api.post<{ _id: string; spam: true }>(`/v1/presence/reviews/${id}/spam`, {}),
  unmarkReviewSpam: (id: string) => api.delete<{ _id: string; spam: false }>(`/v1/presence/reviews/${id}/spam`),

  /** A saved reply filled in for one review ({first name}, {product}, {shop}). Free. It returns text for the box and sends nothing. */
  fillSavedReply: (id: string, savedReplyId: string) =>
    api.post<{ text: string; missing: string[]; savedReplyId: string }>(`/v1/presence/reviews/${id}/saved-reply`, { savedReplyId }),

  /** Ask after delivery (Reviews page and Settings > Autonomy). The role, channels and delay are checked by the api. */
  reviewAsk: () => api.get<ReviewAsk>("/v1/presence/reviews/ask"),
  setReviewAsk: (input: ReviewAskInput) => api.put<ReviewAskInput>("/v1/presence/reviews/ask", input),

  /** Settings > Autonomy > Reviews. */
  reviewAutonomy: () => api.get<ReviewAutonomy>("/v1/presence/reviews/autonomy"),
  setReviewAutonomy: (mode: AutonomyMode, source: AutonomySource) => api.put<{ mode: AutonomyMode; source: AutonomySource }>("/v1/presence/reviews/autonomy", { mode, source }),

  /**
   * The whole Presence overview in ONE request: per-place figures and the combined totals of every place for a window (the same days for every shop),
   * the shops table, reputation and what Peakhour did. `location` absent is every place. `from`/`to` are UTC dates, at most 90 days.
   */
  overview: (p: { from: string; to: string; location?: string | undefined; network?: string | undefined }) => {
    const q = new URLSearchParams({ from: p.from, to: p.to });
    if (p.location) q.set("location", p.location);
    if (p.network) q.set("network", p.network);
    return api.get<PresenceOverviewAnswer>(`/v1/presence/overview?${q.toString()}`);
  },

  /**
   * The review summary: rating, volume, unanswered, median response time and
   * the worst recent reviews, over a window.
   *
   * @param days 1–365. The api clamps and defaults to 90 — reviews arrive far
   *   more slowly than clicks, and a 28-day mean rating over one review is
   *   noise.
   */
  reviewSummary: (days?: number, location?: string, network?: string) =>
    api.get<ReviewSummaryResponse>(`/v1/presence/reviews/summary${presenceQuery({ days, location, network })}`),

  /**
   * Each place's rating and counts side by side, the place that needs attention first (PE-R). Nothing is added across places.
   * `limit` cuts the list (the api defaults to 25 and allows 100) and the answer says when it did.
   */
  reviewPlaces: (days?: number, network?: string, limit?: number) =>
    api.get<PlaceReviewsResponse>(`/v1/presence/reviews/places${presenceQuery({ days, network, limit })}`),

  /** The latest month of the listing's search words, split into searches for the business's name and for what it sells. */
  foundBy: (location?: string, network?: string) => api.get<FoundByResponse>(`/v1/presence/found-by${presenceQuery({ location, network })}`),

  /** Every network a merchant can connect, and what each can do. The connect cards are drawn from this. */
  capabilities: () => api.get<{ items: ConnectableNetwork[] }>("/v1/presence/capabilities"),

  /**
   * The review link, its QR code and what a poster prints. One link for the place, for every customer: it takes no rating or sentiment.
   */
  reviewKit: (location?: string, network?: string) => api.get<ReviewKit>(`/v1/presence/reviews/kit${presenceQuery({ location, network })}`),

  /**
   * Draft a reply to one review and save it as the review's suggestion. ★IT NEVER SENDS: the person reads it, edits it and presses Send.
   * Charged per press at the rate card's price for `presence_review_reply`, which the button shows first (`ACTION_USE_CASES.presenceReviewReply`).
   */
  draftReviewReply: (inboxItemId: string) =>
    api.post<{ ok: true; draft: string; rationale: string; chargedCredits: number }>(`/v1/presence/reviews/${inboxItemId}/draft`, {}),

  /** The listing, each network's sync state and which fields differ on each. */
  listing: (location?: string, network?: string) =>
    api.get<PresenceListingResponse>(`/v1/presence/listing${presenceQuery({ location, network })}`),

  /**
   * "Keep the network's version" of a change it made by itself: the change stops alerting, and a name, description, phone number or website
   * is taken into the listing. Nothing is sent to the network. `path` says which change when several have no name.
   */
  keepNetworkChange: (body: { listingId: string; network: string; field: string; label?: string | undefined; externalId?: string | undefined; suggested?: string | undefined }) =>
    api.post<{ kept: true }>("/v1/presence/network-changes/keep", body),

  /**
   * Day-by-day customer actions for the chosen listing.
   *
   * @param days 1-90. The api clamps and defaults to 28.
   */
  insights: (days?: number, location?: string, network?: string) =>
    api.get<PresenceInsightsResponse>(`/v1/presence/insights${presenceQuery({ days, location, network })}`),
};
