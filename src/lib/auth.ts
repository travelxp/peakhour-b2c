import { api, ApiError } from "./api";

export interface UserPreferences {
  dateFormat?: "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD" | "DD-MM-YY ddd";
  timezone?: string;
  currency?: string;
  language?: string;
  numberFormat?: string;
  /**
   * Chosen dashboard avatar as one `<family>:<variant>` token —
   * `monogram:amber`, `character:fox`. Typed as a bare string on purpose: the
   * variant set is artwork and grows, and a union here would have to be edited
   * in lockstep with the api's regex and the collection validator's. `null`
   * clears it. Resolve it through `resolveAvatar` in @/lib/avatars, which
   * falls back to the initials monogram for anything it does not recognise.
   */
  avatar?: string | null;
  /**
   * Which inbox alert emails this person wants (Inbox phase 1). Absent = on; only an explicit `false` switches one off. Saved
   * whole (all four keys): the api replaces the object. See @/lib/inbox-alerts.
   */
  inboxAlerts?: { needsHuman?: boolean; newLead?: boolean; badReview?: boolean; assigned?: boolean };
}

export interface AuthUser {
  _id: string;
  email: string;
  name: string | null;
  status?: string;
  emailVerified: boolean;
  mobileVerified: boolean;
  profileCompleted: boolean;
  preferences: UserPreferences | null;
}

export interface AuthOrg {
  _id: string;
  name: string;
  slug: string;
  businessCategory?: string | null;
  businessType?: string | null;
  onboarding?: { completed: boolean };
  currency?: string | null;
  /**
   * True for Peakhour's own platform organization (CX-1). NOT SENT BY THE API
   * YET: /v1/auth/me must add it (from PEAKHOUR_PLATFORM_ORG_ID) before the
   * connect confirm's platform warning can ever show.
   */
  isPlatformOrg?: boolean;
}

export interface OrgSummary {
  _id: string;
  name: string;
  slug: string;
  role: string;
}

export interface AuthBusiness {
  _id: string;
  name: string;
  slug: string;
  businessCategory?: string | null;
  businessType?: string | null;
  onboarding?: { completed: boolean };
  /** The one business currency (ISO 4217) the api resolves: store first, else product majority, else ad account. null = truly unknown. */
  currency?: string | null;
  /** The business's country (ISO-2) when the api sends it; the default number locale when the person chose none. */
  country?: string | null;
}

export interface BusinessSummary {
  _id: string;
  name: string;
  slug: string;
  businessCategory?: string | null;
  /**
   * Is this business covered by the org's plan? One Peakhour Suite plan
   * activates a fixed number of Businesses; the api assigns that coverage in
   * creation order and fails OPEN when no cap is configured.
   *
   * ★ABSENT MEANS COVERED, AND THAT DEFAULT IS DELIBERATE. The field is served
   * by a newer api than some deployed b2c builds talk to, and treating a
   * missing value as "locked" would put an upgrade wall in front of the only
   * workspace a customer has. Every read site therefore uses `!== false`.
   */
  planActive?: boolean;
}

export interface EntitlementLimits {
  maxPostsPerMonth?: number;
  maxAgentRunsPerDay?: number;
  maxConnectedChannels?: number;
  maxBusinesses?: number;
  maxSeats?: number;
  monthlyAdSpendCap?: number;
  maxAiTokensPerMonth?: number;
  /** Max LinkedIn company Pages a single business can have enabled for
   *  posting. Counted against `int_connections.config.capabilities.pages.enabledResourceIds`.
   *  Omitted = unlimited. Set per business by the API's plan-cap
   *  enforcement (PATCH /v1/integrations/linkedin_content/pages). */
  maxLinkedInPagesPerBusiness?: number;
}

/**
 * Computed entitlements snapshot for the active org. Mirrors
 * peakhour-api's `ComputedEntitlements` shape (services/entitlements/
 * compute.ts). Resolves features + integrations + limits from the
 * org's plan + active add-ons.
 *
 * `features[]` keys follow the cfg_features dotted.snake_case convention
 * (e.g., "linkedin.autonomy.l3", "audience.lookalike_pipe").
 * `integrations[]` keys follow flat snake_case matching cfg_integrations.key.
 */
export interface Entitlements {
  plan: string;
  planVersion: number;
  features: string[];
  integrations: string[];
  limits: EntitlementLimits;
  country?: string;
  currency?: string;
  computedAt: string;
  /**
   * Why the ACTIVE business is usable, served when `/me` resolved a business
   * (the api's `ComputedBusinessEntitlements`): `trial` (the first business on
   * its Suite trial), `paid` (its own line, or a contract), `none`
   * (padlocked, D19). An api older than P4.3a serves `free`. `plan-status`
   * reads it as the business's plan state, over the org-wide summary.
   */
  coverage?: string;
}

export interface MeResponse {
  user: AuthUser;
  org: AuthOrg | null;
  orgs: OrgSummary[];
  business: AuthBusiness | null;
  businesses: BusinessSummary[];
  /**
   * Active org's entitlements snapshot. Null when the user has no
   * active org (pre-onboarding) — UI should treat as "no features".
   * When the API has trouble computing (Mongo blip, missing plan
   * row), the field is null AND `entitlementsError: true` is also
   * set — gates stay locked, ops investigates via auth log.
   */
  entitlements: Entitlements | null;
  entitlementsError?: boolean;
}

export interface VerifyMagicResponse {
  user: AuthUser;
  hasOrg: boolean;
  redirectTo: string;
}

// ── Magic Link ──────────────────────────────────────────────────

/**
 * Pre-launch sign-in is invite-only. The magic-link endpoint returns an
 * `outcome` discriminator so the sign-in page can show the right card:
 *   sent       — eligible (active member or ops-approved partner); link sent.
 *   waitlisted — applied but not yet approved; tell them they're in line.
 *   not_found  — no waitlist row; point them at the launch-partner apply form.
 * `outcome` is optional for forward/backward-compat — absent is treated as
 * "sent" (the legacy always-send behavior). Restored to always-"sent" at GA.
 */
export type MagicLinkOutcome = "sent" | "waitlisted" | "not_found";

export async function sendMagicLink(
  email: string,
  opts?: {
    /** Same-origin path to return to after verify (e.g. the store-claim page). */
    returnTo?: string;
    /** Shopify claim context — admits a merchant's email through the pre-launch
     *  gate when the token is valid (server re-checks it). */
    shopifyClaim?: { store: string; token: string };
    wordpressClaim?: { site: string; token: string };
  },
): Promise<{ outcome?: MagicLinkOutcome; message: string }> {
  return api.post<{ outcome?: MagicLinkOutcome; message: string }>(
    "/v1/auth/magic-link",
    {
      email,
      ...(opts?.returnTo ? { returnTo: opts.returnTo } : {}),
      ...(opts?.shopifyClaim ? { shopifyClaim: opts.shopifyClaim } : {}),
      ...(opts?.wordpressClaim ? { wordpressClaim: opts.wordpressClaim } : {}),
    },
  );
}

/** The grant's response. See {@link signInWithPassword}. */
export interface TestLoginResult {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  user: { _id: string; email: string; name: string | null; profileCompleted: boolean };
  orgId: string;
  businessId: string | null;
  redirectTo: string;
  /** Minted alongside the session cookies, because setting them arms csrfGuard. */
  csrfToken: string;
  credential: { label: string; expiresAt: string };
}

/**
 * Reviewer password sign-in — the dev-only grant.
 *
 * ★Exists because every platform that certifies us (LinkedIn, Meta, Google,
 * TikTok, Shopify) asks for a username and password a stranger can use in an
 * incognito window, and will not accept "we'll forward the magic link to you".
 *
 * ⚠️★The server refuses this outright on production. The environment decides;
 * there is no opt-in flag on either side that could change that, and nothing the
 * UI does about visibility is a boundary.
 *
 * ★A 401 here means WRONG PASSWORD, never "token expired", and the API counts
 * failed attempts against a ten-attempt lockout — which is why `api.ts` excludes
 * this path from the auto-refresh retry (`skipsAuthRetry`). A caller that
 * reimplements the request must do the same or each typo costs two attempts.
 */
export async function signInWithPassword(
  email: string,
  password: string,
): Promise<TestLoginResult> {
  return api.post<TestLoginResult>("/v1/auth/test-login", { email, password });
}

export async function verifyMagicLink(
  token: string,
  uid: string
): Promise<VerifyMagicResponse> {
  return api.get<VerifyMagicResponse>(
    `/v1/auth/verify-magic?token=${encodeURIComponent(token)}&uid=${encodeURIComponent(uid)}`
  );
}

// ── Profile ─────────────────────────────────────────────────────

export async function updateProfile(data: {
  name: string;
  mobile?: string;
  /** A null value clears that preference (the api unsets it); an absent key leaves it alone. */
  preferences?: { [K in keyof UserPreferences]?: UserPreferences[K] | null };
}): Promise<{ user: { name: string; mobile: string | null; profileCompleted: boolean; preferences: UserPreferences | null } }> {
  return api.put<{ user: { name: string; mobile: string | null; profileCompleted: boolean; preferences: UserPreferences | null } }>("/v1/auth/profile", data);
}

// ── OTP ─────────────────────────────────────────────────────────

export async function sendOtp(
  mobile: string
): Promise<{ message: string }> {
  return api.post<{ message: string }>("/v1/auth/otp/send-otp", { mobile });
}

export async function verifyOtp(
  mobile: string,
  otp: string
): Promise<{ mobileVerified: boolean }> {
  return api.post<{ mobileVerified: boolean }>("/v1/auth/otp/verify-otp", {
    mobile,
    otp,
  });
}

// ── Session ─────────────────────────────────────────────────────

export async function getMe(): Promise<MeResponse> {
  return api.get<MeResponse>("/v1/auth/me");
}

export async function refreshTokens(): Promise<{ user: AuthUser }> {
  return api.post<{ user: AuthUser }>("/v1/auth/refresh");
}

/** ★The api's own "unauthorised", read from its JSON. A 401 page from a proxy, a firewall or deployment protection says nothing. */
const sessionOver = (err: unknown) => err instanceof ApiError && err.status === 401 && err.code === "UNAUTHORIZED";

/** A request that has not answered in 10 s counts as failed. */
const inTime = (request: Promise<unknown>) =>
  new Promise((done, fail) => {
    setTimeout(fail, 10_000);
    request.then(done, fail);
  });

/** Resolves only when the session is over. A throw means the cookie may still be live, so say so. */
export async function logout(): Promise<void> {
  try {
    await inTime(api.post("/v1/auth/logout"));
  } catch (err) {
    if (sessionOver(err)) return;
    // The api may have done it and only the answer was lost: ask. Signed out, then; still named or no answer, a failure.
    try {
      await inTime(getMe());
    } catch (e) {
      if (sessionOver(e)) return;
    }
    throw err;
  }
}

// ── Orgs ────────────────────────────────────────────────────────

export async function getOrgs(): Promise<{ orgs: OrgSummary[] }> {
  return api.get<{ orgs: OrgSummary[] }>("/v1/auth/orgs");
}

export async function switchOrg(
  orgId: string
): Promise<{ org: AuthOrg }> {
  return api.post<{ org: AuthOrg }>("/v1/auth/orgs/switch-org", { orgId });
}

// ── Businesses ─────────────────────────────────────────────────

export async function getBusinesses(): Promise<BusinessSummary[]> {
  return api.get<BusinessSummary[]>("/v1/auth/businesses");
}

export async function switchBusiness(
  businessId: string
): Promise<{ _id: string; name: string }> {
  return api.post<{ _id: string; name: string }>("/v1/auth/businesses/switch", { businessId });
}

// ── Team Management ─────────────────────────────────────────

export interface TeamMember {
  userId: string;
  email: string;
  name: string | null;
  role: string;
  lastLoginAt: string | null;
  isOwner: boolean;
  /** Which queues this person is told about (Support, Sales, Content, Owner). Absent or empty = none chosen. */
  areas?: MemberArea[];
}

export type MemberArea = "support" | "sales" | "content" | "owner";

export interface PendingInvite {
  email: string;
  role: string;
  /** The areas the person joins with (Settings > Team). Absent on an invite sent before areas. */
  areas?: MemberArea[];
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
}

/** How an area is told about its queue: at once, or one summary a day at `at` ("09:00", "18:30") in the business time zone. */
export type AreaTell = { mode: "now" } | { mode: "daily"; at: string };

export interface TeamAreaRow {
  area: MemberArea;
  label: string;
  /** What the area covers in the merchant's words (empty for Content, whose queues are named in `queues`). */
  covers: string;
  queues: Array<{ label: string; href: string }>;
  people: Array<{ userId: string; name: string; email?: string }>;
  /** Nobody holds the area, so its queue goes to the org owner. */
  coveredByOwner: boolean;
  /** How the area is told. Absent for Content: it has no alert to time, so the page offers no setting for it. */
  tell?: AreaTell;
}

export interface TeamAreasAnswer {
  areas: TeamAreaRow[];
  owner: { userId: string; name: string } | null;
  /** The business time zone, null when the business has none or it cannot be read. See `timeZoneInForce` for the clock a daily summary really keeps. */
  timeZone: string | null;
  /** ★The zone a daily summary is really sent in: the business's own, or India time when it has none (the api's fallback). The page names THIS one and never guesses. */
  timeZoneInForce?: string;
  /** True when `timeZoneInForce` is the fallback because the business has no readable zone. */
  zoneIsFallback?: boolean;
  /** The business zone could not be read (a failed read or a name the runtime does not know): said so, with a retry, never "no zone set". */
  timeZoneUnreadable?: true;
  defaultDailyAt: string;
}

export async function getTeamMembers(): Promise<{ members: TeamMember[] }> {
  return api.get<{ members: TeamMember[] }>("/v1/auth/team/members");
}

export async function inviteTeamMember(
  email: string,
  role: string,
  areas: MemberArea[] = []
): Promise<{ message: string; email: string; role: string; areas: MemberArea[]; expiresAt?: string }> {
  return api.post("/v1/auth/team/invite", { email, role, ...(areas.length > 0 ? { areas } : {}) });
}

export async function getTeamAreas(): Promise<TeamAreasAnswer> {
  return api.get<TeamAreasAnswer>("/v1/auth/team/areas");
}

export async function updateAreaTelling(area: MemberArea, tell: AreaTell): Promise<{ area: MemberArea; tell: AreaTell }> {
  return api.put<{ area: MemberArea; tell: AreaTell }>(`/v1/auth/team/areas/${area}/telling`, tell);
}

export async function getPendingInvites(): Promise<{ invites: PendingInvite[] }> {
  return api.get<{ invites: PendingInvite[] }>("/v1/auth/team/pending-invites");
}

export async function revokeInvite(email: string): Promise<{ message: string }> {
  return api.delete<{ message: string }>(
    `/v1/auth/team/invite/${encodeURIComponent(email)}`
  );
}

export async function resendInvite(email: string): Promise<{ message: string; email: string; expiresAt?: string }> {
  return api.post<{ message: string; email: string; expiresAt?: string }>(
    `/v1/auth/team/invite/${encodeURIComponent(email)}/resend`,
    {}
  );
}

export async function updateMemberRole(
  userId: string,
  role: string
): Promise<{ message: string }> {
  return api.put<{ message: string }>(`/v1/auth/team/members/${userId}/role`, {
    role,
  });
}

export async function updateMemberAreas(userId: string, areas: MemberArea[]): Promise<{ areas: MemberArea[] }> {
  return api.put<{ areas: MemberArea[] }>(`/v1/auth/team/members/${userId}/areas`, { areas });
}

export async function removeMember(
  userId: string
): Promise<{ message: string }> {
  return api.delete<{ message: string }>(`/v1/auth/team/members/${userId}`);
}

export async function acceptInvite(
  token: string,
  email: string
): Promise<{ status: string; message: string; orgId?: string; email?: string; orgName?: string }> {
  return api.post("/v1/auth/team/accept-invite", { token, email });
}
