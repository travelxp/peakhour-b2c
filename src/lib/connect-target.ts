/**
 * Where a connect lands, in words (CX-1).
 *
 * The api attaches an OAuth / Embedded Signup connection to the session's
 * active organization and business, and nothing on screen said which that
 * was at the moment of connecting. A tester meant to connect Table Story and
 * attached her personal Page to the Peakhour Platform org instead. Every
 * connect entry point now states its target from these helpers, so the
 * wording cannot drift between channels.
 */

/** The active workspace, as /me reports it. */
export interface ConnectTarget {
  businessName: string | null;
  orgName: string | null;
  /** True when the active organization is Peakhour's own platform organization. */
  platformOrg: boolean;
}

/** What the confirm step says about Peakhour's own platform organization. */
export const PLATFORM_ORG_WARNING =
  "This is Peakhour's own platform organization, not a merchant. Connect here only for Peakhour's own channels.";

/** The names to put in bold, with a neutral stand-in when /me has not said. */
export function connectTargetNames(t: ConnectTarget): { business: string; org: string } {
  return { business: t.businessName ?? "this business", org: t.orgName ?? "this organization" };
}

/** The toast after a connect lands: names the business. */
export function connectedToastMessage(providerName: string, businessName: string | null | undefined): string {
  return businessName ? `${providerName} connected to ${businessName}.` : `${providerName} connected.`;
}

/** The toast after a workspace switch. */
export function switchedToastMessage(businessName: string | null | undefined, orgName: string | null | undefined): string {
  if (businessName && orgName) return `Now working in ${businessName} (${orgName})`;
  return `Now working in ${businessName ?? orgName ?? "your workspace"}`;
}

/** The event the "Switch business" link raises; the sidebar's WorkspaceSwitcher opens on it. */
export const OPEN_WORKSPACE_SWITCHER_EVENT = "peakhour:open-workspace-switcher";
