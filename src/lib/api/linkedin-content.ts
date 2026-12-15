import { api, newActionKey } from "@/lib/api";

export type LinkedInVisibility = "PUBLIC" | "CONNECTIONS" | "LOGGED_IN";

export type LinkedInAuthor =
  | { type: "person" }
  | { type: "org"; pageId: string };

/** How long a LinkedIn poll accepts votes. */
export type LinkedInPollDuration = "ONE_DAY" | "THREE_DAYS" | "SEVEN_DAYS" | "FOURTEEN_DAYS";

/** Native LinkedIn poll (CMA D5). 2–4 options; question ≤140, options ≤30
 *  each. A poll is an exclusive content block (no link/images). */
export interface LinkedInPollInput {
  question: string;
  options: string[];
  duration: LinkedInPollDuration;
}

/** A structured commentary segment (CMA D4). The composer emits these to
 *  embed org @mentions / #hashtags; the server assembles them into LinkedIn's
 *  "little" format. Mention URNs are organization-only (member data is closed). */
export type LinkedInCommentarySegment =
  | { type: "text"; value: string }
  | { type: "mention"; urn: string; name: string }
  | { type: "hashtag"; value: string };

export interface PublishLinkedInPostInput {
  author: LinkedInAuthor;
  /** Raw post text. Provide EITHER this OR `commentarySegments` (the server
   *  requires exactly one). The composer sends this for plain/poll posts. */
  commentary?: string;
  /** Structured commentary with org @mentions / #hashtags (CMA D4). Mutually
   *  exclusive with `commentary`. */
  commentarySegments?: LinkedInCommentarySegment[];
  visibility?: LinkedInVisibility;
  link?: { url: string; title?: string; description?: string };
  imageUrns?: string[];
  /** Drive file ids of the pictures to attach (the api uploads them to LinkedIn). Not with a link or a poll. */
  mediaIds?: string[];
  /** Native poll content (CMA D5). Mutually exclusive with `link`/images;
   *  `commentary` still shows as the text above the poll. */
  poll?: LinkedInPollInput;
  /** Optional cnt_ideas pointer — wires the post into the source-usage
   *  audit pipeline so retrieved-source citations + claim extraction
   *  fire when this LinkedIn post ships. Omit for ad-hoc posts. */
  ideaId?: string;
}

/** A resolved organization from the org-lookup typeahead (CMA E5). */
export interface LinkedInOrgLookupResult {
  /** `urn:li:organization:{id}` — pass as a mention segment's urn. */
  urn: string;
  id: string;
  /** Locale-resolved display name — the mention's visible text must match it. */
  name: string;
  vanityName?: string;
  primaryOrganizationType?: string;
}

export interface LinkedInOrgPage {
  id: string;
  name: string;
  role: string;
}

export interface LinkedInIdentity {
  /** Connection lifecycle status — anything other than `active` means
   *  the caller should render a Reconnect CTA / banner, not treat
   *  this as "no LinkedIn". `needs_reauth` covers the case where
   *  tokens still refresh but the stored scopes no longer cover what
   *  the current provider config requires (refresh-token flow can't
   *  upgrade scopes). */
  status: "active" | "disconnected" | "expired" | "error" | "needs_reauth";
  /** Granted scopes from the last consent. Use to gate features —
   *  e.g. hide org-page authoring when `w_organization_social` is missing. */
  scopes: string[];
  person: {
    urn: string;
    name: string | null;
    avatarUrl?: string;
    email?: string;
  };
  pages: LinkedInOrgPage[];
  /** ★THE PAGE EVERY CONTENT AND GROWTH READ IS SCOPED TO.
   *
   *  Resolved server-side and validated against the enabled set, so the client
   *  cannot arrive at a different answer than the queries did. Before this
   *  existed each surface reached for `pages[0]` on its own — which is how the
   *  Audience tab's follower stats came to describe whichever Page LinkedIn
   *  returned first, while the panels beside it described another.
   *
   *  `null` means a pageless (personal-feed) connection. Absent means an older
   *  API deploy that does not scope yet — render the switcher as unavailable
   *  rather than claiming a Page is active when nothing is filtering. */
  activePageId?: string | null;
  /** Personal-feed publishing is the pageless fallback only — false
   *  whenever a Company Page is enabled on the connection (the
   *  server rejects person authors on publish surfaces then). Absent
   *  on older API deploys → treat as allowed. */
  personalPostingAllowed?: boolean;
}

/** Hook DNA score. Tier badge:
 *    "rules"    — Tier C floor (deterministic craft rules only)
 *    "industry" — Tier B blend (Tier C + cosine to industry archetype centroid)
 *    "personal" — Tier A blend (Tier C + cosine to per-business archetype; future)
 *  The composer surfaces the tier so users see when they're
 *  getting the floor vs personalised tiers. */
export interface HookScore {
  score: number;
  tier: "rules" | "industry" | "personal";
  breakdown: {
    length: number;
    opener: number;
    specificData: number;
    audienceNoun: number;
    activeVoice: number;
    rhythm: number;
  };
  signals: {
    wordCount: number;
    visibleChars: number;
    /** How the hook opens, in the labels the whole product shares (GG-6a): a figure is `number`, a how-to `how_to`; a contrarian or named-person opener reads `other`. */
    opener: "question" | "number" | "offer" | "problem" | "testimonial" | "how_to" | "news" | "other";
    hasSpecificNumber: boolean;
    hasAudienceNoun: boolean;
    isActiveOpening: boolean;
    firstLineChars: number;
  };
  suggestions: string[];
  /** Archetype match diagnostic — populated when Tier B / A fires.
   *  Surface in the composer hover so curious users can see
   *  "matched bfsi_india archetype, cosine 0.78 across 142 examples". */
  archetypeMatch?: {
    archetypeId: string;
    cohortId: string;
    cosineSimilarity: number;
    archetypeScore: number;
    exampleCount: number;
  };
}

/** Hook rewrite variant — matches `rewrite_hook_variants` skill output.
 *  `score` is the same Hook DNA scale as `HookScore.score`. `technique`
 *  is a short label the API returns describing the rewrite approach
 *  (data-led, contrarian, named decision-maker, etc.). */
export interface HookVariant {
  hook: string;
  score: number;
  technique: string;
}

export interface RewriteHookResponse {
  /** Echo of the input + its score, so the variant panel can show
   *  "your hook scored X" without a separate score-hook roundtrip. */
  original: { hook: string; score: number };
  /** Variants ranked best-first. May be shorter than the requested
   *  `count` if the AI returned near-duplicates that got deduped. */
  variants: HookVariant[];
}

/**
 * LinkedIn voice card surfaced to the composer. Narrow shape served by
 * `GET /v1/linkedin/content/voice-card` — audit fields + internal signals
 * stripped server-side; this is exactly what the panel needs.
 */
/** What `POST /v1/linkedin/content/voice-card/generate` answers when it was not refused. */
export type LearnVoiceResult =
  | { outcome: "learned"; version: number; generatedFrom: number; lastGeneratedAt: string }
  | { outcome: "too_few_posts"; minPosts: number };

export interface LinkedInVoiceCard {
  voice: {
    perspective: "first_person_singular" | "first_person_plural" | "third_person";
    tone: string[];
    formality: number;
    complexity: number;
    sentenceLength: "short" | "medium" | "long" | "mixed_short_and_medium" | "mixed";
    paragraphLength: "short" | "medium" | "long";
    usesRhetoricalQuestions: boolean;
    usesAnecdotes: boolean;
    usesData: boolean;
    dataStyle?: string;
    signaturePhrases: string[];
    avoidPhrases: string[];
    neverDoes: string[];
  };
  structure: {
    openingStyle: string;
    usesSubheadings: boolean;
    subheadingStyle?: string;
    closingStyle: string;
    hasTLDR: boolean;
    hasRecurringSection: boolean;
    recurringSectionName?: string;
    averageWordCount: number;
    wordCountRange: [number, number];
  };
  content: {
    niche: string;
    audience: string;
    audienceSophistication: "beginner" | "intermediate" | "expert";
    primaryAngle: string;
    primaryContentType: string;
    avoidTopics: string[];
  };
  version: number;
  /** Sample size the synthesis was generated from. Use as the "trained on N posts" signal. */
  generatedFrom: number;
  lastGeneratedAt: string;
}

/**
 * Audience Quality Score (AQS) result for one engager.
 * Tier badge:
 *   "rules"    — Tier C floor (frequency + recency + reactions; deterministic)
 *   "enriched" — Tier B (Tier C + LinkedIn People Search enrichment;
 *                 job title × seniority × ICP match; future)
 * Today every engager comes back tier:"rules". The panel renders the
 * badge so users see when the score is the deterministic floor vs the
 * enriched tier.
 */
export interface EngagerScore {
  actorUrn: string;
  actorType: "person" | "org";
  /** Name, headline and photo, when the server still had this actor in its
   *  24-hour decoration cache.
   *
   *  ★ABSENT IS ORDINARY, AND MORE OFTEN THAN ANYWHERE ELSE IN THIS FILE.
   *  Engagers are ranked over a 48-hour window while decorations expire at
   *  24, so the older half of a ranking has no name by construction.
   *  Render "A member" — never an error, never a retry, and never anything
   *  implying the person chose to be anonymous. */
  actorProfile?: LinkedInActorProfile;
  score: number;
  tier: "rules" | "enriched";
  breakdown: {
    frequency: number;
    recency: number;
    reactions: number;
  };
  signals: {
    commentCount: number;
    topLevelCount: number;
    totalReactions: number;
    daysSinceLastComment: number;
    lastCommentedAt: string;
    firstCommentedAt: string;
    lastCommentText: string;
    lastParentPostUrn: string;
    /** Composite URN of the engager's most recent comment — lets the panel
     *  reply to it (createComment parentComment) or react to it
     *  (createReaction). `""` for legacy rows synced before it was captured. */
    lastCommentUrn: string;
    /** Author URN of the post the engager's most recent comment landed on —
     *  lets the panel default "engage as the brand page" when it's an org post
     *  the user manages. `""` for legacy rows. */
    lastParentPostAuthorUrn: string;
    /** Reshares of the business's posts. Long-window ranking only — the
     *  48-hour view cannot know it, so absent there means "not counted",
     *  never zero. */
    repostCount?: number;
    /** Times they mentioned the Page in their own post. Long-window only. */
    mentionCount?: number;
  };
}

export interface EngagersResponse {
  engagers: EngagerScore[];
  /** Sum of commentCount across returned engagers — feeds the panel
   *  header's "N comments across M people" line. */
  totalComments: number;
  /** = engagers.length, surfaced so the UI doesn't recompute. */
  distinctActors: number;
  /** Echo of the lookback window the server actually used (after
   *  clamping the ?days query param). */
  lookbackDays: number;
  /** Whether the server is showing names AT ALL — the kill switch, not a
   *  statement about these particular engagers. False means the feature is
   *  off; true beside a nameless row means that row's decoration expired.
   *
   *  ★OPTIONAL, and that is not defensive padding: b2c and api deploy
   *  independently, so a b2c release can be live against an api that
   *  predates the field. Callers must test `=== false` rather than
   *  falsiness — reading "absent" as "off" would announce that names are
   *  switched off on a deployment where they simply are not implemented
   *  yet. */
  identityEnabled?: boolean;
  /** Always true. Names come from a 24-hour cache over a 48-hour ranking
   *  window, so a fully-named list is the exception, not the target. */
  namesAreBestEffort?: boolean;
  /** Which store answered. "recent" — comments in the last 48 hours, for the
   *  active Page. "long_window" — everyone seen in the window with their
   *  LIFETIME comment, repost and mention counts, across every Page. Absent on
   *  an api that predates the long window (it served "recent" then). */
  source?: "recent" | "long_window";
  totalReposts?: number;
  totalMentions?: number;
}

/** Shared TanStack Query cache key for the LinkedIn suggested-drafts
 *  surface. Producer: `onboarding/launch/page.tsx` writes the
 *  generate-from-profile response via `queryClient.setQueryData`.
 *  Consumer: `SuggestedDraftsPanel` on the LinkedIn dashboard reads
 *  from the same key. Lives in the api-client module so both
 *  consumers reach a neutral location (not a Next.js `_components`
 *  private folder). */
export const SUGGESTED_DRAFTS_QUERY_KEY = ["linkedin-suggested-drafts"] as const;

/** One per-category finding from the content-policy classifier. */
export interface PolicyFinding {
  category: string;
  verdict: "ok" | "warn" | "block";
  /** One-sentence rationale; empty for "ok". */
  rationale: string;
}

/**
 * Advisory result from `POST /v1/linkedin/content/check-policy` — the
 * proactive, pre-publish content-policy heads-up the composer chip
 * renders. The hard publish-time block still runs server-side on
 * publish; this is advisory only.
 *
 * `overall` is the RAW AI verdict (not the gate's mode-mapped
 * decision) so warn-level issues surface even though the default
 * publish posture would let them through. `checked` is false when the
 * AI gate soft-failed — the chip should render a neutral "couldn't
 * check" state, never a false "Policy: OK".
 */
export interface ComposerPolicyAdvisory {
  overall: "ok" | "warn" | "block";
  summary: string;
  findings: PolicyFinding[];
  issueCount: number;
  checked: boolean;
}

export const linkedInContentApi = {
  me: () => api.get<LinkedInIdentity>("/v1/linkedin/content/me"),

  /** Advisory content-policy pre-check for the composer chip. The route
   *  is rate-limited (429 on burst) and fail-soft, so callers should
   *  treat both a 429 and a thrown error as a transient "couldn't
   *  check" state — never surface it as a publish failure. */
  checkPolicy: (text: string, authorType?: "person" | "org") =>
    api.post<ComposerPolicyAdvisory>("/v1/linkedin/content/check-policy", {
      text,
      ...(authorType ? { authorType } : {}),
    }),

  publish: (body: PublishLinkedInPostInput) =>
    api.post<{ postId: string }>("/v1/linkedin/content/publish", body),

  scoreHook: (hook: string) =>
    api.post<HookScore>("/v1/linkedin/content/score-hook", { hook }),

  rewriteHook: (hook: string, count?: number) =>
    api.post<RewriteHookResponse>(
      "/v1/linkedin/content/rewrite-hook",
      count !== undefined ? { hook, count } : { hook },
    ),

  /** Fetch the auto-synthesised LinkedIn voice card. ApiError with
   *  `code: "NOT_FOUND"` (404) means "no card yet" — caller should
   *  render an empty state, not surface an error. */
  voiceCard: () =>
    api.get<LinkedInVoiceCard>("/v1/linkedin/content/voice-card"),

  /**
   * "Learn my voice again": re-read the business's published LinkedIn posts and write a new voice card, now. A CHARGED TASK the api gates itself
   * (no receipt is sent): a refusal, too few posts and a failed run charge nothing; one successful run is one charge. Editor or above. One run at a
   * time per business (409 ALREADY_RUNNING).
   */
  learnVoice: () => api.post<LearnVoiceResult>("/v1/linkedin/content/voice-card/generate"),

  /** AQS-ranked recent engagers for the active business. Server returns
   *  an empty `engagers` array (not 404) when no comments have been
   *  ingested yet, so the panel renders an empty state instead of an
   *  error. Omitting the params (or passing 0 / negative values) lets
   *  the server fall back to its own defaults (days=90, limit=25);
   *  only positive values are serialised. */
  engagers: (params?: { days?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (typeof params?.days === "number" && params.days > 0) {
      qs.set("days", String(params.days));
    }
    if (typeof params?.limit === "number" && params.limit > 0) {
      qs.set("limit", String(params.limit));
    }
    const q = qs.toString();
    return api.get<EngagersResponse>(
      `/v1/linkedin/content/engagers${q ? `?${q}` : ""}`,
    );
  },

  /** Resolve organization(s) by EXACT vanity handle (CMA E5) for the @mention
   *  typeahead. Returns 0+ matches; the composer maps each to a mention
   *  candidate (name → visible text, urn → segment urn). People search is
   *  unavailable (member data closed), so this is org-only. */
  orgLookup: (vanityName: string) =>
    api.get<{ organizations: LinkedInOrgLookupResult[] }>(
      `/v1/linkedin/content/org-lookup?vanityName=${encodeURIComponent(vanityName)}`,
    ),

  /** Generate N initial LinkedIn post drafts grounded in the active
   *  business's profile + voice card + cohort archetype. Persists each
   *  as a cnt_drafts row server-side and returns them in the response.
   *  Fires only when the merchant presses "Draft posts from my profile"
   *  (never on its own: it uses Peaks). Server clamps count to
   *  [1, 10]; defaults to 5 when omitted. */
  generateFromProfile: (count?: number) =>
    api.post<GenerateFromProfileResponse>(
      "/v1/linkedin/content/generate-from-profile",
      count !== undefined ? { count } : {},
      newActionKey(),
    ),

  /** Boost-this-post candidates. Read-only ranking of the business's
   *  recently-published posts by boost-worthiness (velocity + audience
   *  quality + Hook DNA + freshness). Server returns an empty
   *  candidates array (not 404) when no eligible posts exist; the
   *  panel renders an empty state. Default limit 10, max 25 server-side. */
  boostCandidates: (params?: { limit?: number }) => {
    const qs = new URLSearchParams();
    if (typeof params?.limit === "number" && params.limit > 0) {
      qs.set("limit", String(params.limit));
    }
    const q = qs.toString();
    return api.get<BoostCandidatesResponse>(
      `/v1/linkedin/content/boost-candidates${q ? `?${q}` : ""}`,
    );
  },

  /** Refresh this business's LinkedIn posts, engagement and comments now.
   *  Queues the same job the twice-daily cron runs and returns at once; the
   *  data lands in the feed a few seconds to a minute later. Throws an ApiError
   *  with `code: "SYNC_TOO_SOON"` (429) when one started in the last five
   *  minutes, or `"NOT_CONNECTED"` (404) with no active connection. */
  syncNow: () =>
    api.post<{ jobId: string; status: string }>("/v1/linkedin/content/sync", {}),

  /** The user's own PUBLISHED LinkedIn posts (personal + org), newest
   *  first, read from soc_linkedin_posts (the post-sync cron's output).
   *  Keyset pagination: pass the previous response's `nextCursor`. Server
   *  returns an empty array (not 404) when nothing's been synced yet, so
   *  the Feed tab renders an empty state. limit clamped ≤50 server-side. */
  feed: (params?: { limit?: number; cursor?: string; authorType?: "person" | "org" }) => {
    const qs = new URLSearchParams();
    if (typeof params?.limit === "number" && params.limit > 0) {
      qs.set("limit", String(params.limit));
    }
    if (params?.cursor) qs.set("cursor", params.cursor);
    if (params?.authorType) qs.set("authorType", params.authorType);
    const q = qs.toString();
    return api.get<LinkedInFeedResponse>(
      `/v1/linkedin/content/feed${q ? `?${q}` : ""}`,
    );
  },

  /**
   * Add a comment on a post as the member or an org page. `postUrn` is the
   * full `urn:li:share:*` / `urn:li:ugcPost:*`. Throws an ApiError with
   * `code: "RECONNECT_REQUIRED"` (403) when LinkedIn requires the engagement
   * (`_feed`) scopes the connection lacks — callers should surface a Reconnect
   * CTA rather than a generic failure.
   */
  createComment: (postUrn: string, body: CreateCommentInput) =>
    api.post<{ commentUrn: string }>(
      `/v1/linkedin/content/posts/${encodeURIComponent(postUrn)}/comments`,
      body,
    ),

  /**
   * Comments on a post — or, when `target` is a comment URN, that comment's
   * replies. LinkedIn serves both from one resource and nests exactly one
   * level, so there is no recursion to write in the UI.
   *
   * ★ON-DEMAND ONLY. Community Management Development tier allows ~500
   * requests/day for the whole app across every customer, so this is called
   * when a person opens a thread and never to pre-fill a list of posts.
   */
  comments: (target: string, params?: { count?: number; start?: number }) => {
    const qs = new URLSearchParams();
    if (typeof params?.count === "number") qs.set("count", String(params.count));
    if (typeof params?.start === "number") qs.set("start", String(params.start));
    const q = qs.toString();
    return api.get<LinkedInCommentPage>(
      `/v1/linkedin/content/posts/${encodeURIComponent(target)}/comments${q ? `?${q}` : ""}`,
    );
  },

  /** Replies on one comment. */
  commentReplies: (commentUrn: string, params?: { count?: number; start?: number }) => {
    const qs = new URLSearchParams();
    if (typeof params?.count === "number") qs.set("count", String(params.count));
    if (typeof params?.start === "number") qs.set("start", String(params.start));
    const q = qs.toString();
    return api.get<LinkedInCommentPage>(
      `/v1/linkedin/content/comments/${encodeURIComponent(commentUrn)}/replies${q ? `?${q}` : ""}`,
    );
  },

  /**
   * Who reacted to a post or comment, and with what.
   *
   * ★Reactor NAMES are best-effort. LinkedIn returns actor URNs here and
   * exposes no profile lookup for other members — identity arrives only
   * alongside a comments read — so a reactor is named only if they also
   * commented recently. Render a nameless reactor as normal, not as a gap.
   */
  reactions: (entityUrn: string, params?: { count?: number; start?: number }) => {
    const qs = new URLSearchParams();
    if (typeof params?.count === "number") qs.set("count", String(params.count));
    if (typeof params?.start === "number") qs.set("start", String(params.start));
    const q = qs.toString();
    return api.get<LinkedInReactionPage>(
      `/v1/linkedin/content/posts/${encodeURIComponent(entityUrn)}/reactions${q ? `?${q}` : ""}`,
    );
  },

  /**
   * The Community Feed — incoming comments, mentions and reposts.
   *
   * ★Reads Mongo on the server, never LinkedIn: every row arrived over
   * the webhook. So this is cheap to poll and cheap to leave open, unlike
   * the thread panel, which spends real API budget per call.
   */
  interactions: (params?: {
    filter?: string;
    cursor?: string;
    limit?: number;
    /** Narrow to one post — what the Library's per-card Reposts dialog asks.
     *  The Feed tab omits it and gets the whole-brand queue. */
    postUrn?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.filter) qs.set("filter", params.filter);
    if (params?.cursor) qs.set("cursor", params.cursor);
    if (params?.postUrn) qs.set("postUrn", params.postUrn);
    if (typeof params?.limit === "number") qs.set("limit", String(params.limit));
    const q = qs.toString();
    return api.get<LinkedInFeedPage>(
      `/v1/linkedin/content/interactions${q ? `?${q}` : ""}`,
    );
  },

  /** Mark a screenful as seen. Batched, and deliberately does NOT change
   *  reply status — reading a comment is not answering it. */
  markInteractionsSeen: (interactionUrns: string[]) =>
    api.post<{ marked: number }>("/v1/linkedin/content/interactions/seen", {
      interactionUrns,
    }),

  /** Snooze, assign or dismiss one interaction. */
  updateInteraction: (
    interactionUrn: string,
    body: { snoozedUntil?: string | null; assignedToId?: string | null; ignored?: boolean },
  ) =>
    api.patch<{ interactionUrn: string }>(
      `/v1/linkedin/content/interactions/${encodeURIComponent(interactionUrn)}`,
      body,
    ),

  /**
   * The Audience tab's four blocks.
   *
   * ★Reads our own rollup, never LinkedIn — so unlike the thread panel
   * this is cheap to poll and cheap to leave open.
   */
  audienceSummary: (days?: number) =>
    api.get<LinkedInAudienceSummary>(
      `/v1/linkedin/content/audience/summary${days ? `?days=${days}` : ""}`,
    ),

  /**
   * Follower demographics for one Company Page, lifetime mode (no interval).
   *
   * ★`orgPageId` IS REQUIRED. The route validates it before doing anything
   * else and 400s without it — so omitting it does not degrade the block,
   * it kills it: the fallback shown would read "you publish only to your
   * personal feed", which is a confident wrong answer rather than an
   * error. Demographics are per Page by construction; there is no
   * business-wide breakdown to fall back to.
   *
   * ★This one DOES hit LinkedIn, so it is fetched once per tab open and
   * never polled.
   */
  followerStats: (orgPageId: string) =>
    api.get<LinkedInFollowerStats>(
      `/v1/linkedin/content/analytics/followers?orgPageId=${encodeURIComponent(orgPageId)}`,
    ),

  /**
   * Draft a reply to one comment.
   *
   * ★A DRAFT. The server posts nothing and stores nothing — the text
   * comes back to a person looking at a text box, and the distance
   * between "drafted" and "sent" is them reading it. One call per press
   * of a button; never call this in a loop over a list.
   */
  suggestReply: (body: { commentText: string; postText?: string }) =>
    api.post<{ reply: string; rationale: string }>(
      "/v1/linkedin/content/suggest-reply",
      body,
    ),

  /** Per-reaction-type counts + comment summary for a post. The AUTHORITATIVE
   *  reaction breakdown — `reactions` above only returns the current page. */
  socialMetadata: (postUrn: string) =>
    api.get<LinkedInSocialMetadata>(
      `/v1/linkedin/content/posts/${encodeURIComponent(postUrn)}/social-metadata`,
    ),

  /** Edit a comment we authored. `author` picks the page to edit as; omit to
   *  edit as the signed-in member. */
  editComment: (commentUrn: string, body: { text: string; author?: LinkedInAuthor }) =>
    api.patch<{ commentUrn: string }>(
      `/v1/linkedin/content/comments/${encodeURIComponent(commentUrn)}`,
      body,
    ),

  /** Delete a comment.
   *
   *  `commentRef` may be the bare numeric id OR the composite comment URN —
   *  the server unpacks the thread from the URN when given one, which is
   *  what the thread panel has to hand. The author is a QUERY pair
   *  (`authorType`/`pageId`) rather than a body because DELETE carries none. */
  deleteComment: (postUrn: string, commentRef: string, author?: LinkedInAuthor) => {
    const qs = new URLSearchParams();
    if (author?.type === "org") {
      qs.set("authorType", "org");
      qs.set("pageId", author.pageId);
    }
    const q = qs.toString();
    return api.delete<{ deleted: boolean }>(
      `/v1/linkedin/content/posts/${encodeURIComponent(postUrn)}/comments/${encodeURIComponent(commentRef)}${q ? `?${q}` : ""}`,
    );
  },

  /**
   * React to a post OR a comment as the member or an org page. `entityUrn` is
   * the target's full URN — a post (`urn:li:share:*` / `urn:li:ugcPost:*`) or a
   * comment (`urn:li:comment:(...)`). Same `RECONNECT_REQUIRED` (403) contract
   * as createComment when the `_feed` scope is missing.
   */
  createReaction: (entityUrn: string, body: CreateReactionInput) =>
    api.post<{ reacted: boolean; reactionType: string }>(
      `/v1/linkedin/content/posts/${encodeURIComponent(entityUrn)}/reactions`,
      body,
    ),

  /**
   * Repurpose a piece of long-form text into a LinkedIn document "carousel"
   * (PDF, one AI-rendered slide per section). LONG-RUNNING — the server
   * generates an image per slide, so a 5-slide carousel can take 30–60s; the
   * caller should show a patient pending state. `newsletterText` must be ≥50
   * chars. Returns the published post id + slide/document metadata.
   */
  /**
   * STEP 1 of the carousel flow: generate the carousel PDF and stash it as a
   * temp object — does NOT publish, and makes no LinkedIn call (so a revoked
   * token doesn't block previewing). LONG-RUNNING (~30–60s — a slide image per
   * section). PRICED: five slide images in Peaks, shown to the merchant first (`quoteToken`). Returns a `previewUrl` to render + the `previewKey` to pass to
   * `publishCarousel`.
   */
  previewCarousel: (body: CarouselPreviewInput, quoteToken?: string) =>
    api.post<CarouselPreviewResult>(
      "/v1/linkedin/content/repurpose-newsletter-carousel/preview",
      body,
      // A priced task (CS-5b): the signed quote the merchant was shown travels as `x-peaks-quote`, and one key per click makes a retry one charge.
      { ...newActionKey(), ...(quoteToken ? { "x-peaks-quote": quoteToken } : {}) },
    ),

  /**
   * STEP 2: publish a previewed carousel to LinkedIn by its `previewKey`. The
   * server re-screens the (possibly edited) commentary, posts, and cleans up
   * the temp object. A 403 `RECONNECT_REQUIRED` / 400 `NOT_CONNECTED` means the
   * LinkedIn token needs a reconnect.
   */
  publishCarousel: (body: CarouselPublishInput) =>
    api.post<CarouselResult>(
      "/v1/linkedin/content/repurpose-newsletter-carousel/publish",
      body,
    ),
};

export interface CarouselPreviewInput {
  /** Long-form source to split into slides (≥50 chars). */
  newsletterText: string;
  newsletterDraftId?: string;
  newsletterTitle?: string;
  commentary?: string;
}

export interface CarouselPreviewResult {
  /** Opaque key for the stored preview PDF — pass to publishCarousel. */
  previewKey: string;
  /** Public URL to render the preview PDF for review. */
  previewUrl: string;
  slideCount: number;
  imagesGenerated: number;
  /** Server-derived post text above the carousel (editable before publish). */
  commentary: string;
  title: string;
}

export interface CarouselPublishInput {
  author: LinkedInAuthor;
  previewKey: string;
  commentary?: string;
  title?: string;
  visibility?: LinkedInVisibility;
}

export interface CreateCommentInput {
  author: LinkedInAuthor;
  text: string;
  /** Composite parent comment URN — set to reply to a comment, not the post. */
  parentCommentUrn?: string;
}

/** LinkedIn reaction types the API accepts (MAYBE is deprecated → excluded). */
export type LinkedInReactionType =
  | "LIKE"
  | "PRAISE"
  | "EMPATHY"
  | "INTEREST"
  | "APPRECIATION"
  | "ENTERTAINMENT";

export interface CreateReactionInput {
  author: LinkedInAuthor;
  reactionType: LinkedInReactionType;
}

export interface CarouselResult {
  postId: string;
  documentUrn: string;
  slideCount: number;
  imagesGenerated: number;
  /** False when the document upload didn't confirm AVAILABLE before posting
   *  (best-effort path) — the post may still be processing on LinkedIn. */
  documentAvailable: boolean;
}


/** A commenter's public profile, when LinkedIn decorated it.
 *
 *  ★24-hour data on the server, and OPTIONAL here. It is absent whenever
 *  identity is switched off or LinkedIn declined the decoration, so render
 *  its absence as "A member" — never as an error state. */
export interface LinkedInActorProfile {
  actorUrn: string;
  displayName?: string;
  headline?: string;
  pictureUrl?: string;
  vanityName?: string;
}

/** One comment in a thread. */
export interface LinkedInCommentDetail {
  /** LinkedIn's numeric comment id — what the delete path wants. */
  id: string;
  /** The composite `urn:li:comment:(...)`. Absent only when LinkedIn sent
   *  nothing to build it from; actions that key on a comment are hidden
   *  in that case rather than sending a URN that matches nothing. */
  commentUrn?: string;
  actor: string;
  /** Present when an org authored it — i.e. this is OUR page's comment. */
  agent?: string;
  /** May be empty for an image-only comment. */
  message: string;
  createdAt?: number;
  lastModifiedAt?: number;
  edited: boolean;
  likeCount: number;
  likedByUs: boolean;
  replyCount: number;
  parentCommentUrn?: string;
  objectUrn?: string;
  imageUrns: string[];
  actorProfile?: LinkedInActorProfile;
}

export interface LinkedInCommentPage {
  comments: LinkedInCommentDetail[];
  total?: number;
  /** Pass as `start` for the next page; absent = end of thread. */
  nextStart?: number;
  /** The kill switch: is commenter identity switched on at all? False means
   *  "we are not showing names", which is different from "nobody has one". */
  identityEnabled: boolean;
  /**
   * Whether LinkedIn actually expanded any actor on THIS page.
   *
   * ★FALSE IS NOT AN ERROR AND NOT THE SWITCH. LinkedIn resolves the
   * profile expansion through a service with its own per-day cap; when
   * that is spent the comments still arrive, each one carrying a refusal
   * marker instead of a profile. It is also false for a thread whose only
   * commenter is an organization, whose profile fields we deliberately do
   * not request — asking for them made LinkedIn refuse the expansion for
   * every human on the page too.
   *
   * Optional for the same reason as `identityEnabled` on
   * {@link EngagersResponse}: b2c and api deploy independently, so test
   * `=== false` rather than falsiness.
   */
  decorated?: boolean;
}

export interface LinkedInReaction {
  id: string;
  actor: string;
  reactionType: string;
  createdAt?: number;
  root?: string;
  actorProfile?: LinkedInActorProfile;
}

export interface LinkedInReactionPage {
  reactions: LinkedInReaction[];
  total?: number;
  nextStart?: number;
  identityEnabled: boolean;
  /** Always true — see `reactions` above on why most reactors are nameless. */
  reactorNamesAreBestEffort?: boolean;
}

/** Authoritative per-type reaction counts for a post. */
export interface LinkedInSocialMetadata {
  entity: string;
  commentsState?: string;
  reactions: Record<string, number>;
  totalReactions: number;
  commentCount: number;
  topLevelCommentCount: number;
}


/** One day of the Audience pulse. Days with no rollup row are ABSENT
 *  rather than zero — a day that was not measured is not a quiet day. */
export interface LinkedInPulsePoint {
  date: string;
  reactions: number;
  comments: number;
  reposts: number;
  mentions: number;
}

/**
 * The Audience tab's four blocks, from `ana_linkedin_community_daily`.
 *
 * ★Costs no LinkedIn requests — the hourly rollup wrote all of it before
 * the 48h sweep could reach the rows it came from. The consequence worth
 * rendering: the series begins the day the rollup first ran and cannot be
 * backfilled, which is what `coverageDays` is for.
 */
export interface LinkedInAudienceSummary {
  days: number;
  /** Distinct days in the window that actually have data. A 90-day chart
   *  holding 3 days is a young rollup, not a quiet Page. */
  coverageDays: number;
  pulse: LinkedInPulsePoint[];
  totals: {
    reactions: number;
    comments: number;
    reposts: number;
    mentions: number;
    reactionsByType: Record<string, number>;
  };
  responseHealth: {
    /** Null — not 0 — when nothing arrived to answer. */
    replyRate: number | null;
    medianFirstResponseMs: number | null;
    repliesSent: number;
    needsReplyOpen: number;
    oldestUnansweredMs: number | null;
  };
  engagers: { unique: number; new: number; returning: number };
  /**
   * What the community talked about.
   *
   * ★`classifiedDays` is its OWN coverage number, separate from
   * `coverageDays`. Classification is a second pass that costs an AI
   * call, can be switched off, and loses a day outright if the 48-hour
   * sweep reaches the words first — so a window can be fully counted and
   * barely classified. Rendering topics without saying which is the same
   * lie `coverageDays` exists to prevent.
   */
  conversation: {
    classifiedDays: number;
    topics: Array<{ label: string; count: number }>;
    sentiment: { positive: number; neutral: number; negative: number };
  };
}

/** One demographic bucket, with the label the api resolved for its URN.
 *  `label` falls back to the id when LinkedIn's taxonomy is unreachable. */
export interface LinkedInDemographicBucket {
  key: string;
  organic: number;
  label?: string;
}

export interface LinkedInFollowerStats {
  byDemographic: Record<string, LinkedInDemographicBucket[]> | null;
  series: Array<{ start: number; end?: number; organicGain: number; paidGain: number }> | null;
}

/** One row in the Community Feed. */
export interface LinkedInInteraction {
  id: string;
  kind: "comment" | "reaction" | "repost" | "mention";
  interactionUrn: string;
  parentPostUrn: string;
  parentCommentUrn?: string;
  actorUrn?: string;
  actorType?: "person" | "org";
  /** Absent once the 48h sweep has taken it — see `redacted`. */
  text?: string;
  occurredAt?: string;
  receivedAt: string;
  status: "new" | "needs_reply" | "replied" | "ignored";
  seenAt?: string;
  repliedAt?: string;
  replyCommentUrn?: string;
  firstResponseMs?: number;
  assignedToId?: string;
  snoozedUntil?: string;
  /** LinkedIn's 48-hour cap has passed and the member's words are gone.
   *  The row remains, and still records what we did about it. */
  redacted: boolean;
  /** Who did it, when we still have them in the 24-hour cache.
   *
   *  ★Absent is the ORDINARY case, not an error — the cache is filled only
   *  by comments reads, so a reposter (whose notification carries a URN
   *  and nothing else) usually has no decoration at all. Render the
   *  fallback, never an error state. */
  actorProfile?: LinkedInActorProfile;
}

export interface LinkedInFeedCounts {
  needsReply: number;
  unseen: number;
  mentions: number;
  reposts: number;
  /** How long the oldest unanswered comment has waited, ms. Null when
   *  nothing is waiting. */
  oldestUnansweredMs: number | null;
}

export interface LinkedInFeedPage {
  rows: LinkedInInteraction[];
  nextCursor: string | null;
  counts: LinkedInFeedCounts;
}

/** One published post in the LinkedIn Feed tab (GET /feed). */
export interface LinkedInFeedPost {
  /** soc_linkedin_posts._id hex. */
  id: string;
  content: string;
  /** LinkedIn's own post id/urn (for a "View on LinkedIn" deep link);
   *  null on rows synced before the id was captured. */
  linkedInPostId: string | null;
  authorType: "person" | "org" | null;
  /** Raw author URN — distinguishes the specific person/page. */
  authorUrn: string | null;
  /** ISO publish time; null only on malformed legacy rows. */
  publishedAt: string | null;
  /**
   * The post is gone from LinkedIn — deleted there, or through us.
   *
   * ★THE ROW IS STILL SERVED, DELIBERATELY. The engagement beside it is
   * already folded into the daily rollups and the per-actor aggregates, so
   * a card that silently vanished would take away the only explanation for
   * numbers that remain. Render it badged and inert; do not hide it, and
   * do not offer an action that can only 404.
   *
   * ★A boolean, not a date. The server knows when it NOTICED, which is not
   * when the post was deleted, and the two must never be conflated on a
   * screen. Optional because b2c and api deploy independently.
   */
  deletedFromLinkedIn?: boolean;
  performance: {
    impressions: number;
    likes: number;
    comments: number;
    shares: number;
    clicks: number;
  };
}

export interface LinkedInFeedResponse {
  posts: LinkedInFeedPost[];
  /** Pass back as `cursor` to fetch the next page; null = no more. */
  nextCursor: string | null;
}

/** One generated LinkedIn post draft returned by `generateFromProfile`.
 *  Mirrors the api's response shape exactly — `draftId` is the
 *  cnt_drafts._id the server inserted. A future drafts-list endpoint
 *  will let the b2c re-fetch persisted drafts after the in-memory
 *  cache clears (page refresh); for now the panel only surfaces drafts
 *  during the session in which they were generated. */
export interface SuggestedDraft {
  /** ObjectId hex of the cnt_drafts row the server persisted. */
  draftId: string;
  /** First 1-3 lines of the post (above the See-more cut). */
  hook: string;
  /** Remainder of the post body. */
  body: string;
  /** Generator-picked angle — narrow enum on the server. */
  angle:
    | "industry_insight"
    | "customer_story"
    | "thought_leadership"
    | "product_or_service_highlight"
    | "behind_the_scenes"
    | "trend_observation"
    | "founder_personal"
    | "data_point"
    | "lessons_learned"
    | "how_to_practical";
  /** Optional audience segment from the business's taxonomy this post
   *  was tuned for. Surface in a card subtitle when present. */
  audienceSegment?: string;
  /** Optional CTA the generator suggests appending. Kept out of body
   *  so the user can pick whether to include it without re-editing. */
  suggestedCta?: string;
  /** One-sentence reason the post fits — surfaces in a hover/tooltip. */
  rationale: string;
  /** Full Hook DNA score for the post's hook. */
  hookScore: HookScore;
}

/** One boost-this-post candidate returned by `boostCandidates`. Mirrors
 *  the api's response shape exactly. Surfaces the composite score, the
 *  four component breakdowns, the raw signals (likes/comments/shares,
 *  velocity, avg AQS, Hook DNA), and a human-readable rationale for
 *  the UI hover. */
export interface BoostCandidate {
  postId: string;
  linkedInPostUrn: string;
  authorUrn?: string;
  authorType?: "person" | "org";
  publishedAt: string;
  hoursSincePublished: number;
  hookExcerpt: string;
  score: number;
  breakdown: {
    velocity: number;
    audienceQuality: number;
    hookDna: number;
    freshness: number;
  };
  signals: {
    likes: number;
    comments: number;
    shares: number;
    engagement: number;
    velocity: number;
    distinctEngagers: number;
    avgAqsScore: number;
    hookScore: number;
    hookTier: "rules" | "industry" | "personal";
  };
  rationale: string;
  performanceLastUpdated?: string;
}

export interface BoostCandidatesResponse {
  candidates: BoostCandidate[];
  totalPostsConsidered: number;
  eligibleCount: number;
  /** True when the business has more eligible posts than the scorer's
   *  hard cap (currently 30). UI should render "showing top N most
   *  recent" so the user knows there's more. */
  truncated: boolean;
  filteredOut: {
    missingPerformance: number;
    missingContent: number;
    lowEngagement: number;
    tooFresh: number;
    tooStale: number;
  };
}

export interface GenerateFromProfileResponse {
  posts: SuggestedDraft[];
  metadata: {
    usedVoiceCard: boolean;
    voiceCardVersion?: number;
    /** Cohort IDs the business is currently matched to. Each post's
     *  hookScore.archetypeMatch.cohortId tells which one Tier B
     *  actually used for THAT post (may differ across posts in the
     *  batch). */
    businessCohortIds: string[];
    usedBusinessContext: boolean;
  };
}
