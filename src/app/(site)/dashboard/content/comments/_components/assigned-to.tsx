"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CONTROL_PLANE_MEMBERS_KEY, useOrgMembers } from "@/hooks/use-control-plane";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { updateMemberAreas } from "@/lib/auth";
import { assigneeLabel, commentsAssignees, personName, withCommentsArea, COMMENTS_AREA } from "@/lib/comments-assignees";

/**
 * "Assigned to Meera Nair" in the Comments header: the people whose Content area looks after this queue (Settings > Team). An owner or admin opens it and ticks who
 * looks after Comments; everyone else sees who it is. A failed read says so with a way to try again, never "no one".
 */
export function AssignedTo() {
  const members = useOrgMembers();
  const qc = useQueryClient();
  const note = useRoleNote("manage", "change who looks after Comments");
  const [busy, setBusy] = useState<string | null>(null);

  if (members.isError) {
    return (
      <Button size="sm" variant="outline" onClick={() => void members.refetch()}>
        Couldn&apos;t read who looks after Comments. Try again
      </Button>
    );
  }
  if (!members.data) return <span className="text-sm text-muted-foreground" role="status">Reading the team…</span>;

  const { people, byDefault } = commentsAssignees(members.data);
  const toggle = async (userId: string, areas: Parameters<typeof withCommentsArea>[0], on: boolean) => {
    setBusy(userId);
    try {
      await updateMemberAreas(userId, withCommentsArea(areas, on));
      await qc.invalidateQueries({ queryKey: [CONTROL_PLANE_MEMBERS_KEY] });
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "That could not be saved. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" data-slot="assigned-to">
          Assigned to {assigneeLabel(people)}
          <ChevronDown aria-hidden className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 text-sm">
        <p className="font-medium">Who looks after Comments</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{byDefault ? "Nobody has the Content area, so Comments go to the owner." : "People with the Content area are told about new comments."}</p>
        <ul className="mt-2 grid gap-1">
          {members.data.map((m) => {
            const on = (m.areas ?? []).includes(COMMENTS_AREA);
            return (
              <li key={m.userId}>
                <label className="flex items-center gap-2 py-0.5">
                  <input type="checkbox" checked={on} disabled={note !== null || busy !== null} aria-label={`${personName(m)} looks after Comments`} onChange={(e) => void toggle(m.userId, m.areas, e.target.checked)} />
                  <span className="min-w-0 flex-1 truncate">{personName(m)}</span>
                  <span className="text-xs text-muted-foreground">{m.isOwner ? "Owner" : m.role}</span>
                </label>
              </li>
            );
          })}
        </ul>
        {note ? <p className="mt-2 text-xs text-muted-foreground">{note}</p> : null}
      </PopoverContent>
    </Popover>
  );
}
