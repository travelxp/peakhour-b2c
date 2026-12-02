"use client";

import { useAuth } from "@/providers/auth-provider";
import { canSpendRole, type SpendRole } from "@/lib/growth-v2-role";

/**
 * Is the signed-in user an owner or admin of this organisation: the roles that may start and change the Growth plan (GM-3)?
 * `undefined` ONLY while the organisations are loading (the list is empty), so a screen shows nothing about it instead of the wrong thing.
 * Once they have loaded, a role that cannot be found is `false`: a button must never stay dead with no reason.
 */
export function useCanSpend(): SpendRole {
  const { orgs, org } = useAuth();
  if (!orgs || orgs.length === 0) return undefined;
  return canSpendRole(orgs.find((o) => o._id === org?._id)?.role);
}
