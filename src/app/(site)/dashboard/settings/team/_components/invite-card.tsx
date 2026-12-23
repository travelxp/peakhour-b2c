"use client";

import { useState } from "react";
import { Clock, Mail, RefreshCw, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/molecules/confirm-dialog";
import type { MemberArea, PendingInvite } from "@/lib/auth";
import { AREA_CHOICES, ROLE_CHOICES, areaLabel, roleLabel } from "@/lib/team-areas";
import { ChoiceSelect } from "./choice-select";

export interface InviteCardProps {
  invites: PendingInvite[];
  /** Pending invites could not be read: said, never an empty list. */
  invitesFailed: boolean;
  /** Reads the pending invitations again (the stale note's Try again). */
  onRetry: () => void;
  /** Sends the invite; resolves true when it went (the form clears). */
  onInvite: (email: string, role: string, areas: MemberArea[]) => Promise<boolean>;
  onResend: (email: string) => void;
  onRevoke: (email: string) => void;
  /** The invitations being sent again, by e-mail. */
  resending: ReadonlySet<string>;
  formatDate: (d: string) => string;
  /** Whether the business zone the dates are written in is known: "loading" shows "…", "unreadable" says so with a Retry (the dates are never written in another zone). Absent = ready. */
  dateZone?: "ready" | "loading" | "unreadable";
  /** The e-mail field's id, so the page's Invite button can focus it. */
  emailId: string;
}

/** The one word for a send in progress, on both buttons. */
const SENDING = "Sending…";

/** Settings > Team, Invite someone: email, role (Member to start), area or areas (more than one allowed); pending invites with Send again. */
export function InviteCard({ invites, invitesFailed, onRetry, onInvite, onResend, onRevoke, resending, formatDate, dateZone = "ready", emailId }: InviteCardProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [areas, setAreas] = useState<MemberArea[]>([]);
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!email.trim() || sending) return;
    setSending(true);
    try {
      // a Viewer holds no area: none is sent
      if (await onInvite(email.trim(), role, role === "viewer" ? [] : areas)) {
        setEmail("");
        setAreas([]);
        // the next invite starts as a Member again, not as whatever the last one was
        setRole("editor");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Invite someone</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-1">
            <label htmlFor={emailId} className="text-sm font-medium">Email</label>
            <Input id={emailId} type="email" autoComplete="off" placeholder="name@yourbusiness.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1">
              <span className="text-sm font-medium" aria-hidden="true">Role</span>
              <ChoiceSelect label="Role" items={ROLE_CHOICES} value={role} onChange={(r) => { setRole(r); if (r === "viewer") setAreas([]); }} />
            </div>
            <div className="grid gap-1">
              <span className="text-sm font-medium" aria-hidden="true">Area</span>
              <ChoiceSelect label="Area" multiple items={AREA_CHOICES} value={areas} placeholder={role === "viewer" ? "None for a Viewer" : "No area yet"} disabled={role === "viewer"} onChange={(v) => setAreas(v as MemberArea[])} />
              <span className="text-xs text-muted-foreground">{role === "viewer" ? "A Viewer looks and changes nothing, so holds no area." : "You can pick more than one."}</span>
            </div>
          </div>
          <Button type="submit" disabled={sending || !email.trim()}>
            {sending ? SENDING : <>Invite<span className="font-normal opacity-75"> · free</span></>}
          </Button>
        </form>

        {invitesFailed ? (
          <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {invites.length > 0 ? "Could not refresh the pending invitations, so this list may be out of date." : "The pending invitations could not be read."}
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>Try again</Button>
          </p>
        ) : null}
        {invites.length > 0 ? (
          <ul className="divide-y rounded-md border" aria-label="Pending invitations">
            {invites.map((inv) => {
              const where = (inv.areas ?? []).map(areaLabel);
              return (
                <li key={inv.email} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <Mail aria-hidden="true" className="size-4 shrink-0 text-warning" />
                  <div className="min-w-48 flex-1">
                    <div className="truncate text-sm font-medium">
                      <span className="sr-only">Pending: </span>
                      {inv.email}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                      <span>{roleLabel(inv.role)}</span>
                      {where.length > 0 ? <span>· {where.join(", ")}</span> : null}
                      {dateZone === "unreadable" ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock aria-hidden="true" className="size-3" />
                          Couldn&apos;t read the time zone ·{" "}
                          <button type="button" className="underline underline-offset-2" onClick={onRetry}>Retry</button>
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1">
                            <Clock aria-hidden="true" className="size-3" />
                            invited {dateZone === "loading" ? "…" : formatDate(inv.createdAt)}
                          </span>
                          <span>· expires {dateZone === "loading" ? "…" : formatDate(inv.expiresAt)}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" disabled={resending.has(inv.email)} onClick={() => onResend(inv.email)}>
                    <RefreshCw aria-hidden="true" className={`size-3.5 ${resending.has(inv.email) ? "animate-spin" : ""}`} />
                    {resending.has(inv.email) ? SENDING : "Send again"}
                  </Button>
                  <ConfirmDialog
                    trigger={<Button variant="ghost" size="icon" aria-label={`Revoke the invitation for ${inv.email}`}><X aria-hidden="true" className="size-4" /></Button>}
                    title="Revoke invitation"
                    description={`Are you sure you want to revoke the invitation for ${inv.email}?`}
                    confirmLabel="Revoke"
                    variant="destructive"
                    onConfirm={() => onRevoke(inv.email)}
                  />
                </li>
              );
            })}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
