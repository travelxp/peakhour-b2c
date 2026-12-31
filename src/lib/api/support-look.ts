import { api } from "@/lib/api";

/** The merchant's side of "See as merchant" (peakhour-api routes/feedback `/:id/look`, services/support-look/view.ts). */
export interface TicketLook {
  state: "none" | "asked" | "allowed" | "refused" | "ended";
  ticketOpen: boolean;
  reason?: string;
  askedAt?: string;
  allowedByName?: string;
  allowedAt?: string;
  allowedUntil?: string;
  looks: Array<{ from: string; to: string | null; pages: string[] }>;
}
export interface AllowedLook {
  ticketId: string;
  ticketNumber: string | null;
  allowedByName: string;
  allowedAt: string;
  allowedUntil: string;
}
export const supportLookApi = {
  ticket: (id: string) => api.get<TicketLook>(`/v1/feedback/${id}/look`),
  answer: (id: string, action: "allow" | "stop") => api.post<TicketLook>(`/v1/feedback/${id}/look`, { action }),
  allowed: () => api.get<{ allowed: AllowedLook[] }>("/v1/feedback/look"),
};
