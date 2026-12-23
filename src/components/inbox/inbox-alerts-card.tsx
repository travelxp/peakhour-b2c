"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/providers/auth-provider";
import { updateProfile } from "@/lib/auth";
import { useOrgMembers } from "@/hooks/use-control-plane";
import { INBOX_ALERTS_AREA_NOTE, INBOX_ALERTS_EDITOR_NOTE, INBOX_ALERTS_NOTE, alertSwitches, alertsForRole, alertsPatch, canSeeInboxAlerts, inboxAlertsTeamNote, reachingAlerts, type InboxAlertKey } from "@/lib/inbox-alerts";

/**
 * Settings > Preferences: which inbox alert emails you get (Inbox phase 1). Personal, like the rest of that page: the switches are
 * saved on YOUR profile, so a teammate's choice never changes yours. Owners and admins see all four switches; an editor sees "A conversation is assigned to me" and the alerts of the areas they hold (Settings > Team). A viewer sees none. Each switch saves at once and reverts if the save fails.
 */
export function InboxAlertsCard({ role }: { role: string | null }) {
  const { user, refreshUser } = useAuth();
  const [saving, setSaving] = useState<InboxAlertKey | null>(null);
  // Settings > Team: an editor is also emailed about the queues of the areas they hold, so those switches are theirs too. Read only for an editor; owners and admins already see all four.
  const members = useOrgMembers({ enabled: role === "editor" || canSeeInboxAlerts(role) });
  const me = (members.data ?? []).find((m) => m.userId === user?._id);
  const myAreas = me?.areas ?? [];
  const visible = alertsForRole(role, myAreas);
  // ★areas in use: an owner's or admin's note says Settings > Team decides, and which of these switches reach them (read from the same member list)
  // ★computed the way the api's `routed` is: a NON-VIEWER who holds Support, Sales or Owner (Content alone, or a viewer's stale area, does not route anything)
  const areasInUse = (members.data ?? []).some((m) => m.role !== "viewer" && (m.areas ?? []).some((a) => a === "support" || a === "sales" || a === "owner"));
  const teamNote = canSeeInboxAlerts(role) && members.data && areasInUse ? inboxAlertsTeamNote(reachingAlerts(role, myAreas, areasInUse, me?.isOwner === true)) : null;
  // an editor's area switches depend on the member list: say so while it loads, and when it cannot be read, instead of showing a shorter list as if it were the whole one
  const areasPending = role === "editor" && members.isLoading;
  const areasFailed = role === "editor" && members.isError && !members.data;
  // ★an owner or admin whose member list could not be read is told so (with a retry), never shown the "these emails go to owners and admins" note as if nobody else decided
  const teamUnreadable = canSeeInboxAlerts(role) && members.isError && !members.data;
  if (visible.length === 0 && !areasPending && !areasFailed) return null;
  const on = alertSwitches(user?.preferences?.inboxAlerts);

  async function change(key: InboxAlertKey, value: boolean) {
    if (saving) return;
    // a profile with no name cannot be saved (the api requires one): say so, rather than a switch that snaps back with no reason
    if (!user?.name) return void toast.error("Add your name to your profile first, then try again.");
    setSaving(key);
    try {
      await updateProfile({ name: user.name, preferences: { inboxAlerts: alertsPatch(user.preferences?.inboxAlerts, key, value) } });
    } catch {
      toast.error("Couldn't save that. Try again in a moment.");
      setSaving(null);
      return;
    }
    // saved. A refresh that fails only leaves the switch showing the old state until the next load: that is not "couldn't save".
    await refreshUser().catch(() => undefined);
    setSaving(null);
  }

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-muted-foreground" />
          <div>
            <CardTitle>Inbox emails</CardTitle>
            <CardDescription>Choose what we email you about your inbox. Just for you, saved when you switch</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {visible.map((a, i) => (
          <div key={a.key}>
            {i > 0 && <Separator className="mb-4" />}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Label htmlFor={`alert-${a.key}`}>{a.label}</Label>
                <p className="mt-0.5 text-xs text-muted-foreground">{a.hint}</p>
              </div>
              <Switch id={`alert-${a.key}`} checked={on[a.key]} disabled={saving !== null} onCheckedChange={(v) => change(a.key, v)} />
            </div>
          </div>
        ))}
        {areasPending && <p className="text-xs text-muted-foreground" role="status">Loading the alerts for your areas...</p>}
        {areasFailed && (
          <p className="flex flex-wrap items-center gap-2 text-xs text-destructive" role="alert">
            Could not read which areas you look after, so only some alerts show.
            <Button type="button" size="sm" variant="outline" onClick={() => void members.refetch()}>Try again</Button>
          </p>
        )}
        {teamUnreadable && (
          <p className="flex flex-wrap items-center gap-2 text-xs text-destructive" role="alert">
            Couldn&apos;t read who is told about each queue, so these switches may not all reach you.
            <Button type="button" size="sm" variant="outline" onClick={() => void members.refetch()}>Retry</Button>
          </p>
        )}
        {!teamUnreadable && <p className="text-xs text-muted-foreground">{canSeeInboxAlerts(role) ? (teamNote ?? INBOX_ALERTS_NOTE) : visible.length > 1 ? INBOX_ALERTS_AREA_NOTE : INBOX_ALERTS_EDITOR_NOTE}</p>}
      </CardContent>
    </Card>
  );
}
