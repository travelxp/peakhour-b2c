/**
 * What a member's role lets them do, said first so a control is off with a reason instead of a 403 (FX-ROLES).
 *
 * The api decides: it refuses every write from a viewer (`middleware/viewerReadOnly.ts`) and asks a stricter role where a route says so
 * (editor to publish, delete or approve; owner or admin for billing, disconnecting and spend). This only mirrors that, in the same order
 * as `requireRole.ts` (owner 40, admin 30, editor 20, viewer 10).
 *
 * THREE ANSWERS, NOT TWO, as `canSpendRole`: `true`, `false`, and `undefined` while the organisations are still loading, so a screen never
 * tells an owner "you can't" for the moment before the role is known.
 */
const LEVEL: Record<string, number> = { owner: 40, admin: 30, editor: 20, viewer: 10 };

export type Ability = boolean | undefined;

export interface RoleAbilities {
  /** Editor or above: publish, schedule, reply, approve, change settings of a channel. */
  canEdit: Ability;
  /** Owner or admin: billing, disconnecting a channel, spend. */
  canManage: Ability;
}

export function roleAbilities(role: string | undefined, loaded: boolean): RoleAbilities {
  if (!loaded) return { canEdit: undefined, canManage: undefined };
  const level = LEVEL[role ?? ""] ?? 0;
  return { canEdit: level >= LEVEL.editor!, canManage: level >= LEVEL.admin! };
}

/** The one short line a disabled control carries. `what` finishes the sentence: "publish posts". */
export function viewersCant(what: string): string {
  return `Viewers can't ${what}.`;
}

/** The sentence for an action that needs an owner or admin, for an editor, who can do most things but not this. */
export function onlyOwnerOrAdmin(what: string): string {
  return `Only an owner or admin can ${what}.`;
}

/** The line to show for `what` when the member lacks `needs`, or null when they may (or the role is not known yet). */
export function roleNote(a: RoleAbilities, needs: "edit" | "manage", what: string): string | null {
  if (needs === "edit") return a.canEdit === false ? viewersCant(what) : null;
  return a.canManage === false ? onlyOwnerOrAdmin(what) : null;
}
