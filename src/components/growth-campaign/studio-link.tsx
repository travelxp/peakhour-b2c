"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import { STUDIO_FEATURE } from "@/lib/dashboard-nav";

/** "Make in Studio": shown only when the organisation has Studio (the same gate as the Studio nav item). */
export function StudioLink() {
  const { entitlements } = useAuth();
  if (!entitlements?.features?.includes(STUDIO_FEATURE)) return null;
  return (
    <Button asChild variant="outline" size="sm">
      <Link href="/dashboard/studio">Make in Studio</Link>
    </Button>
  );
}
