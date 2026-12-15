import type { SettingRow } from "@/lib/channel-settings-spec";

/**
 * Which Instagram and Facebook ad settings the plan's goal allows (G1b). The api refuses the rest in preflight; the editor hides or disables them first, with the reason.
 *   Flexible format          Sales goal only (Meta: OUTCOME_SALES and OUTCOME_APP_PROMOTION).
 *   Instant form, Conversion location "Instant form"   Leads goal only (Meta: OUTCOME_LEADS with LEAD_GENERATION).
 */
const SALES_GOALS = ["orders", "win_back"];
const LEADS_GOALS = ["leads"];

const FORM_KEYS = new Set(["instant_form", "instant_form_fields", "instant_form_privacy_url", "instant_form_thank_you_title", "instant_form_thank_you_body"]);

/** The rows that write an ad. A boosted post is shown as it stands, so with one chosen they do not apply (the api refuses them too: BOOST_ROWS_NOT_USED). */
const BOOST_UNUSED_KEYS = new Set(["primary_texts", "headlines", "descriptions", "cta", "url_tags", "enhancements", "landing_link"]);

/** Why a whole row is not offered for this goal, or null when it is. `boosting` is true when the plan has an existing post chosen to boost. */
export function rowBlockedReason(channel: string, rowKey: string, goal: string, boosting = false): string | null {
  if (channel !== "meta") return null;
  if (boosting && BOOST_UNUSED_KEYS.has(rowKey)) return "A boosted post is shown as it is, with its own text, picture and button. Clear the post to change this.";
  if (rowKey === "boost_post" && goal !== "boost_post") return "A post to boost goes with the goal Boost a post.";
  if (FORM_KEYS.has(rowKey) && !LEADS_GOALS.includes(goal)) return "An instant form is only available when the goal is Leads.";
  return null;
}

/** The row with the options this goal cannot use taken out. */
export function rowForGoal(channel: string, row: SettingRow, goal: string): SettingRow {
  if (channel !== "meta" || !row.options) return row;
  if (row.key === "format" && !SALES_GOALS.includes(goal)) return { ...row, options: row.options.filter((o) => o.value !== "flexible") };
  if (row.key === "destination_type") {
    return { ...row, options: row.options.filter((o) => (o.value !== "ON_AD" || LEADS_GOALS.includes(goal)) && (o.value !== "ON_POST" || goal === "boost_post")) };
  }
  return row;
}
