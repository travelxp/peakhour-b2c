import { api } from "@/lib/api";

/** One of the business's blogs, as `GET /v1/content/main-blog` lists it. `articles` is null when the api could not say. */
export interface BlogDestination {
  connectionId: string;
  channel: string;
  name: string;
  address: string;
  articles: number | null;
  connected: boolean;
}

export interface MainBlogOverview {
  blogs: BlogDestination[];
  /** Null = no choice made: every article goes where it is picked to go. */
  mainBlog: { connectionId: string; channel: string; name: string; connected: boolean } | null;
  canChoose: boolean;
}

/**
 * An api from before this feature answers 404 (or with no list): read as "there is no such feature", never as a failed read.
 * `lite` is for the publish screens, which need only which blog is the main one: the api then counts nothing.
 */
export const getMainBlog = async (lite = false): Promise<MainBlogOverview | null> => {
  try {
    const data = await api.get<MainBlogOverview>(`/v1/content/main-blog${lite ? "?articles=0" : ""}`);
    return Array.isArray(data?.blogs) ? data : null;
  } catch (err) {
    if ((err as { status?: number } | null)?.status === 404) return null;
    throw err;
  }
};

export const saveMainBlog = (connectionId: string) => api.put<MainBlogOverview>("/v1/content/main-blog", { connectionId });

export const mainBlogKey = (businessId: string | null | undefined) => ["main-blog", businessId ?? "none"] as const;
