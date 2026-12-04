"use client";

import { PillarError } from "@/components/dashboard/pillar-error";

export default function LeadsError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <PillarError href="/dashboard/leads" {...props} />;
}
