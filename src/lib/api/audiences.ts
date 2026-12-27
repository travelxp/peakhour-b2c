import { api, newActionKey } from "@/lib/api";

/**
 * /v1/audiences — the Autonomous Audience Engine's client.
 *
 * ★THE FIRST ONE. Until this file, `grep -rn "/v1/audiences" src` returned
 * nothing: the engine reads a business, classifies it, resolves a servable
 * audience and puts it on every boosted campaign — entirely invisibly. Three
 * things followed from that, and this client exists to end all three:
 *
 *   - the profile could not be seen, so Phase 1's exit criterion ("it is
 *     recognisably right, and its errors are correctable") was untestable;
 *   - it could not be CORRECTED, and a correction is the best learning signal
 *     this engine will ever get — better than anything the content side has,
 *     because it says WHAT was wrong rather than merely that something was;
 *   - `targetingProvenance` was write-only.
 *
 * Platform is a PARAMETER on this surface, never a path segment — same rule as
 * the ads hub, so adding Meta is a registry row and an adapter rather than a
 * new client.
 */

/** Where a claim came from. `stated` (a human typed it) beats `observed` (we
 *  measured it) beats `inferred` (the model's judgement), and the UI shows the
 *  difference because a strategist who tells you which is which is the
 *  product. */
export type EvidenceTier = "stated" | "observed" | "inferred";

export interface ProfileSource {
  tier: EvidenceTier;
  /** Machine-readable origin — "org_businesses.valueProposition", "gsc.queries". */
  kind: string;
  /** Human-readable pointer: a page title, a query, a count. */
  detail?: string;
}

export interface ProfileClaim {
  value: string;
  confidence: number;
  sources?: ProfileSource[];
}

export interface AudienceProfile {
  classification: {
    industry?: ProfileClaim;
    subIndustry?: ProfileClaim;
    marketType?: { value: string; confidence: number; sources?: ProfileSource[] };
    lifecycleStage?: ProfileClaim;
    regionalPresence?: ProfileClaim[];
    // PL-0 positioning. `subIndustry` above holds the sub-category: a slug of the category's list, or the merchant's
    // own words (its sources then carry a kind of "unlisted").
    styles?: ProfileClaim[];
    priceTier?: {
      value: string;
      confidence: number;
      sources?: ProfileSource[];
      basis?: { ownMedianPrice?: number; currency?: string; sampleSize?: number };
    };
    buyingPattern?: {
      value: string;
      confidence: number;
      sources?: ProfileSource[];
      basis?: { repeatCustomerShare?: number; customers?: number; windowDays?: number };
    };
    salesChannels?: Array<{ value: string; confidence: number; sources?: ProfileSource[] }>;
    shopper?: {
      ageBands?: Array<{ value: string; confidence: number; sources?: ProfileSource[] }>;
      genderLean?: { value: string; confidence: number; sources?: ProfileSource[] };
      spendingPower?: { value: string; confidence: number; sources?: ProfileSource[] };
    };
  };
  icp: Array<{
    label: string;
    description?: string;
    confidence: number;
    sources?: ProfileSource[];
  }>;
  personas: Array<{
    label: string;
    role?: string;
    seniority?: string;
    buyingRole?: string;
    confidence: number;
    sources?: ProfileSource[];
  }>;
  decisionMakers: Array<{
    titleFamily: string;
    seniority?: string;
    confidence: number;
    sources?: ProfileSource[];
  }>;
  painPoints: Array<{ statement: string; confidence: number; sources?: ProfileSource[] }>;
  intentSignals: Array<{ signal: string; strength: number; sources?: ProfileSource[] }>;
  /**
   * Where a stated fact and an observed one disagree. NOT an error to resolve:
   * a business that says it sells to enterprises while its content only ever
   * addresses freelancers is the most interesting thing the engine noticed, and
   * flattening it into one answer throws that away.
   */
  conflicts: Array<{ field: string; statedValue?: string; observedValue?: string; note?: string }>;
  corrections: Array<{
    field: string;
    from?: string;
    to?: string;
    fromList?: string[];
    toList?: string[];
    byUserId: string;
    at: string;
  }>;
  profileVersion: number;
  /** Which skill instance produced each stage. ★The panel reads
   *  `understand_business_for_ads` to tell "we found nothing" from "the deeper
   *  read never ran" — two very different facts behind the same empty list. */
  skillVersions?: Record<string, string>;
  status: "active" | "stale" | "building" | "failed";
  computedAt?: string;
  updatedAt?: string;
}

/**
 * What the server will accept as a correction, per field.
 *
 * ★SENT BY THE SERVER, never hardcoded here. A client offering a control the
 * server refuses is a dead control; a client sending a scalar where the server
 * wants a list is a 400 the user reads as "my correction was wrong". The panel
 * renders whatever this list says and nothing else.
 */
export interface CorrectableFieldSpec {
  field: string;
  shape: "scalar" | "list";
  maxLength: number;
  maxItems?: number;
  /** Closed vocabulary, when the field has one (market type). */
  values?: readonly string[];
  /** Comma-separated ISO-3166 alpha-2 — the one list-shaped field that stays a
   *  scalar, because a two-character vocabulary cannot contain a comma. */
  csv?: "iso2";
  maxCount?: number;
}

/** How the business is positioned, read by the api's one reader (`readPositioning`): words and tiers, ready to show. */
export interface Positioning {
  category: string | null;
  /** `slug` is null for words the category's list does not name. */
  subCategory: { slug: string | null; label: string; tier: EvidenceTier } | null;
  styles: Array<{ slug: string | null; label: string; tier: EvidenceTier }>;
  priceTier: { value: string; tier: EvidenceTier } | null;
  buyingPattern: { value: string; tier: EvidenceTier } | null;
  salesChannels: Array<{ value: string; tier: EvidenceTier }>;
  shopper: {
    ageBands: Array<{ value: string; tier: EvidenceTier }>;
    genderLean: { value: string; tier: EvidenceTier } | null;
    spendingPower: { value: string; tier: EvidenceTier } | null;
  } | null;
}

/** The business category's sub-categories and styles: what a merchant picks a correction from. */
export interface PositioningOptions {
  category: string | null;
  subCategories: Array<{ slug: string; label: string; styles: Array<{ slug: string; label: string }> }>;
}

export interface ProfileResponse {
  profile: AudienceProfile | null;
  correctableFields: CorrectableFieldSpec[];
  positioning: Positioning;
  /** Null when the category has no list yet: every sub-category and style is then typed in. */
  positioningOptions: PositioningOptions | null;
}

export interface RefreshResponse {
  profile: AudienceProfile;
  /** False when only the EVIDENCED half is present — the model read failed or
   *  was skipped. The panel says the deeper read is unavailable rather than
   *  presenting gaps as findings. */
  classified: boolean;
}

/** One correction. Carries `to` OR `toList` — the FIELD decides which, and the
 *  spec above says. */
export interface CorrectionInput {
  field: string;
  to?: string;
  toList?: string[];
}

/** What the engine would target, without writing anything. */
export interface ProposalResponse {
  proposal: {
    /** Platform-native criteria — opaque here; the campaign gets its own copy. */
    criteria: Record<string, unknown>;
    facets: Record<string, string[]>;
    labels: Record<string, string>;
    /** Why each attribute is in the audience, in business language. */
    basis: Array<{
      attribute: string;
      values: string[];
      evidence: Array<{ tier: EvidenceTier; kind: string; detail?: string }>;
    }>;
    /** Platform-sourced only; `belowFloor` carries NO number. */
    reach?: { supported: boolean; value?: number; belowFloor?: boolean; fetchedAt?: string };
    /** ★The ISO-2 codes this audience was built from — NOT derivable from
     *  `basis`, whose values are display labels ("India", never "IN"). A
     *  client that pre-fills a codes box from the labels turns confirming the
     *  inference into deleting it. */
    geoCodes?: string[];
    /** What we wanted to express and could not — surfaced, never dropped. */
    unresolved: Array<{ attribute: string; value: string; reason: string }>;
  } | null;
  /** A refusal is a 200 with a REASON, because "we don't know your country" is
   *  a question for the user rather than a failure of the request. */
  refusal: {
    reason:
      | "no_profile"
      | "no_geography"
      | "geo_unresolved"
      | "platform_unsupported"
      | "registry_empty"
      | "not_servable";
    message: string;
  } | null;
}

/**
 * One argument the engine makes AGAINST its own suggestion.
 *
 * ★AN OBJECT, NOT A STRING, AND GETTING THAT WRONG PUT `[object Object]` ON A
 * CUSTOMER-FACING CARD. `critiquePortfolio` has always emitted
 * `{ code, note, severity }` — the b2c type declared `string[]` and the cards
 * called `.join(" ")` on it, which is the exact shape of failure a type that
 * describes what you *assumed* rather than what the server sends produces. It
 * survived two review rounds and was caught by running the engine for a real
 * business and reading the output.
 *
 * `code` is a closed vocabulary (`geo_mismatch`, `too_narrow`, …) and is
 * deliberately NOT rendered: `note` is the sentence written for a customer, and
 * the code is for us.
 */
export interface AudienceCritique {
  code: string;
  note: string;
  /**
   * ★OPTIONAL, BECAUSE THE SERVER MAY NOT SEND IT. The critic writes it
   * conditionally and `biz_audience_sets` requires only `code` and `note` — so
   * a required field here would be the same class of mistake this whole commit
   * is fixing: a type promising something the server does not guarantee. Both
   * render sites already survive its absence; typing it as required is what
   * would make the next `severity.toUpperCase()` compile and then break.
   */
  severity?: "info" | "warn";
}

/**
 * The deterministic quality scoring (§9).
 *
 * ★ALSO NOT `Record<string, number>`, which is what the first cut said. It
 * carries a nested `components` map, a human-readable `basisNote` and the
 * scorer's own version — and a type claiming every value is a number would
 * make `scores.basisNote` a number to every reader of this file.
 */
export interface AudienceScores {
  quality: number;
  confidence: number;
  components?: Record<string, number>;
  /** Why this score is what it is, in the customer's terms. */
  basisNote?: string;
  scorerVersion?: string;
  computedAt?: string;
}

/**
 * What a planning session may be run FOR. The api's own enum
 * (`PlanBody.objective`), and it is short on purpose: D13 settled v1's input as
 * "objective + confirmed geography", one screen, no facet-picking. Anything
 * this list does not contain is a 400, so it is never widened here first.
 */
export const AUDIENCE_OBJECTIVES = [
  "lead_generation",
  "brand_awareness",
  "website_traffic",
  "engagement",
] as const;

export type AudienceObjective = (typeof AUDIENCE_OBJECTIVES)[number];

/**
 * ONE audience out of a planning session, as `POST /plan` returns it.
 *
 * ★`id` IS NULLABLE AND THAT IS THE WHOLE POINT OF READING IT. The api builds
 * the portfolio, then persists it — and a persistence failure degrades the
 * answer instead of destroying it, because the sets cost a strong-model call
 * and four rounds of platform typeaheads. A set with an id is in the library
 * and can be put on a campaign; a set WITHOUT one can only be read. Rendering
 * the two identically is exactly the failure the api's `persisted` flag exists
 * to make visible.
 */
export interface PlannedAudience {
  id: string | null;
  label: string;
  description?: string;
  rationale?: string;
  archetype?: string;
  /** §15's prose — who this audience is, in the customer's own terms. It may
   *  not restate a reach or a score; the writer refuses prose that does. */
  explanation?: string;
  /** The engine arguing AGAINST its own suggestion — too narrow, too broad,
   *  overlapping, evidence-free. Nothing is filtered or reordered because of
   *  it: showing the customer the objection beats letting an unreviewable
   *  model call quietly drop an audience. */
  critique?: AudienceCritique[];
  /** Platform-sourced only. `belowFloor` carries NO number, deliberately. */
  reach?: { supported: boolean; value?: number; belowFloor?: boolean; fetchedAt?: string };
  /** What we wanted to express and the channel could not. Surfaced, never
   *  dropped — a lost include makes the audience BROADER, not narrower. */
  unresolved?: Array<{ attribute: string; value: string; reason: string }>;
  basis?: Array<{ attribute: string; values: string[] }>;
  scores?: AudienceScores;
}

/**
 * A planning session.
 *
 * ★A REFUSAL IS A 200 WITH A REASON, like `/propose`. "We don't know where you
 * operate" is a question for the customer, not a failed request, and a client
 * that renders it as an error hides the one thing they could fix.
 *
 * ★AND `strategist` IS NOT DEBUG OUTPUT. `rejected` + `dropped` are the ideas
 * that did not survive — a five-hypothesis plan that loses four would otherwise
 * render as a one-audience portfolio reading "this is all there was".
 */
export interface AudiencePlanResponse {
  planId: string | null;
  sets: PlannedAudience[];
  /** True only when EVERY set landed in the library. A partial write still
   *  returns ids for the ones that did. */
  persisted?: boolean;
  refusal: { reason: string; message: string } | null;
  strategist?: {
    generated: boolean;
    rejected?: Array<{ label?: string; reason: string }>;
    dropped?: Array<{ label?: string; reason: string }>;
  };
}

export const audiencesApi = {
  /** What we understand about this business. `profile: null` is a first-class
   *  answer — nobody has asked for audiences yet — not an error. */
  getProfile: () => api.get<ProfileResponse>("/v1/audiences/profile"),

  /** Rebuild from current signals. Expensive (site graph, content, a strong
   *  model call), so the panel makes it an explicit action rather than
   *  something that happens on mount. */
  refreshProfile: () => api.post<RefreshResponse>("/v1/audiences/profile/refresh", {}),

  /** Corrections are APPENDED to a log, never written over the field: the
   *  delta is what teaches the engine, and storing only the result would let a
   *  later rebuild silently revert it. */
  /**
   * What we WOULD target, resolved against the platform with a real reach
   * number. Read-only: it writes nothing and touches no campaign.
   *
   * `geo` is decision D13's confirmed geography. Omitting it means "use what
   * the profile says"; sending an EMPTY array is the user saying none of these,
   * and the api treats the two differently.
   */
  propose: (body: { geo?: string[] } = {}) =>
    api.post<ProposalResponse>("/v1/audiences/propose", body),

  /**
   * Discover a PORTFOLIO of audiences from what we already understand about
   * this business (§8).
   *
   * ★THE HERO FEATURE, AND UNTIL THIS METHOD NOTHING HAD EVER CALLED IT. The
   * api has shipped the whole chain since B2 — strategist hypotheses in
   * business language, deterministic resolution against the platform's own
   * typeahead, real reach counts, deterministic scoring, an adversarial
   * critique, overlap exclusions and plain-English prose — and `grep -rn
   * "/v1/audiences/plan" src` returned nothing, so `biz_audience_plans` had
   * zero rows in every environment. The Audiences page therefore showed only
   * what a customer had typed in themselves, which reads as a filing cabinet
   * rather than a strategist.
   *
   * ★IT NEEDS NO CAMPAIGN HISTORY. The inputs are the business profile (built
   * from the site, the business record and published content) plus an
   * objective; a business that has never advertised gets a full portfolio.
   *
   * ★IT WRITES, AND IT SPENDS NOTHING. Each audience is persisted as a named,
   * reusable library row — that is what makes it appliable to a campaign
   * later — but no campaign is touched and no budget moves. Applying is a
   * separate act and activating is a further one.
   *
   * Expensive by construction (a strong-model call plus up to four rounds of
   * platform typeaheads and reach calls), which is why the api rate-limits it
   * per org and why this is an explicit action rather than something a page
   * fires on mount.
   */
  plan: (
    body: { objective: AudienceObjective; platform?: string; geo?: string[] },
    /**
     * The signed receipt of the price the merchant was shown (P-10).
     *
     * OPTIONAL, AND ITS ABSENCE IS NOT A DEFAULT. Without it the api
     * charges the LIVE rate card, which is the behaviour every caller had
     * before quotes existed and is correct for a caller that never showed
     * a price. A surface that DID show one and then omits this has quoted
     * a number it is not holding itself to -- which is the whole failure
     * requirement 4 exists to prevent.
     *
     * WARN AND AN EXPIRED TOKEN IS NOT THE SAME AS AN ABSENT ONE (round 1).
     * Absent means charge the live card and succeed; EXPIRED means 409 and
     * the handler never runs. A caller must withhold a lapsed receipt rather
     * than send it -- see `usePeaksQuote`, which will not hand one out.
     */
    quoteToken?: string,
  ) =>
    api.post<AudiencePlanResponse>(
      "/v1/audiences/plan",
      body,
      { ...newActionKey(), ...(quoteToken ? { "x-peaks-quote": quoteToken } : {}) },
    ),

  correctProfile: (corrections: CorrectionInput[]) =>
    api.patch<{ profile: AudienceProfile }>("/v1/audiences/profile", { corrections }),

  // ── Customer lists (Console phase 3, lane a8) ──────────────────────────

  /** The lists this business has sent, newest first, and which channels can take one. */
  customerLists: () => api.get<CustomerListsResponse>("/v1/audiences/customer-lists"),

  /** How many customers a send would use, without sending. Free. Owner or admin. */
  previewCustomerList: () => api.post<{ counts: CustomerListCounts }>("/v1/audiences/customer-lists/preview"),

  /** Send the customers who agreed to marketing (hashed on our side) to the channel. Owner or admin. */
  sendCustomerList: (body: { name: string; platform: string }) => api.post<CustomerListRecord>("/v1/audiences/customer-lists", body),

  /** GH-C: rebuild the one list Peakhour keeps fresh (consenting customers only) and tell every channel the whole list. Owner or admin. */
  refreshCustomerList: () => api.post<CustomerListRefreshResult>("/v1/audiences/refresh"),
};

/** One channel's answer to Refresh now (mirror of the api's `ChannelRefresh`). A channel that cannot take a list says so; it is never dropped. */
export type CustomerListChannelRefresh =
  | { platform: string; supported: true; status: "refreshed"; created: boolean; added: number; removed: number; total: number; excludedForConsent: number }
  | { platform: string; supported: true; status: "emptied"; removed: number; excludedForConsent: number }
  | { platform: string; supported: true; status: "nothing_to_send"; excludedForConsent: number }
  | { platform: string; supported: true; status: "not_recorded"; added: number; removed: number; total: number; excludedForConsent: number; reason: string }
  | { platform: string; supported: true; status: "not_connected" | "no_ad_account" | "too_large" | "busy" | "refused" | "failed"; reason: string }
  | { platform: string; supported: false; reason: string };

export type CustomerListRefreshResult = { source: "store"; channels: CustomerListChannelRefresh[] } | { source: "none"; reason: string; channels: CustomerListChannelRefresh[] };

export interface CustomerListCounts {
  customers: number;
  withEmail: number;
  agreed: number;
  toSend: number;
  truncated: boolean;
}

export interface CustomerListRecord {
  id: string;
  name: string;
  platform: string;
  status: "sent" | "refused";
  refusalCode?: "TERMS_NOT_ACCEPTED" | "PLATFORM_REFUSED" | "NO_AD_ACCOUNT";
  counts: CustomerListCounts;
  platformAudienceId?: string;
  received?: number;
  invalid?: number;
  createdAt: string;
}

export interface CustomerListsResponse {
  lists: CustomerListRecord[];
  platforms: Array<{ platform: string; available: true } | { platform: string; available: false; reason: string }>;
}

// ── The library ─────────────────────────────────────────────────────────
//
// ★EVERYTHING BELOW IS THE FIRST CALLER E1–F4 HAS EVER HAD. The engine has
// planned portfolios, imported the audiences a business actually ran, scored
// them, argued against them and resolved them per channel — all of it API-only,
// with this client calling exactly four profile endpoints. "Built" means a
// caller can reach it, and until now nothing did.

/** Where an audience came from — the brief's own distinction, and the one the
 *  list has to make visible. */
export type AudienceSource = "generated" | "fallback" | "imported" | "user_defined";

export type AudienceSetStatus = "proposed" | "applied" | "discarded" | "superseded";

/**
 * One channel this audience is KNOWN to work on, as `GET /sets` reports it.
 *
 * ★A CHANNEL MISSING FROM THE LIST HAS NOT BEEN ASKED. That is a different
 * statement from "it doesn't work there", and a client that renders them the
 * same is making a claim about a customer's reach on a channel nobody has
 * queried. The list is what is already stored; asking a channel costs a
 * typeahead round and lives behind `GET /sets/:id/resolutions/:platform`.
 */
export interface AudienceChannel {
  platform: string;
  /** The entry is real but cannot be shown to be current — the adapter build
   *  that produced it has moved, or none was recorded. */
  stale: boolean;
  /** False for an audience with no business-language hypothesis to re-express
   *  — an imported set. Its criteria are a record of what was RUN, so `stale`
   *  on such a row would invite an action that does not exist. */
  rematerialisable: boolean;
  /** True only when we HAVE a number. False covers both "the channel publishes
   *  no count" and "we could not get one", which the api collapses on purpose:
   *  from the customer's side both are "we don't have a size". Neither is a
   *  zero. */
  reachSupported: boolean;
  reachValue?: number;
  /** The platform masked the count because the audience is under its serving
   *  floor. Carries NO figure, deliberately. */
  belowFloor: boolean;
  /** How many attributes this channel could not express at all. The names live
   *  behind the per-channel view. */
  droppedAttributes: number;
  resolvedAt?: string;
}

/** The business-language shape of an audience — no URNs, no platform enums.
 *  This IS the audience; a channel's criteria are a cache of it. */
export interface AudienceHypothesisAttribute {
  attribute: string;
  variant: string;
  values: string[];
}

/** What an audience is built from, read by the api from its stored targeting: your customers, your site's visitors, roles and searches, interests. `null` = it names none of these (only a place or an age). */
export type AudienceKind = "customers" | "visitors" | "roles" | "interests";

export interface AudienceSet {
  id: string;
  kind?: AudienceKind | null;
  name: string;
  description?: string;
  source: AudienceSource;
  status: AudienceSetStatus;
  /**
   * What the planning session that produced this audience was FOR.
   *
   * ★THE ONE FIELD THAT MAKES "RECOMMENDED FOR THIS CAMPAIGN" SAYABLE.
   * `ad_campaigns.objective` and `PlanBody.objective` are the same four-value
   * enum, so a campaign and an audience can be matched on it directly with no
   * mapping table in between — and an audience planned to get enquiries is a
   * genuinely different suggestion from one planned to get reach.
   *
   * Absent on an audience nobody planned: one built by hand, or read off a
   * campaign that ran. That absence is why they belong under "Saved" rather
   * than under a recommendation heading.
   */
  objective?: AudienceObjective;
  archetype?: string;
  hypothesis?: {
    attributes: AudienceHypothesisAttribute[];
    rationale?: string;
    cites?: string[];
  };
  channels: AudienceChannel[];
  /**
   * §15's prose — who this audience is, in the customer's own terms.
   *
   * ★WRITTEN BY THE ENGINE ON EVERY PLANNED SET SINCE B2, STORED ON THE ROW,
   * RETURNED BY `GET /sets`, AND NEVER DECLARED HERE — so the library rendered
   * chips of attribute values where a sentence explaining the idea already
   * existed. The three fields below are the same shape of omission: the api
   * passes the whole document through `serializeSet`, and a field this type
   * does not name is a field no card can draw.
   */
  explanation?: string;
  /** Why the engine thinks this audience is worth running, one line. */
  rationale?: string;
  /** The engine's own objections to its suggestion. Never used to filter or
   *  reorder — an objection is shown, not acted on. */
  critique?: AudienceCritique[];
  /** Deterministic quality scoring (§9). Same profile, objective and registry →
   *  same numbers; absent when the config collection was unreadable, and its
   *  absence is the honest answer rather than a zero. */
  scores?: AudienceScores;
  /** Every hand-correction to this audience's targeting. The count is the
   *  interesting figure on a list: an audience corrected four times is one we
   *  keep getting wrong. */
  userEdits?: Array<{ at: string; byUserId?: string; attribute?: string; from?: string[]; to?: string[] }>;
  /** Copied from the campaigns that ran it, never independently measured. */
  outcome?: {
    campaignIds: string[];
    impressions: number;
    clicks: number;
    ctr?: number;
    conversions?: number;
    spend?: number;
    currency?: string;
    note?: string;
    syncedAt: string;
  };
  discardReason?: string;
  /** The planning session that produced it (stringified by `serializeSet`);
   *  absent on one nobody planned. D-06 groups "overlap not measured" by it,
   *  since the api decides that per plan. */
  planId?: string;
  /** D-06: what the engine worked out about who this audience should NOT
   *  reach, and how much it overlaps its portfolio siblings (§8.3, B4). Absent
   *  on an audience nobody planned. Read by `lib/audience-exclusions.ts`. */
  exclusions?: AudienceExclusions;
  createdAt: string;
}

/** `biz_audience_sets.exclusions` as `GET /v1/audiences/sets` returns it. */
export interface AudienceExclusions {
  suggested?: Array<{
    attribute: string;
    variant: "current" | "past" | "any";
    values: string[];
    /** Why, in the merchant's terms: "your own employees". */
    reason: string;
  }>;
  /** `unavailable` = the platform cannot count at all; never read as "no overlap". */
  overlapBasis: "computed" | "unavailable";
  overlapUnavailableReason?: string;
  /** One row per sibling: a rounded figure, or a reason and no figure. */
  overlaps: Array<{
    setId: string;
    name: string;
    approxMembers?: number;
    approximate?: boolean;
    reason?: string;
  }>;
  computedAt: string;
}

/**
 * ★`status` AND `excludeStatus` ARE MUTUALLY EXCLUSIVE, AND THE TYPE SAYS SO.
 * They filter the same field, so the api answers 400 when both arrive — a rule
 * it spent a `refine()` on. As two independent optionals, the obvious next
 * change ("hide discarded" added to the library page's existing status
 * dropdown) would send both and 400 the whole library.
 */
type StatusFilter =
  | { status?: AudienceSetStatus; excludeStatus?: never }
  | { status?: never; excludeStatus?: AudienceSetStatus };

export type AudienceSetsQuery = StatusFilter & {
  platform?: string;
  source?: AudienceSource;
  kind?: AudienceKind;
  q?: string;
  limit?: number;
  offset?: number;
};

export interface AudienceSetsResponse {
  sets: AudienceSet[];
  /** The true total, not the page size — so the header can say "23 audiences"
   *  rather than a number that silently equals the page. */
  total: number;
  /** How many audiences each chip would show under the current search and filters (the kind filter aside). */
  kindCounts?: { all: number } & Record<AudienceKind, number>;
  limit: number;
  offset: number;
}

/**
 * One thing this audience asks for that a channel could not express.
 *
 * ★PER ATTRIBUTE AND BY NAME, NEVER A COUNT. "Two things couldn't be expressed"
 * is not information a customer can act on; "X can't target seniority, and it
 * matched 3 of your 5 job titles" is. `unsupported` separates the two kinds:
 * the channel has no way to say this AT ALL, versus it tried and some values
 * did not bind.
 */
export interface AudienceChannelGap {
  attribute: string;
  variant: string;
  unsupported: boolean;
  /** Why, when `unsupported`. In the customer's terms, naming the channel. */
  reason?: string;
  /** Values the channel's own search could not bind, each with its own reason.
   *  Empty when `unsupported` — nothing was asked. */
  values: Array<{ value: string; reason: string }>;
}

/** One channel's stored shape of an audience. The criteria themselves are the
 *  platform's own and deliberately not rendered — `basis` is the readable half. */
export interface AudienceResolution {
  basis?: Array<{ attribute: string; values: string[] }>;
  geoCodes?: string[];
  unresolved?: Array<{ attribute: string; value: string; reason: string }>;
  droppedAttributes?: string[];
  reach?: { supported: boolean; value?: number; belowFloor?: boolean; fetchedAt?: string };
  adapterVersion?: string;
  resolvedAt: string;
  /** A HUMAN built this channel shape. It is not a cache and nothing may
   *  re-resolve it — there is nothing it could be out of date WITH. */
  authored?: boolean;
}

/**
 * What an audience looks like on one channel.
 *
 * ★A REFUSAL IS A 200 WITH A REASON, NOT AN ERROR. "This audience doesn't work
 * on X, and here is which part X couldn't express" is the ANSWER to the
 * question asked — a client that rendered it as a failed request would turn an
 * honest, useful result into a broken screen.
 */
export type AudienceResolutionResponse =
  | {
      platform: string;
      available: true;
      /** `cache` — returned as stored. `resolved` — freshly asked. */
      from: "cache" | "resolved";
      /** The entry is real but cannot be shown to be current. */
      stale: boolean;
      rematerialisable: boolean;
      /** Present when we TRIED to re-ask the channel and could not, and are
       *  showing what we had instead. Without it a failed refresh is
       *  indistinguishable from a cache hit. */
      refreshFailed?: { code: string; message: string };
      resolution: AudienceResolution;
      gaps: AudienceChannelGap[];
    }
  | {
      platform: string;
      available: false;
      code: string;
      message: string;
      gaps: AudienceChannelGap[];
    };

export interface AudienceSetResponse {
  set: AudienceSet;
}

/**
 * What the engine has learned about this business's audiences (H1).
 *
 * ★EVERY FIELD HERE HAD A WRITER AND NO READER. The weekly tuning cron has been
 * distilling `whatWorks`/`whatDoesntWork` from corrections and outcomes since
 * D3, and nothing has ever shown a customer one of them.
 */
export interface AudienceSkillLearning {
  skillId: string;
  /** What this skill does, in the customer's terms. */
  label: string;
  /** ★FALSE MEANS NEVER SET UP FOR THIS BUSINESS, which is not "learned
   *  nothing" — a business whose skills have never been cloned has not
   *  disappointed anybody. */
  configured: boolean;
  status?: string;
  /** Absent — not empty — when the extractor has never had enough to distil.
   *  It refuses below `minimumObservations` on purpose. */
  learnings?: {
    whatWorks: string[];
    whatDoesntWork: string[];
    /** ★HOW MANY OBSERVATIONS THESE CAME FROM. A pattern from 4 and one from
     *  400 read differently, and this is the only thing that says which. */
    sampleSize?: number;
    updatedAt?: string;
  };
  /** ★NEVER A SCORE WITHOUT ITS COUNTS. The api sends both or neither. */
  effectiveness?: {
    score?: number;
    totalUses: number;
    accepted: number;
    edited: number;
    rejected: number;
  };
}

export interface AudienceLearningResponse {
  /** How many decided observations the extractor needs before it publishes
   *  anything. Sent by the api so "not yet" can say how far off it is. */
  minimumObservations: number;
  skills: AudienceSkillLearning[];
}

export const audienceLibraryApi = {
  /**
   * The library. Filters are SERVER-SIDE and the enums are the server's: a
   * value it does not recognise is a 400, not a silently empty list.
   */
  listSets: (query: AudienceSetsQuery = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === "") continue;
      params.set(key, String(value));
    }
    const qs = params.toString();
    return api.get<AudienceSetsResponse>(`/v1/audiences/sets${qs ? `?${qs}` : ""}`);
  },

  /** What Peakhour already worked out for this business and the business has not added yet. */
  listSuggested: () => api.get<{ sets: AudienceSet[] }>("/v1/audiences/sets/suggested"),

  /** Add a suggestion to the library. Library only: nothing is created on any channel and nothing is charged. */
  addSuggested: (id: string) => api.post<{ set: AudienceSet; alreadySaved: boolean }>(`/v1/audiences/sets/${id}/add`),

  /** One audience, with the channels it is already known to work on. */
  getSet: (id: string, signal?: AbortSignal) => (signal ? api.request<AudienceSetResponse>(`/v1/audiences/sets/${id}`, { method: "GET", signal }) : api.get<AudienceSetResponse>(`/v1/audiences/sets/${id}`)),

  /**
   * Change what one audience targets (GR). ★IT MAKES A NEW AUDIENCE, the original is never rewritten (a set records what was resolved at
   * a moment): the answer is the new one, with the correction recorded as the person's own. Editors and above.
   */
  reviseSet: (id: string, body: { attribute: string; values: string[]; name?: string }) =>
    api.post<AudienceSetResponse & { rematched?: boolean; alreadySaved?: boolean }>(`/v1/audiences/sets/${id}/revise`, body),

  /** What the engine has learned about this business's audiences (H1). */
  getLearning: () => api.get<AudienceLearningResponse>("/v1/audiences/learning"),

  /**
   * Put a library audience on a campaign (G4).
   *
   * ★IT SPENDS NOTHING AND ACTIVATES NOTHING. A draft campaign stays a draft;
   * an active one re-enters the platform's review with a new audience, exactly
   * as the manual targeting editor already does. Generating an audience is not
   * authority to spend it, and neither is putting it on a campaign.
   *
   * ★AND IT ASKS FOR THE CAMPAIGN'S OWN CHANNEL. The api materialises the set
   * for whatever platform the campaign runs on and REFUSES to spend against a
   * resolution it cannot confirm — so a 409 here is the engine declining to
   * guess, not a broken request.
   */
  applySet: (setId: string, campaignId: string) =>
    api.post<{
      setId: string;
      campaignId: string;
      appliedAt: string;
      /** Sets this replaced, counting only those now running nowhere else.
       *  Empty is the common answer and is not an error. */
      supersededSetIds: string[];
    }>(`/v1/audiences/sets/${setId}/apply`, { campaignId }),

  /**
   * Keep the audience someone built by hand (F3/G4).
   *
   * ★OFFERED, NEVER AUTOMATIC. A library that fills up with every one-off
   * experiment is a library nobody opens — so the api creates the set when
   * asked, and the targeting editor goes on doing nothing of the sort. This is
   * where the ask comes from.
   *
   * It lands at evidence tier `stated`: they chose it, usually against a
   * proposal we had just shown them, which the design calls the best signal
   * this engine gets.
   */
  saveFromCampaign: (body: { campaignId: string; name?: string; description?: string }) =>
    api.post<{
      set: AudienceSet;
      /**
       * What did not survive the trip into business language, each with its
       * reason — a facet we have no name for, one whose entities the campaign
       * never named, one only partly named, or an attribute past the cap.
       *
       * ★AND THE DIRECTION IS BROADER, NOT NARROWER: a lost include removes a
       * whole AND-block, so the saved audience reaches MORE people than the
       * campaign did. Silence here would be the dangerous half.
       */
      lost: Array<{ facet: string; reason: string }>;
      /** So a client can say "you already saved this" rather than "saved!". */
      alreadySaved: boolean;
    }>("/v1/audiences/sets/from-campaign", body),

  /**
   * What this audience looks like on ONE channel.
   *
   * ★IT WRITES ON A GET, DELIBERATELY, AND THE API SAYS SO. The typeahead round
   * and the reach call have already been paid by the time there is anything to
   * return, so the answer is cached into the set — but that also means this is
   * an ACTION rather than something to fire on mount for every channel. The
   * list view renders what is already stored; this asks.
   *
   * `refresh` re-asks a channel we have already asked. It cannot touch an
   * AUTHORED entry: a channel shape a human built has no producer to be out of
   * date with, and "refreshing" it would replace their own entity ids with
   * whatever our search ranks first today.
   */
  getResolution: (id: string, platform: string, opts: { refresh?: boolean } = {}) =>
    api.get<AudienceResolutionResponse>(
      `/v1/audiences/sets/${id}/resolutions/${platform}${opts.refresh ? "?refresh=true" : ""}`,
    ),
};
