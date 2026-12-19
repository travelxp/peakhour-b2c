import { api } from "@/lib/api";
import type { StaffListParams, StaffMember, StaffTicketDetail, StaffTicketList, TicketOutcome, TicketUrgency } from "./support";

/** The staff queue's calls (CMS surface). Apart from support.ts because only the CMS pages use them, never the Console shell. */
const staffBase = "/v1/cms/support";

export const staffSupportApi = {
  list: (p: StaffListParams) => {
    const params: Record<string, string> = { tab: p.tab };
    if (p.q?.trim()) params.q = p.q.trim();
    if (p.category) params.category = p.category;
    if (p.urgency) params.urgency = p.urgency;
    if (p.cursor) params.cursor = p.cursor;
    return api.get<StaffTicketList>(`${staffBase}/tickets`, params);
  },
  detail: (id: string) => api.get<StaffTicketDetail>(`${staffBase}/tickets/${id}`),
  staff: () => api.get<StaffMember[]>(`${staffBase}/staff`),
  take: (id: string) => api.post<unknown>(`${staffBase}/tickets/${id}/take`, {}),
  patch: (id: string, body: { assignedToId?: string | null; urgency?: TicketUrgency; status?: "working" | "waiting" }) => api.patch<unknown>(`${staffBase}/tickets/${id}`, body),
  message: (id: string, body: { body: string; audience: "customer" | "team"; waitForCustomer?: boolean; attachmentIds?: string[] }) => api.post<unknown>(`${staffBase}/tickets/${id}/messages`, body),
  done: (id: string, body: { outcome: TicketOutcome; note?: string; duplicateOfId?: string }) => api.post<unknown>(`${staffBase}/tickets/${id}/done`, body),
  link: (id: string, duplicateOfId: string) => api.post<unknown>(`${staffBase}/tickets/${id}/link`, { duplicateOfId }),
  setKnown: (id: string, body: { title: string; active: boolean }) => api.put<unknown>(`${staffBase}/tickets/${id}/known`, body),
  analyze: (id: string) => api.post<unknown>(`${staffBase}/tickets/${id}/analyze`, {}),
  attachmentUrl: (id: string) => api.get<{ url: string; expiresAt: string }>(`${staffBase}/attachments/${id}/url`),
};
