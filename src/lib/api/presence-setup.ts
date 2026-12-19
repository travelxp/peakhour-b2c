import { api } from "@/lib/api";
import type { CreateAnswer, SetupDraftView, SetupHit, SetupView, VerificationRead } from "@/lib/presence-setup";

/**
 * `/v1/presence/setup/*`: the path onto a network for a business that is not on it yet. Every call names the network (`?network=`) when the page
 * knows it; the api otherwise picks the first network that offers any step. Creating a place and asking for a check are an admin's; the api refuses an
 * editor with 403, which a screen shows as it is.
 */
export interface DraftEdit {
  name?: string;
  category?: { id: string; label: string } | { id: null; label: string } | null;
  address?: { line1?: string; line2?: string; city?: string; region?: string; country?: string; postalCode?: string };
  serviceAreaOnly?: boolean;
  serviceAreas?: string[];
  phone?: string;
  website?: string;
  description?: string;
  mediaIds?: string[];
}

const q = (network?: string) => (network ? `?network=${encodeURIComponent(network)}` : "");
const body = (network: string | undefined, b: object = {}) => (network ? { network, ...b } : b);

export const presenceSetupApi = {
  view: (network?: string) => api.get<SetupView>(`/v1/presence/setup${q(network)}`),
  find: (network: string | undefined, b: { name: string; address?: string; country?: string }) =>
    api.post<{ find: { hits: SetupHit[] } }>("/v1/presence/setup/find", body(network, b)),
  answer: (network: string | undefined, b: { decision: "mine"; ref: string } | { decision: "none" }) => api.post<unknown>("/v1/presence/setup/find/answer", body(network, b)),
  seed: (network?: string) => api.post<{ draft: SetupDraftView }>("/v1/presence/setup/draft/seed", body(network)),
  edit: (network: string | undefined, b: DraftEdit) => api.put<{ draft: SetupDraftView }>("/v1/presence/setup/draft", body(network, b)),
  confirm: (network?: string) => api.post<{ draft: SetupDraftView }>("/v1/presence/setup/draft/confirm", body(network)),
  categories: (network: string | undefined, country: string, query: string) =>
    api.get<{ items: Array<{ id: string; label: string }> }>(`/v1/presence/setup/categories?country=${encodeURIComponent(country)}&q=${encodeURIComponent(query)}${network ? `&network=${encodeURIComponent(network)}` : ""}`),
  create: (network?: string) => api.post<CreateAnswer>("/v1/presence/setup/place/create", body(network, { confirm: true })),
  link: (network: string | undefined, ref: string) => api.post<{ ref: string }>("/v1/presence/setup/place/link", body(network, { ref })),
  linked: (network?: string) => api.post<{ linked: boolean }>("/v1/presence/setup/place/linked", body(network)),
  verification: (network?: string) => api.get<{ verification: VerificationRead | null }>(`/v1/presence/setup/verification${q(network)}`),
  start: (network: string | undefined, b: { method: string; email?: string; phone?: string }) => api.post<{ method: string; requestedAt: string; expectedBy: string | null }>("/v1/presence/setup/verification/start", body(network, b)),
  complete: (network: string | undefined, code: string) => api.post<{ verified: boolean }>("/v1/presence/setup/verification/complete", body(network, { code })),
  record: (network: string | undefined, b: { method: string; requestedAt?: string }) => api.post<{ requestedAt: string }>("/v1/presence/setup/verification/record", body(network, b)),
};
