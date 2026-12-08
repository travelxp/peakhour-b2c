import { api, newActionKey } from "@/lib/api";

/**
 * The Leads acts (`/v1/leads/*`). The leads themselves are `sup_inbox` rows read through `inboxApi`; this client is only what a person DOES with
 * one: send a test lead, give it to a teammate, say what it may be worth, draft and send a reply, group them by company.
 */

export interface TestLeadResult {
  ok: true;
  leadId: string;
  /** The alert reached at least one owner or admin. */
  delivered: boolean;
  outcome: string;
  /** One plain sentence for the page. */
  message: string;
}

export interface LeadCompanyGroup {
  key: string;
  name: string;
  domain: string | null;
  leads: number;
  open: number;
  value: number | null;
  valuedLeads: number;
  lastAt: string | null;
  leadIds: string[];
}

export interface LeadCompaniesResponse {
  companies: LeadCompanyGroup[];
  ungrouped: number;
  truncated: boolean;
}

export interface LeadReplyDraft {
  reply: string;
  rationale: string;
  chargedCredits: number;
}

export interface SiteFormInfo {
  endpoint: string;
  honeypot: string;
  fields: string[];
  example: string;
}

/** The rate-card use case a reply draft is priced on. The price is read from the rate card, never typed here. */
export const LEAD_DRAFT_USE_CASE = "leads.suggest_reply";

export const leadsApi = {
  /** Free. Files a flagged test lead and delivers it through the team's alert route. */
  testLead: () => api.post<TestLeadResult>("/v1/leads/test", {}),
  /** `userId: null` takes the lead back. */
  assign: (id: string, userId: string | null) => api.post<{ assigneeId: string | null; changed: boolean }>(`/v1/leads/${id}/assign`, { userId }),
  /** A person's own figure, two decimals; `null` clears it. */
  setValue: (id: string, value: number | null) => api.put<{ value: number | null }>(`/v1/leads/${id}/value`, { value }),
  /** PRICED. Sends and stores nothing. */
  draftReply: (id: string) => api.post<LeadReplyDraft>(`/v1/leads/${id}/reply/draft`, {}),
  /** Email only. `text` is always what a person pressed Send on. */
  sendReply: (id: string, text: string, subject?: string) =>
    api.post<{ sentTo: "email"; status: "waiting_on_customer" }>(`/v1/leads/${id}/reply`, { text, ...(subject ? { subject } : {}) }, newActionKey()),
  companies: () => api.get<LeadCompaniesResponse>("/v1/leads/companies"),
  /** Free. Adds the company to Leads; nobody is contacted. */
  startFromCompany: (name: string, domain?: string) => api.post<{ leadId: string; created: boolean }>("/v1/leads/companies/start", { name, ...(domain ? { domain } : {}) }),
  /** Admin. The address a website contact form posts to. */
  siteForm: () => api.post<SiteFormInfo>("/v1/leads/site-form", {}),
};
