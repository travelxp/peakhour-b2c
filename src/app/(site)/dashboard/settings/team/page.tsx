"use client";

import { needsYouKey } from "@/hooks/use-needs-you";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, UserPlus } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import {
  getPendingInvites,
  getTeamAreas,
  getTeamMembers,
  inviteTeamMember,
  removeMember,
  resendInvite,
  revokeInvite,
  updateAreaTelling,
  updateMemberAreas,
  updateMemberRole,
  type AreaTell,
  type MemberArea,
  type PendingInvite,
  type TeamAreasAnswer,
  type TeamMember,
} from "@/lib/auth";
import { CONTROL_PLANE_MEMBERS_KEY } from "@/hooks/use-control-plane";
import { useLocale } from "@/hooks/use-locale";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { Button } from "@/components/ui/button";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { linkWords, roleChangedWords } from "@/lib/team-areas";
import { AreasCard } from "./_components/areas-card";
import { InviteCard } from "./_components/invite-card";
import { MembersCard } from "./_components/members-card";

const failure = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/**
 * Settings > Team (T5, prototype "acct-team"). Members with a role and areas, the Areas card (who sees and is told about each queue, and how), and Invite someone.
 * Every change saves the moment it is made, like Settings > Preferences: there is no Save button to forget. The api owns the rules (peakhour-api services/team/areas.ts).
 */
export default function TeamPage() {
  const { org, orgs, user, isLoading: sessionLoading } = useAuth();
  const { formatDate } = useLocale();
  const qc = useQueryClient();
  const emailId = useId();
  const orgId = org?._id ?? null;
  const noOrg = !orgId && !sessionLoading;
  const currentRole = orgs.find((o) => o._id === orgId)?.role || "viewer";
  const isAdmin = currentRole === "admin" || currentRole === "owner";

  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [areas, setAreas] = useState<TeamAreasAnswer | null>(null);
  const [membersFailed, setMembersFailed] = useState(false);
  const [areasFailed, setAreasFailed] = useState(false);
  const [invitesFailed, setInvitesFailed] = useState(false);
  // ★DATES ARE THE BUSINESS'S, never the browser's: the invitations' "invited" and "expires" are written in the zone the Areas card names (the api's zone in force). Until the areas have loaded it is the person's own setting.
  const readZone = areasFailed || areas?.timeZoneUnreadable ? undefined : (areas?.timeZoneInForce ?? areas?.timeZone ?? undefined);
  // ★review round 14: the LAST zone read cleanly in this organization is kept, so a later failed refresh does not turn dates already shown into a Retry; the Retry shows only when no zone was ever read in this view. (Written in render on purpose: it is idempotent, and it must be in step with the very render that uses it.)
  const lastZone = useRef<{ org: string | null; zone: string } | null>(null);
  if (readZone) lastZone.current = { org: orgId, zone: readZone };
  else if (lastZone.current && lastZone.current.org !== orgId) lastZone.current = null;
  const businessZone = readZone ?? lastZone.current?.zone;
  // ★HELD until the zone is read ("…"), and when it cannot be read the dates are replaced by "Couldn't read the time zone · Retry": never the person's own zone, never India time
  const dateZone: "ready" | "loading" | "unreadable" = businessZone ? "ready" : areasFailed || areas?.timeZoneUnreadable || areas ? "unreadable" : "loading";
  const formatInZone = (d: string) => formatDate(d, { day: "numeric", month: "short", year: "numeric", ...(businessZone ? { timeZone: businessZone } : {}) });
  // people with a save in flight (a Set, so two quick saves on different people do not clear each other) and a counter so a slow older read never overwrites a newer one
  const [busyUsers, setBusyUsers] = useState<ReadonlySet<string>>(new Set());
  const loadSeq = useRef(0);
  // ★WAIT ON A NUMBER, NOT A PROMISE: the newest read number whose answer was really shown, and who waits for it. A bump of `loadSeq` with no read behind it (a save choosing something) shows nothing, so nobody waiting is let go by it.
  const shownSeq = useRef(0);
  const waiters = useRef<Array<{ seq: number; resolve: () => void }>>([]);
  // the organization now on screen, so a save that started in another one can tell
  const orgNow = useRef<string | null>(orgId);
  useEffect(() => {
    orgNow.current = orgId;
  }, [orgId]);
  // a message belongs to the organization the action started in: said in another one, it would be about people who are not on screen
  const say = (startedIn: string | null, kind: "success" | "error", text: string) => {
    if (orgNow.current === startedIn) toast[kind](text);
  };
  // ★EVERY BUSY ENTRY IS KEYED BY ITS ORGANIZATION (`${orgId}:${key}`): a save that was started in one organization can never clear (or set) the same person, area or invitation in another
  const busyKey = (org: string | null, key: string) => `${org ?? ""}:${key}`;
  const [busyAreas, setBusyAreas] = useState<ReadonlySet<string>>(new Set());
  // the invitations being sent again (a Set, like busyUsers: two quick resends do not clear each other)
  const [resending, setResending] = useState<ReadonlySet<string>>(new Set());
  // the keys of THIS organization, without the organization part (what the cards read)
  const inThisOrg = (set: ReadonlySet<string>): ReadonlySet<string> => {
    const prefix = busyKey(orgId, "");
    return new Set([...set].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)));
  };
  // what the person chose and the api has not answered yet: every read shown meanwhile carries it, so a read cannot put the old answer back over a choice in flight
  const pendingAreas = useRef(new Map<string, MemberArea[]>());
  // ★a role chosen and not yet answered is carried over every read like pendingAreas, so busy ending with the write can never show the old role again (a second click would send a change for a role that is already set, or a removal of someone already gone)
  const pendingRole = useRef(new Map<string, string>());
  const pendingTell = useRef(new Map<string, AreaTell>());

  const settle = () => {
    waiters.current = waiters.current.filter((w) => {
      if (shownSeq.current < w.seq) return true;
      w.resolve();
      return false;
    });
  };

  /** Reads the page and answers its number. Its answer is SHOWN only if no newer read (or choice) started meanwhile; then `shownSeq` reaches that number. */
  const read = useCallback(async (): Promise<number> => {
    // no organization yet (the session is still loading): nothing to read, and nothing to claim
    if (!orgId) return 0;
    const seq = ++loadSeq.current;
    const [m, a, i] = await Promise.allSettled([getTeamMembers(), getTeamAreas(), isAdmin ? getPendingInvites() : Promise.resolve({ invites: [] as PendingInvite[] })]);
    if (seq !== loadSeq.current) return seq; // a newer read started meanwhile: its answer is the one to show
    // ★AN ANSWER IS FOR THE ORGANIZATION IT WAS ASKED IN: one that lands after the switcher moved on (or after the last organization was left) is dropped, never shown under another one's name. Nobody waits on it: the newer read (or the null-org release) frees them.
    if (orgNow.current !== orgId) return seq;
    // ★THE APPLY STEP CANNOT STRAND A WAITER, AND ONE SECTION CANNOT TAKE THE OTHERS WITH IT: each section is put on screen in its own try; a section that cannot be shown is a section that failed (said so, never left on the old list as if it were fresh), and the read still counts as shown
    const apply = (section: () => void, failed: (v: boolean) => void) => {
      try {
        section();
      } catch {
        failed(true);
      }
    };
    try {
      apply(() => {
        if (m.status === "fulfilled")
          setMembers(
            m.value.members.map((x) => {
              const k = busyKey(orgId, x.userId);
              const role = pendingRole.current.get(k);
              const withRole = role === undefined ? x : { ...x, role };
              const withAreas = pendingAreas.current.has(k) ? { ...withRole, areas: pendingAreas.current.get(k) } : withRole;
              // ★review round 14: a viewer holds no area, so a pending viewer role empties the areas LAST, over a pending area save as well
              return role === "viewer" ? { ...withAreas, areas: [] } : withAreas;
            }),
          );
        setMembersFailed(m.status === "rejected");
      }, setMembersFailed);
      apply(() => {
        if (a.status === "fulfilled") setAreas({ ...a.value, areas: a.value.areas.map((r) => (pendingTell.current.has(busyKey(orgId, r.area)) ? { ...r, tell: pendingTell.current.get(busyKey(orgId, r.area)) } : r)) });
        setAreasFailed(a.status === "rejected");
      }, setAreasFailed);
      apply(() => {
        if (i.status === "fulfilled") setInvites(i.value.invites);
        setInvitesFailed(i.status === "rejected");
      }, setInvitesFailed);
    } finally {
      shownSeq.current = Math.max(shownSeq.current, seq);
      settle();
    }
    return seq;
  }, [isAdmin, orgId]);

  const load = read;
  // ★A FOLLOW-UP READ GOES THROUGH THE NEWEST read (its organization, its role), never the one a save's closure captured, and is skipped when the organization on screen is no longer the one the save started in (the switch read its own)
  const loadRef = useRef(read);
  loadRef.current = read;
  const followUp = async (startedIn: string | null) => {
    if (orgNow.current !== startedIn) return;
    await shown(loadRef.current());
  };

  /** Wait until a read of this number, or any newer one, has really been shown. A read that was discarded frees nobody on its own: only a shown answer does (a later read, or a choice's read at once). The number is taken the moment the read STARTS, so a read that never answers does not keep anybody waiting once a newer one is shown. */
  const shown = async (started: Promise<number>) => {
    const seq = loadSeq.current;
    void started;
    if (shownSeq.current >= seq) return;
    await new Promise<void>((resolve) => {
      waiters.current.push({ seq, resolve });
    });
  };

  // another organization (the switcher) starts clean: the old org's people must never show under the new one's name. ★ONLY A CHANGE OF ORGANIZATION CLEARS: a change of role of the signed-in person (`isAdmin`) re-reads
  // and nothing more, so the page does not blank and a save in flight keeps its place
  const prevOrg = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (prevOrg.current !== orgId) {
      prevOrg.current = orgId;
      setMembers(null);
      setAreas(null);
      setInvites([]);
      // a save or a resend of the organization just left must not leave a person, an area or an invite "busy" in the next one
      setBusyUsers(new Set());
      setBusyAreas(new Set());
      setResending(new Set());
      setMembersFailed(false);
      setAreasFailed(false);
      setInvitesFailed(false);
      // no organization any more (a sign-out, the last one left): nothing will ever be read, so nobody may keep waiting for a read to be shown
      if (!orgId) {
        // ★a read still out for the organization just left must not be shown now (it would put the old people back on a page that has none): its number is no longer the newest
        loadSeq.current++;
        const waiting = waiters.current;
        waiters.current = [];
        for (const w of waiting) w.resolve();
      }
    }
    void load();
  }, [load, orgId]);

  // ★leaving the page lets every waiter go (nothing will be shown for them any more)
  useEffect(
    () => () => {
      const waiting = waiters.current;
      waiters.current = [];
      for (const w of waiting) w.resolve();
    },
    [],
  );

  // other screens (Comments' "Assigned to") read the same member list from the query cache
  // ★a change of areas, role or telling also changes what Needs you shows each person (their queues), so it is read again too (one invalidation: both keys)
  const refreshShared = () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === CONTROL_PLANE_MEMBERS_KEY || q.queryKey[0] === needsYouKey(undefined)[0] });

  /** The read after a save, and the shared lists after it, off the save's path: nothing waits on it. */
  const refreshInBackground = (startedIn: string | null) => {
    void followUp(startedIn).finally(() => void refreshShared());
  };

  const run = async (userId: string, what: string, act: () => Promise<unknown>, done?: string, undo?: () => void, settleFirst?: () => void) => {
    const startedIn = orgId;
    const mark = busyKey(startedIn, userId);
    setBusyUsers((cur) => new Set(cur).add(mark));
    try {
      await act();
      if (done) say(startedIn, "success", done);
    } catch (err) {
      undo?.();
      say(startedIn, "error", failure(err, `Could not ${what}. Try again in a moment.`));
    } finally {
      settleFirst?.();
      // ★BUSY ENDS WHEN THE WRITE IS ANSWERED, NOT WHEN THE READ AFTER IT IS SHOWN (review round 12: a slow or hung read kept a saved person disabled). The read starts NOW, in the background: starting it takes the newest number at once, so a read that was out before the write is discarded
      // and cannot put the old answer back, and the choice already on screen (the pending overlay, then the answer) keeps the screen right until it lands.
      void refreshInBackground(startedIn);
      // another organization is on screen: the switch already cleared this one's entries, and the same key there is not ours to clear
      if (orgNow.current === startedIn) {
        setBusyUsers((cur) => {
          const next = new Set(cur);
          next.delete(mark);
          return next;
        });
      }
    }
  };

  const onRole = (userId: string, role: string) => {
    const startedIn = orgId;
    const key = busyKey(startedIn, userId);
    const person = members?.find((x) => x.userId === userId);
    const words = roleChangedWords(role, person);
    // ★A Viewer holds no area: the api clears the person's areas with the role, and the page says so in one line. SHOWN AT ONCE, put back if the save fails (the same rule as areas)
    let before: { role: string; areas?: MemberArea[] } | undefined;
    pendingRole.current.set(key, role);
    setMembers((cur) => cur?.map((m) => (m.userId === userId ? ((before ??= { role: m.role, areas: m.areas }), { ...m, role, ...(role === "viewer" ? { areas: [] } : {}) }) : m)) ?? cur);
    return run(
      userId,
      "change the role",
      () => updateMemberRole(userId, role),
      words,
      () => {
        if (orgNow.current === startedIn && before !== undefined) setMembers((cur) => cur?.map((m) => (m.userId === userId ? { ...m, role: before!.role, areas: before!.areas } : m)) ?? cur);
      },
      () => void pendingRole.current.delete(key),
    );
  };
  // ★SHOWN AT ONCE: the chosen areas are put on the person before the save is answered, and put back if it fails, so a read that is discarded or late cannot show the old ones
  // The list sent is exactly what was chosen. An area the page does not know (stored by a newer api) is NOT merged back in: the api is strict and refuses an unknown one, so a save that carried it would fail for everyone.
  const onAreas = (userId: string, next: MemberArea[]) => {
    const startedIn = orgId;
    const key = busyKey(startedIn, userId);
    // ★`before` is taken from the list AS THE UPDATE SEES IT (not from a render's copy), and a person who is not in it gets no undo
    let before: MemberArea[] | undefined;
    pendingAreas.current.set(key, next);
    setMembers((cur) => cur?.map((m) => (m.userId === userId ? ((before ??= m.areas), { ...m, areas: next }) : m)) ?? cur);
    // ★KEPT, not dropped: the pending overlay keeps the screen right, but a person waiting on a read that a later choice superseded is freed only by a read that is SHOWN, and without this one that is the moment THIS save is answered (a hanging save would hold them)
    void shown(loadRef.current());
    return run(
      userId,
      "change the areas",
      () => updateMemberAreas(userId, next),
      undefined,
      () => {
        // another organization is on screen now: its list must not get this person's old areas put back
        if (orgNow.current === startedIn && before !== undefined) setMembers((cur) => cur?.map((m) => (m.userId === userId ? { ...m, areas: before } : m)) ?? cur);
      },
      // the save is answered (well or not): its choice is no longer pending, so the read that follows shows what the api says
      () => void pendingAreas.current.delete(key),
    );
  };
  const onRemove = (userId: string) => {
    const startedIn = orgId;
    // ★on success the person leaves the list AT ONCE (busy ends with the write): a second Remove on the same row would be a 404 NOT_MEMBER
    return run(
      userId,
      "remove that person",
      async () => {
        await removeMember(userId);
        if (orgNow.current === startedIn) setMembers((cur) => cur?.filter((m) => m.userId !== userId) ?? cur);
      },
      "Member removed",
    );
  };

  const onTell = async (area: MemberArea, tell: AreaTell) => {
    const startedIn = orgId;
    const key = busyKey(startedIn, area);
    setBusyAreas((cur) => new Set(cur).add(key));
    // shown at once, put back if the save fails (the same rule as the areas of a person)
    const before = areas?.areas.find((r) => r.area === area)?.tell;
    const put = (t: AreaTell | undefined) => t && orgNow.current === startedIn && setAreas((cur) => (cur ? { ...cur, areas: cur.areas.map((r) => (r.area === area ? { ...r, tell: t } : r)) } : cur));
    pendingTell.current.set(key, tell);
    put(tell);
    // a read starts AT ONCE (it carries this choice): nobody waits on a read that a local choice discarded
    void shown(loadRef.current());
    try {
      await updateAreaTelling(area, tell);
      say(startedIn, "success", "Saved");
    } catch (err) {
      put(before);
      say(startedIn, "error", failure(err, "Could not save that. Try again in a moment."));
    } finally {
      pendingTell.current.delete(key);
      // busy ends when the write is answered; the read that shows the api's answer runs in the background (see `run`)
      refreshInBackground(startedIn);
      if (orgNow.current === startedIn) {
        setBusyAreas((cur) => {
          const next = new Set(cur);
          next.delete(key);
          return next;
        });
      }
    }
  };

  const onInvite = async (email: string, role: string, picked: MemberArea[]) => {
    const startedIn = orgId;
    try {
      const res = await inviteTeamMember(email, role, picked);
      say(startedIn, "success", `Invitation sent to ${email}, with ${linkWords(res.expiresAt)}.`);
      // ★the form resets on the POST's success; the list catches up in the background
      refreshInBackground(startedIn);
      return true;
    } catch (err) {
      say(startedIn, "error", failure(err, "Could not send the invitation. Try again in a moment."));
      return false;
    }
  };

  const onResend = async (email: string) => {
    const startedIn = orgId;
    const mark = busyKey(startedIn, email);
    setResending((cur) => new Set(cur).add(mark));
    try {
      const res = await resendInvite(email);
      say(startedIn, "success", `Invitation sent again to ${email}, with ${linkWords(res.expiresAt)}.`);
      refreshInBackground(startedIn);
    } catch (err) {
      say(startedIn, "error", failure(err, "Could not send the invitation again."));
    } finally {
      if (orgNow.current === startedIn) {
        setResending((cur) => {
          const next = new Set(cur);
          next.delete(mark);
          return next;
        });
      }
    }
  };

  const onRevoke = async (email: string) => {
    const startedIn = orgId;
    try {
      await revokeInvite(email);
      // ★gone from the list at once (the read that follows runs in the background): a second Revoke on the same row would fail
      if (orgNow.current === startedIn) setInvites((cur) => cur.filter((i) => i.email !== email));
      say(startedIn, "success", "Invitation revoked");
      refreshInBackground(startedIn);
    } catch (err) {
      say(startedIn, "error", failure(err, "Could not revoke the invitation."));
    }
  };

  const focusInvite = () => {
    const field = document.getElementById(emailId);
    field?.scrollIntoView({ block: "center" });
    field?.focus();
  };

  return (
    <PageShell width="narrow">
      <PageHeader
        icon={
          <Link href="/dashboard/settings" aria-label="Back to settings" className="rounded-md p-1.5 transition hover:bg-muted">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        }
        title="Team"
        description={`Team of ${org?.name || "your organization"}. Who can use the Console, what they can change, and which queues they look after.`}
        actions={
          isAdmin ? (
            <Button size="sm" className="gap-2" onClick={focusInvite}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Invite<span className="font-normal opacity-75"> · free</span>
            </Button>
          ) : undefined
        }
      />

      {noOrg ? (
        // no organization on the session: say so, rather than a skeleton that never ends
        <EmptyState title="No organization yet" text="Choose or create an organization to see its team." />
      ) : membersFailed && !members ? (
        <ErrorState what="your team" onRetry={() => void load()} />
      ) : !members ? (
        <LoadingState shape="table" label="Loading your team" />
      ) : (
        <>
          {membersFailed ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
              Could not refresh the list, so what you see may be out of date.
              <Button type="button" size="sm" variant="outline" onClick={() => void load()}>Try again</Button>
            </p>
          ) : null}
          <MembersCard members={members} currentRole={currentRole} currentUserId={user?._id ?? null} busyUserIds={inThisOrg(busyUsers)} onRole={onRole} onAreas={onAreas} onRemove={onRemove} />
        </>
      )}

      {noOrg ? null : (
        <>
          <AreasCard areas={areas} failed={areasFailed} onRetry={() => void load()} canEdit={isAdmin} busyAreas={inThisOrg(busyAreas) as ReadonlySet<MemberArea>} onTell={onTell} />

          {isAdmin ? <InviteCard key={orgId} invites={invites} invitesFailed={invitesFailed} onRetry={() => void load()} onInvite={onInvite} onResend={onResend} onRevoke={onRevoke} resending={inThisOrg(resending)} formatDate={formatInZone} dateZone={dateZone} emailId={emailId} /> : null}
        </>
      )}
    </PageShell>
  );
}
