/**
 * Connected accounts, grouped the way the Console page reads (rows 47): Needs fixing first, Store, Social and messaging, Ads,
 * Website and Google, Email, Not connected. A pure function of the rows the page already holds.
 */
import { isRecoverableStatus } from "@/lib/integration-card-state";

export type AccountGroup = "fix" | "store" | "social" | "ads" | "web" | "email" | "none";

export const ACCOUNT_GROUPS: ReadonlyArray<{ key: AccountGroup; label: string }> = [
  { key: "fix", label: "Needs fixing first" },
  { key: "store", label: "Store" },
  { key: "social", label: "Social and messaging" },
  { key: "ads", label: "Ads" },
  { key: "web", label: "Website and Google" },
  { key: "email", label: "Email" },
  { key: "none", label: "Not connected" },
];

interface Row {
  provider: string;
  category: string;
  connected: boolean;
  status?: string;
}

/** The home group of a provider, ignoring whether it is connected. */
export function homeGroup(row: Pick<Row, "provider" | "category">): Exclude<AccountGroup, "fix" | "none"> {
  const p = row.provider;
  if (p === "google_ads" || p === "meta_ads" || p === "linkedin_ads" || p === "tiktok_ads" || p === "x_ads" || p.endsWith("_ads")) return "ads";
  if (p === "google_analytics" || p === "google_search_console" || p === "google_business_profile" || p === "wordpress") return "web";
  if (row.category === "ecommerce") return "store";
  if (row.category === "newsletter") return "email";
  if (row.category === "cms" || row.category === "analytics") return "web";
  if (row.category === "advertising") return "ads";
  return "social";
}

/** A connection that holds a token the provider no longer accepts: it goes to the top. */
export function needsFixing(row: Pick<Row, "status">): boolean {
  return isRecoverableStatus(row.status);
}

export function groupOf(row: Row): AccountGroup {
  if (needsFixing(row)) return "fix";
  if (!row.connected) return "none";
  return homeGroup(row);
}

/** Rows split into the page's groups, in order; empty groups are left out. */
export function groupAccounts<T extends Row>(rows: T[]): Array<{ key: AccountGroup; label: string; rows: T[] }> {
  return ACCOUNT_GROUPS.map((g) => ({ ...g, rows: rows.filter((r) => groupOf(r) === g.key) })).filter((g) => g.rows.length > 0);
}
