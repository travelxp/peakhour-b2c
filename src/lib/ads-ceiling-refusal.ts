/**
 * GM-2: where a refused ad create is fixed.
 *
 * The api refuses a create over the plan's budget with a 409 `BUDGET_ENVELOPE_EXCEEDED` and says WHY in `error.details`
 * (`noMandate`, `noTimeZone`, `noExchangeRate`, or none of them for "over the ceiling"). The message says what is wrong; this
 * says where to go. ONE mapping, shared by the Meta, Google, LinkedIn and X create dialogs, so they cannot drift apart.
 */
import { CAMPAIGNS_ROUTE, GROWTH_HOME } from "@/lib/growth-v2-nav";

const AUTONOMY_ROUTE = "/dashboard/settings/autonomy";

export const CEILING_REFUSAL_CODE = "BUDGET_ENVELOPE_EXCEEDED";

export interface CeilingRefusalFix {
  label: string;
  href: string;
  /** NC-3: the campaigns the api named as holding the budget, each linking to its channel tab of Ad campaigns. */
  committed?: CommittedCampaignLink[];
}

export interface CommittedCampaignLink {
  /** "LinkedIn · TEST CAMPAIGN · paused" */
  label: string;
  href: string;
}

const PLATFORM_LABEL: Record<string, string> = { meta: "Meta", google: "Google", x: "X", linkedin: "LinkedIn" };

/** The campaigns a ceiling refusal names (`details.committedCampaigns`, NC-3), as links; [] when the api sent none or something unreadable. */
export function committedCampaignLinks(details: unknown): CommittedCampaignLink[] {
  const list = details && typeof details === "object" ? (details as { committedCampaigns?: unknown }).committedCampaigns : undefined;
  if (!Array.isArray(list)) return [];
  const out: CommittedCampaignLink[] = [];
  for (const raw of list) {
    const c = raw as { platform?: unknown; name?: unknown; status?: unknown } | null;
    if (!c || typeof c.platform !== "string" || !Object.hasOwn(PLATFORM_LABEL, c.platform)) continue;
    const name = typeof c.name === "string" && c.name.trim() !== "" ? c.name.trim() : "Unnamed campaign";
    const status = typeof c.status === "string" && c.status !== "" ? ` · ${c.status}` : "";
    out.push({ label: `${PLATFORM_LABEL[c.platform]} · ${name}${status}`, href: `${CAMPAIGNS_ROUTE}?channel=${c.platform}` });
  }
  return out;
}

/**
 * The one button for a refusal, or `undefined` when there is none to give: any other code, or a missing exchange rate (nothing
 * the merchant can change; the message is enough). `details` is `ApiError.details`, whatever shape it has.
 */
export function ceilingRefusalFix(code: string | undefined | null, details: unknown): CeilingRefusalFix | undefined {
  if (code !== CEILING_REFUSAL_CODE) return undefined;
  const d = details && typeof details === "object" ? (details as Record<string, unknown>) : {};
  if (d.noTimeZone === true) return { label: "Open Rules", href: AUTONOMY_ROUTE };
  if (d.noMandate === true) return { label: "Set up Growth", href: GROWTH_HOME };
  if (d.noExchangeRate === true) return undefined;
  // Over the ceiling. The monthly ceiling is edited on Rules (its "Your plan" card); Goals only splits it between goals.
  const committed = committedCampaignLinks(d);
  return { label: "Change ceiling", href: AUTONOMY_ROUTE, ...(committed.length > 0 ? { committed } : {}) };
}

/** The same, from whatever an error handler caught. */
export function ceilingRefusalFixOf(err: unknown): CeilingRefusalFix | undefined {
  const e = err as { code?: unknown; details?: unknown } | null | undefined;
  return ceilingRefusalFix(typeof e?.code === "string" ? e.code : undefined, e?.details);
}
