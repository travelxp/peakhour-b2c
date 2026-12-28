import type { WpPublishOptions } from "@/lib/wp-publish";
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
  blog: { title: string; html: string; publish?: ArticleSettings; /** The date and time chosen for it, before it is scheduled. */ plannedAt?: string } | null;
}

/** What a blog article is published with besides its title and body; only what the merchant changed is kept. */
export interface ArticleSettings {
  imageAlt?: string;
  postType?: "post" | "page";
  /** The site the category and author were chosen on. */
  connectionId?: string;
  category?: string;
  /** The category's id on the site, which the site goes by. */
  categoryId?: number;
  authorId?: number;
  authorName?: string;
  slug?: string;
  seoTitle?: string;
  metaDescription?: string;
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
  /** An article's publish settings (a blog version only). */
  publish?: ArticleSettings;
  /** A blog article's chosen date and time; null = none ("Now"). */
  plannedAt?: string | null;
  /** "Keep as it is": the version is judged against this original from now on. */
  writtenFromHash?: string;
}

/** One row of the Drafts list (api `listCreateDrafts`). */
export interface CreateDraftRow {
  id: string;
  /** The first line of the post as written. */
  title: string;
  /** The channels the draft has a version for, the original's first. */
  channels: string[];
  originalChannel: string | null;
  updatedAt: string | null;
  savedBy: { userId: string; name: string } | null;
  mine: boolean;
  /** Versions already scheduled: Delete is refused while there is one. */
  scheduled: number;
  published: number;
  /** Versions Delete removes (the unsent ones, the original included). */
  deletable: number;
  /** Its author, an owner or an admin may change or delete it. */
  canWrite: boolean;
}
export interface CreateDraftPage {
  drafts: CreateDraftRow[];
  next: string | null;
  /** The same two numbers Needs your OK's "Your drafts" tile reads. */
  counts: { all: number; mine: number };
}

/** What a `?draft=<id>` link (a draft with no Create batch) opens (api `resolveDraftOpening`). */
export type DraftOpening =
  | { open: "batch"; batchId: string }
  | { open: "needs_ok"; href: string; message: string }
  | { open: "seed"; text: string; channel: string | null; title: string }
  | { open: "elsewhere"; message: string };

export const contentCreate = {
  /** A draft holding only the original (free), so scheduling or publishing it has a draft to point at. */
  /** `ideaId`: the Plan idea this draft is written for. An idea has ONE open draft: the api answers `existing: true` with that draft's id instead of making a second. */
  create: (body: { originalChannel: string; originalText: string; originalHash: string; originalMediaUrls?: string[]; ideaId?: string; /** With an idea: a draft of its own, no tie to the idea (the words of a second tab are saved, never thrown away). */ separate?: true }) => api.post<{ id: string; updatedAt: string | null; existing?: true }>("/v1/content/repurposed/create", body),
  /** The open draft written for this idea, or null: "Write it" opens it instead of starting a second. */
  forIdea: (ideaId: string) => api.get<{ id: string | null }>(`/v1/content/repurposed/create/idea/${encodeURIComponent(ideaId)}`),
  get: (id: string) => api.get<CreateBatchDto>(`/v1/content/repurposed/${encodeURIComponent(id)}?as=draft`),
  latest: () => api.get<{ draft: { id: string; updatedAt: string | null; versions: number; title: string } | null }>("/v1/content/repurposed/create/latest"),
  /** Every open Create draft of this business, newest first (`mine` narrows to the viewer's own). */
  list: (q: { mine?: boolean; cursor?: string | null } = {}) => api.get<CreateDraftPage>(`/v1/content/repurposed/create/list${q.mine || q.cursor ? `?${new URLSearchParams({ ...(q.mine ? { mine: "1" } : {}), ...(q.cursor ? { cursor: q.cursor } : {}) }).toString()}` : ""}`),
  /** Throw a draft away. Refused (409) while a version is scheduled. Published versions stay where they are. */
  discard: (id: string) => api.post<{ id: string; discarded: true }>(`/v1/content/repurposed/${encodeURIComponent(id)}/discard`, {}),
  /** Where a `?draft=<id>` link goes. */
  opens: (draftId: string) => api.get<DraftOpening>(`/v1/content/drafts/${encodeURIComponent(draftId)}/opens`),
  save: (id: string, body: { updatedAt: string; originalText: string; originalHash: string; originalMediaUrls?: string[]; /** "Write for": the channel the original goes out on. */ originalChannel?: string; versions: VersionEditDto[] }) =>
    api.put<{ id: string; edited: string[]; updatedAt: string }>(`/v1/content/repurposed/${encodeURIComponent(id)}/create`, body),
  remove: (id: string, platform: string) => api.delete<{ id: string; removed: string; updatedAt: string | null }>(`/v1/content/repurposed/${encodeURIComponent(id)}/versions/${encodeURIComponent(platform)}`),
  record: (id: string, platform: string, body: { state: "scheduled" | "published" | "failed"; itemId?: string; reason?: string }) =>
    api.put<{ id: string; platform: string; state: CreateVersionState; updatedAt: string | null }>(`/v1/content/repurposed/${encodeURIComponent(id)}/versions/${encodeURIComponent(platform)}/state`, body),
  /** What the business's WordPress site offers to publish with. */
  wordpressOptions: (connectionId?: string) => api.get<WpPublishOptions>(`/v1/content/repurposed/publish-options/wordpress${connectionId ? `?connectionId=${encodeURIComponent(connectionId)}` : ""}`),
  /** The article of a blog channel leaves the draft and waits in Needs your OK (a site that is not connected cannot publish it). */
  sendForApproval: (id: string, platform: string) => api.post<{ id: string; platform: string; draftId: string; updatedAt: string | null }>(`/v1/content/repurposed/${encodeURIComponent(id)}/versions/${encodeURIComponent(platform)}/needs-ok`, {}),
};
