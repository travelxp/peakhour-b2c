"use client";

import { useOptionalAuth } from "@/providers/auth-provider";
import { roleAbilities, type RoleAbilities } from "@/lib/role-abilities";

/**
 * What the signed-in member's role in the current organisation lets them do (`lib/role-abilities.ts`). Both are `undefined` while the organisations load,
 * and outside the auth provider, so a control that only adds a role note shows nothing it cannot know.
 */
export function useRoleAbilities(): RoleAbilities {
  const auth = useOptionalAuth();
  const orgs = auth?.orgs;
  const loaded = !!orgs && orgs.length > 0;
  return roleAbilities(orgs?.find((o) => o._id === auth?.org?._id)?.role, loaded);
}
