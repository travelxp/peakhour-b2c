"use client";

import { useAuth } from "@/providers/auth-provider";
import { canSpendRole } from "@/lib/growth-v2-role";

/** Is the signed-in user an owner or admin of this organisation: the roles that may start and change the Growth plan (GM-3)? */
export function useCanSpend(): boolean {
  const { orgs, org } = useAuth();
  return canSpendRole((orgs ?? []).find((o) => o._id === org?._id)?.role);
}
