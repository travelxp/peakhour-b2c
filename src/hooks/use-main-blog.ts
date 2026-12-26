"use client";

import { useQuery } from "@tanstack/react-query";
import { getMainBlog, mainBlogKey } from "@/lib/api/main-blog";
import { useOptionalAuth } from "@/providers/auth-provider";

/** The business's blogs and its main one. `version` changes when the connections do, so a connect or disconnect reads again. */
export function useMainBlog({ enabled = true, version = "" }: { enabled?: boolean; version?: string } = {}) {
  const businessId = useOptionalAuth()?.business?._id ?? null;
  return useQuery({ queryKey: [...mainBlogKey(businessId), version], enabled: enabled && !!businessId, staleTime: 30_000, retry: false, queryFn: getMainBlog });
}
