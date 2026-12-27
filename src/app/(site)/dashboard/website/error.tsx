"use client";

import { PillarError } from "@/components/dashboard/pillar-error";

export default function WebsiteError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <PillarError href="/dashboard/website/traffic" {...props} />;
}
