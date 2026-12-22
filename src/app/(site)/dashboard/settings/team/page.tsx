"use client";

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
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { Button } from "@/components/ui/button";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { AreasCard } from "./_components/areas-card";
import { InviteCard } from "./_components/invite-card";
import { MembersCard } from "./_components/members-card";

const failure = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/**
 * Settings > Team (T5, prototype "acct-team"). Members with a role and areas, the Areas card (who sees and is told about each queue, and how), and Invite someone.
 * Every change saves the moment it is made, like Settings > Preferences: there is no Save button to forget. The api owns the rules (peakhour-api services/team/areas.ts).
 */
export default function TeamPage() {
  const { org, orgs, user } = useAuth();
  const { formatDate } = useLocale();
  const qc = useQueryClient();
  const emailId = useId();
  const currentRole = orgs.find((o) => o._id === org?._id)?.role || "viewer";
  const isAdmin = currentRole === "admin" || currentRole === "owner";

  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [areas, setAreas] = useState<TeamAreasAnswer | null>(null);
  const [membersFailed, setMembersFailed] = useState(false);
  const [areasFailed, setAreasFailed] = useState(false);
  const [invitesFailed, setInvitesFailed] = useState(false);
  // people with a save in flight (a Set, so two quick saves on different people do not clear each other) and a counter so a slow older read never overwrites a newer one
  const [busyUsers, setBusyUsers] = useState<ReadonlySet<string>>(new Set());
  const [refreshFailed, setRefreshFailed] = useState(false);
  const loadSeq = useRef(0);
  const [busyAreas, setBusyAreas] = useState<ReadonlySet<MemberArea>>(new Set());
  const [resending, setResending] = useState<string | null>(null);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const [m, a, i] = await Promise.allSettled([getTeamMembers(), getTeamAreas(), isAdmin ? getPendingInvites() : Promise.resolve({ invites: [] as PendingInvite[] })]);
    if (seq !== loadSeq.current) return; // a newer read started meanwhile: its answer is the one to show
    setRefreshFailed(m.status === "rejected");
    if (m.status === "fulfilled") setMembers(m.value.members);
    setMembersFailed(m.status === "rejected");
    if (a.status === "fulfilled") setAreas(a.value);
    setAreasFailed(a.status === "rejected");
    if (i.status === "fulfilled") setInvites(i.value.invites);
    setInvitesFailed(i.status === "rejected");
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  // other screens (Comments' "Assigned to") read the same member list from the query cache
  const refreshShared = () => qc.invalidateQueries({ queryKey: [CONTROL_PLANE_MEMBERS_KEY] });

  const run = async (userId: string, what: string, act: () => Promise<unknown>, done?: string) => {
    setBusyUsers((cur) => new Set(cur).add(userId));
    try {
      await act();
      if (done) toast.success(done);
    } catch (err) {
      toast.error(failure(err, `Could not ${what}. Try again in a moment.`));
    } finally {
      await load();
      void refreshShared();
      setBusyUsers((cur) => {
        const next = new Set(cur);
        next.delete(userId);
        return next;
      });
    }
  };

  const onRole = (userId: string, role: string) => run(userId, "change the role", () => updateMemberRole(userId, role), "Role updated");
  const onAreas = (userId: string, next: MemberArea[]) => run(userId, "change the areas", () => updateMemberAreas(userId, next));
  const onRemove = (userId: string) => run(userId, "remove that person", () => removeMember(userId), "Member removed");

  const onTell = async (area: MemberArea, tell: AreaTell) => {
    setBusyAreas((cur) => new Set(cur).add(area));
    try {
      await updateAreaTelling(area, tell);
      toast.success("Saved");
    } catch (err) {
      toast.error(failure(err, "Could not save that. Try again in a moment."));
    } finally {
      await load();
      setBusyAreas((cur) => {
        const next = new Set(cur);
        next.delete(area);
        return next;
      });
    }
  };

  const onInvite = async (email: string, role: string, picked: MemberArea[]) => {
    try {
      const res = await inviteTeamMember(email, role, picked);
      toast.success(`${res.message}. ${email} has an email with a link that works for 7 days.`);
      await load();
      return true;
    } catch (err) {
      toast.error(failure(err, "Could not send the invitation. Try again in a moment."));
      return false;
    }
  };

  const onResend = async (email: string) => {
    setResending(email);
    try {
      await resendInvite(email);
      toast.success(`Invitation sent again to ${email}`);
      await load();
    } catch (err) {
      toast.error(failure(err, "Could not send the invitation again."));
    } finally {
      setResending(null);
    }
  };

  const onRevoke = async (email: string) => {
    try {
      await revokeInvite(email);
      toast.success("Invitation revoked");
      await load();
    } catch (err) {
      toast.error(failure(err, "Could not revoke the invitation."));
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

      {membersFailed && !members ? (
        <ErrorState what="your team" onRetry={() => void load()} />
      ) : !members ? (
        <LoadingState shape="table" label="Loading your team" />
      ) : (
        <>
          {refreshFailed ? <p className="text-xs text-muted-foreground" role="status">Could not refresh the list, so what you see may be out of date. Reload to try again.</p> : null}
          <MembersCard members={members} currentRole={currentRole} currentUserId={user?._id ?? null} busyUserIds={busyUsers} onRole={onRole} onAreas={onAreas} onRemove={onRemove} />
        </>
      )}

      <AreasCard areas={areas} failed={areasFailed} onRetry={() => void load()} canEdit={isAdmin} busyAreas={busyAreas} onTell={onTell} />

      {isAdmin ? <InviteCard invites={invites} invitesFailed={invitesFailed} onInvite={onInvite} onResend={onResend} onRevoke={onRevoke} resending={resending} formatDate={formatDate} emailId={emailId} /> : null}
    </PageShell>
  );
}
