import { api } from "@/lib/api";

/**
 * Content > Create: the batch of versions (peakhour-api `routes/content/repurposed.ts`, mongodb mig 2280). One version per channel; X's post and
 * thread are one version. The types mirror the api's `CreateVersion`. Writing a version is `POST /v1/content/repurpose` with `create` (lib/api/repurpose.ts).
 */

export type CreateVersionState = "draft" | "scheduled" | "published" | "failed";

export interface CreateVersionDto {
  platform: string;
  /** The original (first in the batch), as opposed to a version written from it. */
  original: boolean;
  text: string;
  /** The parts of an X thread, or null when this version has none. */
  thread: string[] | null;
  /** Why Peakhour chose this angle and format for the channel: the "What changed" line. */
  whatChanged: string | null;
  hashtags: string[];
  firstComment: string | null;
  mediaUrls: string[];
  state: CreateVersionState;
  /** The fingerprint of the original it was written from; null on a version with none. */
  writtenFromHash: string | null;
  /** The merchant changed its words by hand. */
  edited: boolean;
  scheduledItemId: string | null;
  scheduledAt: string | null;
  failReason: string | null;
  /** An article's own fields (a blog channel's version): its title and the body markup the site will show. Null for every post. The body words are `text`. */
  blog: { title: string; html: string } | null;
}

export interface CreateBatchDto {
  id: string;
  title: string;
  status: string;
  /** null for an old approval batch: it is not a Create draft. */
  create: { /** The time the batch was last written, an ISO string: a save is made against it. */ updatedAt: string | null; originalText: string; originalHash: string; versions: CreateVersionDto[] } | null;
}

export interface VersionEditDto {
  platform: string;
  text: string;
  thread?: string[];
  mediaUrls?: string[];
  /** An article's title (a blog version only). */
  title?: string;
  /** "Keep as it is": the version is judged against this original from now on. */
  writtenFromHash?: string;
}

export const contentCreate = {
  /** A draft holding only the original (free), so scheduling or publishing it has a draft to point at. */
  create: (body: { originalChannel: string; originalText: string; originalHash: string; originalMediaUrls?: string[] }) => api.post<{ id: string; updatedAt: string | null }>("/v1/content/repurposed/create", body),
  get: (id: string) => api.get<CreateBatchDto>(`/v1/content/repurposed/${encodeURIComponent(id)}`),
  latest: () => api.get<{ draft: { id: string; updatedAt: string | null; versions: number } | null }>("/v1/content/repurposed/create/latest"),
  save: (id: string, body: { updatedAt: string; originalText: string; originalHash: string; originalMediaUrls?: string[]; versions: VersionEditDto[] }) =>
    api.put<{ id: string; edited: string[]; updatedAt: string }>(`/v1/content/repurposed/${encodeURIComponent(id)}/create`, body),
  remove: (id: string, platform: string) => api.delete<{ id: string; removed: string; updatedAt: string | null }>(`/v1/content/repurposed/${encodeURIComponent(id)}/versions/${encodeURIComponent(platform)}`),
  record: (id: string, platform: string, body: { state: "scheduled" | "published" | "failed"; itemId?: string; reason?: string }) =>
    api.put<{ id: string; platform: string; state: CreateVersionState; updatedAt: string | null }>(`/v1/content/repurposed/${encodeURIComponent(id)}/versions/${encodeURIComponent(platform)}/state`, body),
  /** The article of a blog channel leaves the draft and waits in Needs your OK (a site that is not connected cannot publish it). */
  sendForApproval: (id: string, platform: string) => api.post<{ id: string; platform: string; draftId: string; updatedAt: string | null }>(`/v1/content/repurposed/${encodeURIComponent(id)}/versions/${encodeURIComponent(platform)}/needs-ok`, {}),
};
