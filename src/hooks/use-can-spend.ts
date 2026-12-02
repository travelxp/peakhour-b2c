"use client";

import { useAuth } from "@/providers/auth-provider";
import { canSpendRole, type SpendRole } from "@/lib/growth-v2-role";

/**
 * Is the signed-in user an owner or admin of this organisation: the roles that may start and change the Growth plan (GM-3)?
 * `undefined` while the organisations are loading (no role is known yet), so a screen shows nothing about it instead of the wrong thing.
 */
export function useCanSpend(): SpendRole {
  const { orgs, org } = useAuth();
  const role = (orgs ?? []).find((o) => o._id === org?._id)?.role;
  return role === undefined || role === "" ? undefined : canSpendRole(role);
}
