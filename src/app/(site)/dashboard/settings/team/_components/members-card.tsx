"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/molecules/confirm-dialog";
import type { MemberArea, TeamMember } from "@/lib/auth";
import { AREA_CHOICES, AREA_TONE, ROLE_CHOICES, ROLE_LINE, areaLabel, areasOf, personName, roleLabel } from "@/lib/team-areas";
import { ChoiceSelect } from "./choice-select";

// a co-owner's row (only an owner may change it) shows Owner as the current choice, with the other roles to change to
const OWNER_FIRST = [{ value: "owner", label: "Owner", note: "Everything, including who else is an owner" }, ...ROLE_CHOICES];

export interface MembersCardProps {
  members: TeamMember[];
  /** The signed-in person's role in this org. */
  currentRole: string;
  currentUserId: string | null;
  /** The person whose row is being saved (its controls wait). */
  busyUserIds: ReadonlySet<string>;
  onRole: (userId: string, role: string) => void;
  onAreas: (userId: string, areas: MemberArea[]) => void;
  onRemove: (userId: string) => void;
}

/** Settings > Team, Members: Person, Role (Owner fixed; Admin / Member / Viewer for the rest), Area (more than one allowed) and Remove (asks first). Owner and Admin change them; everyone else reads. */
export function MembersCard({ members, currentRole, currentUserId, busyUserIds, onRole, onAreas, onRemove }: MembersCardProps) {
  const isAdmin = currentRole === "admin" || currentRole === "owner";
  // the api refuses the org owner's row and your own for a role change or a removal, and a co-owner row (role "owner") for an admin
  // areas follow the role rules (a co-owner row is an owner's to change; the org owner's own row is open to an admin), and wait for the signed-in person like the rest
  const canAreas = (m: TeamMember) => isAdmin && currentUserId !== null && (m.isOwner || m.role !== "owner" || currentRole === "owner");
  const canManage = (m: TeamMember) => isAdmin && currentUserId !== null && !m.isOwner && (m.role !== "owner" || currentRole === "owner") && m.userId !== currentUserId;
  return (
    <Card>
      <CardHeader className="flex-row items-baseline justify-between pb-3">
        <CardTitle className="text-base">Members</CardTitle>
        <span className="text-sm text-muted-foreground">{members.length === 1 ? "1 person" : `${members.length} people`}</span>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Members of this business, their role and the areas they look after</caption>
            <thead>
              <tr className="border-y text-left text-xs text-muted-foreground">
                <th scope="col" className="px-6 py-2 font-medium">Person</th>
                <th scope="col" className="px-3 py-2 font-medium">Role</th>
                <th scope="col" className="px-3 py-2 font-medium">Area</th>
                <th scope="col" className="px-6 py-2 text-right font-medium"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {members.map((m) => {
                const name = personName(m);
                // two people can share a display name: every control then carries the email too, so a screen reader can tell them apart
                const who = members.filter((x) => personName(x) === name).length > 1 && m.email ? `${name} (${m.email})` : name;
                const mine = areasOf(m);
                const manage = canManage(m);
                // ★A VIEWER HOLDS NO AREA (the api refuses one): no chooser on their row, and picking Viewer clears what they held
                const setAreas = canAreas(m) && m.role !== "viewer";
                const busy = busyUserIds.has(m.userId);
                return (
                  <tr key={m.userId}>
                    <td className="min-w-40 px-6 py-3">
                      <div className="font-medium">{personName(m)}</div>
                      {m.name && m.name.trim() ? <div className="text-xs text-muted-foreground">{m.email}</div> : null}
                    </td>
                    <td className="px-3 py-3">
                      {manage && (m.role === "owner" || ROLE_CHOICES.some((r) => r.value === m.role)) ? (
                        <ChoiceSelect label={`Role of ${who}`} items={m.role === "owner" ? OWNER_FIRST : ROLE_CHOICES} value={m.role} disabled={busy} onChange={(r) => onRole(m.userId, r)} />
                      ) : (
                        roleLabel(m.role)
                      )}
                    </td>
                    <td className="min-w-40 px-3 py-3">
                      {m.isOwner ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${AREA_TONE.owner}`}>Owner · all queues</span>
                          {setAreas ? (
                            // the chooser leaves Owner out (the owner always holds it), but a stored "owner" area stays in what is sent
                            <ChoiceSelect label={`Areas of ${who}`} multiple items={AREA_CHOICES.filter((a) => a.value !== "owner")} value={mine.filter((a) => a !== "owner")} placeholder="" disabled={busy} onChange={(v) => onAreas(m.userId, [...(v as MemberArea[]), ...(mine.includes("owner") ? (["owner"] as MemberArea[]) : [])])} />
                          ) : (
                            // read only: the owner's other areas are still said
                            mine.filter((a) => a !== "owner").map((a) => (
                              <span key={a} className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${AREA_TONE[a]}`}>{areaLabel(a)}</span>
                            ))
                          )}
                        </div>
                      ) : setAreas ? (
                        <ChoiceSelect label={`Areas of ${who}`} multiple items={AREA_CHOICES} value={mine} placeholder="No area" disabled={busy} onChange={(v) => onAreas(m.userId, v as MemberArea[])} />
                      ) : mine.length === 0 ? (
                        <span className="text-muted-foreground">{m.role === "viewer" ? "None for a Viewer" : "No area"}</span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-1">
                          {mine.map((a) => (
                            <span key={a} className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${AREA_TONE[a]}`}>{areaLabel(a)}</span>
                          ))}
                          {/* a row from before the rule (a Viewer who still holds areas) can be cleared: the api takes an empty list */}
                          {m.role === "viewer" && canAreas(m) ? (
                            <Button variant="ghost" size="sm" disabled={busy} aria-label={`Clear areas of ${who}`} onClick={() => onAreas(m.userId, [])}>Clear areas</Button>
                          ) : null}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3 text-right">
                      {manage ? (
                        <ConfirmDialog
                          trigger={<Button variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${who}`}>Remove</Button>}
                          title="Remove team member"
                          description={`Are you sure you want to remove ${who} from the team? They will lose access immediately.`}
                          confirmLabel="Remove"
                          variant="destructive"
                          onConfirm={() => onRemove(m.userId)}
                        />
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-6 py-3 text-xs text-muted-foreground">{ROLE_LINE}</p>
      </CardContent>
    </Card>
  );
}
