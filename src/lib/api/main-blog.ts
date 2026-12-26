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

/** An api from before this feature answers with no list: read as "nothing to show". */
export const getMainBlog = async (): Promise<MainBlogOverview | null> => {
  const data = await api.get<MainBlogOverview>("/v1/content/main-blog");
  return Array.isArray(data?.blogs) ? data : null;
};

export const saveMainBlog = (connectionId: string) => api.put<MainBlogOverview>("/v1/content/main-blog", { connectionId });

export const mainBlogKey = (businessId: string | null | undefined) => ["main-blog", businessId ?? "none"] as const;
