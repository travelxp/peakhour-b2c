"use client";

import { useOptionalAuth } from "@/providers/auth-provider";
import { roleAbilities, roleNote, type RoleAbilities } from "@/lib/role-abilities";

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

/**
 * The one line a role-gated control shows when the member lacks the level, or `null` (they may, or the role is not known yet: enabled, no flash).
 * `needs` "edit" = editor or above ("Viewers can't ..."); "manage" = owner or admin ("Only an owner or admin can ...").
 */
export function useRoleNote(needs: "edit" | "manage", what: string): string | null {
  return roleNote(useRoleAbilities(), needs, what);
}
