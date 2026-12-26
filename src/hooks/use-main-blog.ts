"use client";

import { useQuery } from "@tanstack/react-query";
import { getMainBlog, mainBlogKey } from "@/lib/api/main-blog";
import { useOptionalAuth } from "@/providers/auth-provider";

/**
 * The business's blogs and its main one. `version` changes when the connections do, so a connect or disconnect reads again.
 * ★`lite` (the publish screens) is read afresh every time: what it says decides which article is ticked, and so what Peaks are charged.
 */
export function useMainBlog({ enabled = true, version = "", lite = false }: { enabled?: boolean; version?: string; lite?: boolean } = {}) {
  const businessId = useOptionalAuth()?.business?._id ?? null;
  return useQuery({ queryKey: [...mainBlogKey(businessId), version, lite ? "lite" : "full"], enabled: enabled && !!businessId, staleTime: lite ? 0 : 30_000, retry: false, queryFn: () => getMainBlog(lite) });
}
