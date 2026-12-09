import type { CampaignPlan } from "@/lib/api/campaign-plan";

/**
 * The plan page's unsaved edits, kept in sessionStorage when a save could not go out (FUP).
 *   key   = `plan-unsaved:<user>:<org>:<business>:<plan>#<visit>`: scoped to WHO is signed in and WHERE, so another person in the same tab never reads these;
 *           one key per page visit, so a late failure of an old visit cannot overwrite or be deleted with a newer one.
 *   value = { base, mine, at }: `at` is the time of the person's LAST EDIT (not the write time), the order the stashes are applied in, and their age.
 * Every key is dropped at logout and on an org or business switch (`clearAllPlanStashes`), and a stash older than `STASH_MAX_AGE_MS` is ignored and removed.
 */
export const STASH = "plan-unsaved:";
export const STASH_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface Kept { base: CampaignPlan; mine: CampaignPlan }
export interface FoundStash { sid: string; at: number; kept: Kept }

/** Who and where; null when there is no signed-in person yet (nothing is kept or read then). */
export function stashScope(user: string | undefined | null, org: string | undefined | null, business: string | undefined | null): string | null {
  return user && org ? `${user}:${org}:${business ?? ""}` : null;
}
const keyFor = (scope: string, id: string, sid: string): string => `${STASH}${scope}:${id}${sid ? `#${sid}` : ""}`;

/** Write this visit's stash; the stashes it already merged are inside it now, so they go. `at` is the person's last edit. */
export function stashEdits(scope: string | null, kept: Kept, sid: string, merged: string[], at: number): void {
  if (!scope) return;
  try {
    sessionStorage.setItem(keyFor(scope, kept.mine.id, sid), JSON.stringify({ ...kept, at }));
    for (const m of merged) if (m !== sid) sessionStorage.removeItem(keyFor(scope, kept.mine.id, m));
  } catch { /* storage full or blocked: nothing more can be done */ }
}

/** Remove only the named stashes: the ones a save merged or included. A stash another visit wrote meanwhile stays. */
export function clearStashes(scope: string | null, id: string, sids: string[]): void {
  if (!scope) return;
  try { for (const sid of sids) sessionStorage.removeItem(keyFor(scope, id, sid)); } catch { /* storage blocked */ }
}

/** Every fresh stash kept for this person and plan, NEWEST edit first. Nothing is deleted except stashes past their age. */
export function readStashes(scope: string | null, id: string, now: number = Date.now()): FoundStash[] {
  if (!scope) return [];
  const own = keyFor(scope, id, "");
  const out: FoundStash[] = [];
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); if (k && (k === own || k.startsWith(`${own}#`))) keys.push(k); }
    for (const key of keys) {
      const parsed = JSON.parse(sessionStorage.getItem(key) ?? "null") as (Kept & { at?: number }) | null;
      if (!parsed?.base || !parsed.mine) continue;
      const at = typeof parsed.at === "number" ? parsed.at : 0;
      if (now - at > STASH_MAX_AGE_MS) { sessionStorage.removeItem(key); continue; }
      out.push({ sid: key.includes("#") ? key.slice(key.indexOf("#") + 1) : "", at, kept: { base: parsed.base, mine: parsed.mine } });
    }
  } catch { return []; }
  return out.sort((x, y) => y.at - x.at);
}

/** Logout and a switch of org or business: no stash may outlive the person or the workspace it was made in. */
export function clearAllPlanStashes(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); if (k?.startsWith(STASH)) keys.push(k); }
    for (const k of keys) sessionStorage.removeItem(k);
  } catch { /* storage blocked */ }
}

/**
 * The scope epoch (FUP review 6). A switch of org or business, and a logout, bump it BEFORE anything else happens. A plan page remembers the epoch it was opened in; once it
 * differs, that page's leave-save does not go out (it would land in the new workspace) and nothing is stashed for it (it would come back on switching back): the person chose to
 * switch, so the edits are dropped on purpose. Unlike a flag, an epoch gives the same answer however late the page's unmount or a refused request lands.
 */
let epoch: object = {};
export const scopeEpoch = (): object => epoch;
/** Returns the epoch that was current and the one this switch made, to give back only if nothing else has begun since. */
export interface ScopeChange { before: object; mine: object }
export function beginScopeChange(): ScopeChange { const before = epoch; epoch = {}; return { before, mine: epoch }; }
/** The switch failed and the person is still where they were: pages opened before it may keep their edits (one opened during it stays dropped). */
export function abortScopeChange(change: ScopeChange): void { if (epoch === change.mine) epoch = change.before; } // a later switch that began meanwhile keeps its own epoch
