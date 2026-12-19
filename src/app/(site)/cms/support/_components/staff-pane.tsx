"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { AttachmentGallery } from "@/components/support/attachment-gallery";
import { useStaffActions, useStaffDetail, useStaffPeople } from "@/hooks/use-support";
import { useLocale } from "@/hooks/use-locale";
import { ApiError } from "@/lib/api";
import { staffSupportApi } from "@/lib/api/support-staff";
import type { StaffTicketDetail, TicketOutcome, TicketUrgency } from "@/lib/api/support";
import { browserLabel, lastErrorLine, MAX_TEXT } from "@/lib/support/raise";
import { doneBlocker, dueLine, safePageUrl, staffThread } from "@/lib/support/staff-view";
import { firstName, kindAndArea, doneWords, OUTCOMES, outcomeWords, statusWords, ticketLabel, titleOf, urgencyWords } from "@/lib/support/words";

type Pending = "send" | "ask" | "done" | null;

/** The Given-to choice that takes the ticket back to nobody (PATCH assignedToId: null). */
const NOBODY = "__nobody";

function Card({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {aside ? <span className="ml-auto text-sm text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** One ticket for staff: controls, what they wrote, files, what was sent, the thread with team notes, the composer, Mark done, and what Peakhour thinks. */
export function StaffPane({ id, onBack }: { id: string; onBack: () => void }) {
  const q = useStaffDetail(id);
  const people = useStaffPeople();
  const act = useStaffActions(id);
  const { formatDateTime } = useLocale();
  const [actionError, setActionError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [audience, setAudience] = useState<"customer" | "team">("customer");
  const [pending, setPending] = useState<Pending>(null);
  const [outcome, setOutcome] = useState<TicketOutcome>("fixed");
  const [note, setNote] = useState("");
  const [duplicateOf, setDuplicateOf] = useState<string | undefined>(undefined);

  const back = (
    <Button variant="ghost" size="sm" className="-ml-2 w-fit lg:hidden" onClick={onBack}>
      <ArrowLeft aria-hidden className="size-4" />
      Back to tickets
    </Button>
  );
  if (q.isError && !q.data) {
    const gone = q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 400);
    return (
      <div className="space-y-3">
        {back}
        {gone ? (
          <div role="status" className="space-y-2 rounded-lg border border-dashed p-5 text-sm">
            <strong className="font-display text-base font-semibold">This ticket doesn&apos;t exist</strong>
            <p className="text-muted-foreground">The link may be old, or the ticket was removed.</p>
            <Button size="sm" variant="outline" onClick={onBack}>
              Show all tickets
            </Button>
          </div>
        ) : (
          <ErrorState report={false} what="this ticket" onRetry={() => void q.refetch()} />
        )}
      </div>
    );
  }
  const t = q.data;
  if (!t) {
    return (
      <div role="status" aria-busy="true" aria-label="Loading ticket" className="space-y-3">
        {back}
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const name = firstName(t.raiser?.name ?? t.createdByName, "the customer");
  const status = statusWords(t.status, "staff");
  const urgency = urgencyWords(t.urgency);
  const done = t.status === "done";
  const due = dueLine(t);
  const joined = t.duplicates?.count ?? 0;
  const run = <T,>(m: { mutate: (v: T, o?: { onSuccess?: () => void; onError?: () => void }) => void }, v: T, failed: string, after?: () => void) => {
    setActionError(null);
    m.mutate(v, { onSuccess: after, onError: () => setActionError(failed) });
  };

  const send = (wait: boolean) =>
    run(act.message, { body: text.trim(), audience, ...(wait ? { waitForCustomer: true } : {}) }, "Couldn't send that. What you wrote is still here.", () => setText(""));
  const sendPressed = (wait: boolean) => {
    if (audience === "customer") setPending(wait ? "ask" : "send");
    else send(false);
  };
  const blocker = doneBlocker(outcome, duplicateOf);
  const seen = new Set<string>();
  const candidates = [t.duplicateOf, ...(t.similar ?? [])].filter((x): x is NonNullable<typeof x> => {
    if (!x || x._id === t._id || seen.has(x._id)) return false;
    seen.add(x._id);
    return true;
  });


  return (
    <div className="space-y-3.5">
      {back}
      <Card
        title={titleOf(t)}
        aside={
          <span className="inline-flex gap-1.5">
            <StatusPill tone={urgency.tone}>{urgency.label}</StatusPill>
            <StatusPill tone={status.tone}>{done ? doneWords(t.outcome) : status.label}</StatusPill>
          </span>
        }
      >
        <p className="text-sm text-muted-foreground">
          {ticketLabel(t.ticketNumber)} · {kindAndArea(t.category, t.moduleLabel)} · {t.raiser?.name ?? t.createdByName}
          {t.raiser?.role ? ` (${t.raiser.role})` : ""}, {t.businessName} · {formatDateTime(t.createdAt)}
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Given to</span>
            <Select value={t.assignedToId ?? ""} onValueChange={(v) => run(act.patch, { assignedToId: v === NOBODY ? null : v }, "Couldn't change who it's given to.")} disabled={done || people.isPending}>
              <SelectTrigger aria-label="Given to">
                <SelectValue placeholder="Nobody yet" />
              </SelectTrigger>
              <SelectContent>
                {t.assignedToId ? <SelectItem value={NOBODY}>Nobody yet</SelectItem> : null}
                {(people.data ?? []).map((p) => (
                  <SelectItem key={p._id} value={p._id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {people.isError && <span className="text-micro text-destructive-on-tint">Couldn&apos;t load the team list.</span>}
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Status</span>
            <Select value={t.status === "working" || t.status === "waiting" ? t.status : ""} onValueChange={(v) => run(act.patch, { status: v as "working" | "waiting" }, "Couldn't change the status.")} disabled={done}>
              <SelectTrigger aria-label="Status">
                <SelectValue placeholder={done ? "Done" : "New"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="working">Working on it</SelectItem>
                <SelectItem value="waiting">Waiting on customer</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Urgency</span>
            <Select value={t.urgency} onValueChange={(v) => run(act.patch, { urgency: v as TicketUrgency }, "Couldn't change the urgency.")} disabled={done}>
              <SelectTrigger aria-label="Urgency">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="urgent">Urgent</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="normal">Normal</SelectItem>
              </SelectContent>
            </Select>
            {t.urgencySetBy === "peakhour" ? (
              <span className="text-micro text-muted-foreground">{`Set by Peakhour${t.urgencyReason ? `: ${t.urgencyReason}` : ""}`}</span>
            ) : t.urgencySetBy === "staff" ? (
              <span className="text-micro text-muted-foreground">{`Set by ${t.urgencySetByName || "staff"}`}</span>
            ) : null}
          </label>
        </div>

        {!done && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">{[due, t.assignedToName ? `Given to ${t.assignedToName}` : "Nobody yet"].filter(Boolean).join(" · ")}</span>
            {!t.assignedToId && (
              <Button size="sm" disabled={act.take.isPending} onClick={() => run(act.take, undefined as void, "Couldn't take it. Try again.")}>
                Take it
              </Button>
            )}
          </div>
        )}
        {actionError && (
          <p role="alert" className="text-sm text-destructive-on-tint">
            {actionError}
          </p>
        )}

        <p className="whitespace-pre-wrap text-sm">{t.description}</p>
        {t.blocking && <p className="text-sm text-muted-foreground">Stopping them from selling or serving customers: {t.blocking === "yes" ? "yes" : t.blocking === "partly" ? "partly" : "no"}.</p>}
        <AttachmentGallery items={t.attachments} staff />
        <SentWithIt t={t} />

        <ol aria-label="Conversation" className="space-y-2">
          {staffThread(t.comments).map((c) =>
            c.type === "line" || c.type === "status_change" ? (
              <li key={c._id} className="text-center text-xs text-muted-foreground">
                {c.body} · {formatDateTime(c.createdAt)}
              </li>
            ) : c.type === "note" || c.internal ? (
              <li key={c._id} className="rounded-lg border border-dashed bg-warning/10 px-3 py-2 text-sm">
                <b>Team note · the customer can&apos;t see this</b>
                <p className="whitespace-pre-wrap">{c.body}</p>
                <small className="text-muted-foreground">
                  {c.authorName} · {formatDateTime(c.createdAt)}
                </small>
              </li>
            ) : (
              <li key={c._id} className={`flex flex-col gap-1 ${c.type === "customer" ? "items-end" : "items-start"}`}>
                <div className={`max-w-[85%] space-y-1.5 rounded-lg px-3 py-2 text-sm ${c.type === "customer" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                  <p className="whitespace-pre-wrap">{c.body}</p>
                  <AttachmentGallery items={c.attachments} staff />
                </div>
                <span className="text-micro text-muted-foreground">
                  {c.authorName} · {formatDateTime(c.createdAt)}
                  {c.type === "reply" ? " · the customer sees this" : ""}
                </span>
              </li>
            ),
          )}
        </ol>

        {!done && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) sendPressed(false);
            }}
          >
            <div className="grid gap-1">
              <span id={`aud-${t._id}`} className="text-sm font-medium">
                Who is this for?
              </span>
              <ToggleGroup type="single" variant="outline" aria-labelledby={`aud-${t._id}`} value={audience} onValueChange={(v) => v && setAudience(v as "customer" | "team")}>
                <ToggleGroupItem value="customer">The customer</ToggleGroupItem>
                <ToggleGroupItem value="team">Only our team</ToggleGroupItem>
              </ToggleGroup>
            </div>
            <label htmlFor={`msg-${t._id}`} className="sr-only">
              Your message
            </label>
            <Textarea id={`msg-${t._id}`} rows={3} maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} placeholder={audience === "customer" ? `Reply to ${name}…` : "Write a note for the team…"} className="min-h-20 resize-none" />
            <div className="flex flex-wrap items-center gap-2">
              {audience === "customer" && (
                <Button type="button" size="sm" variant="outline" disabled={!text.trim() || act.message.isPending} onClick={() => sendPressed(true)}>
                  Ask and wait
                </Button>
              )}
              <Button type="submit" size="sm" className="ml-auto" disabled={!text.trim() || act.message.isPending}>
                {act.message.isPending ? "Sending…" : audience === "customer" ? "Send" : "Save note"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">“Ask and wait” sends the reply and sets Waiting on customer. Their answer sets Working on it again.</p>
          </form>
        )}

        {!done && (
          <details className="rounded-lg border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Mark done</summary>
            <div className="grid gap-3 border-t px-3 py-3">
              <div className="grid gap-1">
                <span id={`why-${t._id}`} className="text-sm font-medium">
                  Why it&apos;s done
                </span>
                <ToggleGroup type="single" variant="outline" aria-labelledby={`why-${t._id}`} value={outcome} onValueChange={(v) => v && setOutcome(v as TicketOutcome)} className="flex-wrap">
                  {OUTCOMES.map((o) => (
                    <ToggleGroupItem key={o.key} value={o.key}>
                      {o.short}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              {outcome === "duplicate" && (
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">Same as which ticket?</span>
                  <Select value={duplicateOf ?? ""} onValueChange={setDuplicateOf}>
                    <SelectTrigger aria-label="Same as which ticket">
                      <SelectValue placeholder={candidates.length ? "Choose a ticket" : "No ticket to choose from yet"} />
                    </SelectTrigger>
                    <SelectContent>
                      {candidates.map((c) => (
                        <SelectItem key={c._id} value={c._id}>
                          {ticketLabel(c.ticketNumber)} · {c.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {candidates.length === 0 && <span className="text-micro text-muted-foreground">Join this ticket to the other one first (see What Peakhour thinks), then choose it here.</span>}
                </label>
              )}
              <label className="grid gap-1 text-sm">
                <span className="font-medium">What changed · the customer reads this</span>
                <Textarea rows={3} maxLength={MAX_TEXT} value={note} onChange={(e) => setNote(e.target.value)} className="min-h-20 resize-none" />
              </label>
              {blocker && <p className="text-micro text-muted-foreground">{blocker}</p>}
              <Button className="w-fit" size="sm" disabled={!!blocker || act.done.isPending} onClick={() => setPending("done")}>
                Mark done and tell {name}
              </Button>
            </div>
          </details>
        )}
      </Card>

      <PeakhourThinks t={t} analyzing={act.analyze.isPending} onLook={() => run(act.analyze, undefined as void, "Couldn't look again. Try again.")} onJoin={(other) => run(act.link, other, "Couldn't join the tickets. Try again.")} joining={act.link.isPending} />
      <KnownIssue key={`${t._id}-${t.knownIssue?.title ?? ""}`} t={t} saving={act.setKnown.isPending} onSave={(b) => run(act.setKnown, b, "Couldn't save the known issue. Try again.")} />

      <ConfirmAction
        open={pending === "send" || pending === "ask"}
        onOpenChange={(o) => !o && setPending(null)}
        title={`Send this to ${name}?`}
        what={pending === "ask" ? `${name} gets your message here, by email and on WhatsApp if it is on for them, and the ticket moves to Waiting on customer.` : `${name} gets your message here, by email and on WhatsApp if it is on for them. It can't be taken back.`}
        where={`On ${t.businessName}'s ticket ${ticketLabel(t.ticketNumber)}`}
        cost="Free"
        confirmLabel={pending === "ask" ? `Send and wait for ${name}` : `Send to ${name}`}
        onConfirm={() => send(pending === "ask")}
      />
      <ConfirmAction
        open={pending === "done"}
        onOpenChange={(o) => !o && setPending(null)}
        title={`Mark done and tell ${name}?`}
        what={`The ticket moves to Done · ${outcomeWords(outcome)} and ${name} reads your note.${joined > 0 ? ` The ${joined} joined ${joined === 1 ? "ticket" : "tickets"} finish the same way and each person is told.` : ""}`}
        where={`${t.businessName}, ticket ${ticketLabel(t.ticketNumber)}`}
        stops="They can open it again for 14 days."
        cost="Free"
        confirmLabel="Mark done"
        onConfirm={() => run(act.done, { outcome, ...(note.trim() ? { note: note.trim() } : {}), ...(outcome === "duplicate" ? { duplicateOfId: duplicateOf } : {}) }, "Couldn't mark it done. Try again.", () => setNote(""))}
      />
    </div>
  );
}

function SentWithIt({ t }: { t: StaffTicketDetail }) {
  const c = t.context;
  const page = safePageUrl(c?.url);
  const rows: Array<[string, string]> = [];
  if (c?.pageLabel) rows.push(["Page", c.pageLabel]);
  if (c?.entityType || c?.entityId) rows.push(["Item open", [c?.entityType, c?.entityId].filter(Boolean).join(" · ")]);
  if (c?.lastError) rows.push(["Last error", `${lastErrorLine(c.lastError)}${c.lastError.path ? ` · ${c.lastError.path}` : ""}`]);
  if (c?.role) rows.push(["Role", c.role]);
  if (c?.userAgent || c?.viewport || c?.timeZone) rows.push(["Device", [c?.userAgent ? browserLabel(c.userAgent) : "", c?.viewport?.replace("x", "×"), c?.timeZone].filter(Boolean).join(" · ")]);
  if (c?.appVersion) rows.push(["App version", c.appVersion]);
  return (
    <details className="rounded-lg border">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Sent with it</summary>
      <div className="grid gap-1.5 border-t px-3 py-2 text-sm">
        {rows.length === 0 ? <span className="text-muted-foreground">The customer sent nothing but their words.</span> : null}
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap gap-2">
            <span className="w-24 shrink-0 text-muted-foreground">{k}</span>
            <span className="min-w-0 flex-1 break-words">{v}</span>
          </div>
        ))}
        {page && (
          <Button asChild size="sm" variant="outline" className="mt-1 w-fit">
            <a href={page} target="_blank" rel="noopener noreferrer">
              Open the page they were on
            </a>
          </Button>
        )}
      </div>
    </details>
  );
}

/** The digits of a ticket number: "#0412", "FBK-0412" and "0412" are one ticket. */
const numberKey = (n: string): string => n.trim().replace(/^#/, "").replace(/^FBK-/i, "").replace(/^0+/, "");

/** The "Join them" rows: each ticket once, never this one, and never the ticket it is already joined to. */
function joinRows(t: StaffTicketDetail) {
  const seen = new Set<string>([t._id, ...(t.duplicateOf ? [t.duplicateOf._id] : [])]);
  return (t.similar ?? []).filter((x) => (seen.has(x._id) ? false : (seen.add(x._id), true)));
}

function PeakhourThinks({ t, analyzing, onLook, onJoin, joining }: { t: StaffTicketDetail; analyzing: boolean; onLook: () => void; onJoin: (id: string) => void; joining: boolean }) {
  const ai = t.aiAnalysis;
  const [number, setNumber] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const joinByNumber = async () => {
    setJoinError(null);
    const wanted = number.trim().replace(/^#/, "");
    if (!wanted) return;
    try {
      const found = await staffSupportApi.list({ tab: "all", q: wanted });
      const want = numberKey(wanted);
      const match = found.items.find((i) => i.ticketNumber !== null && numberKey(i.ticketNumber) === want && i._id !== t._id);
      if (!match) setJoinError("No ticket has that number.");
      else onJoin(match._id);
    } catch {
      setJoinError("Couldn't look that ticket up. Try again.");
    }
  };
  return (
    <Card title="What Peakhour thinks" aside="free · read when it arrived">
      {ai ? (
        <div className="space-y-2 text-sm">
          {ai.rootCauseHypothesis && (
            <p>
              <b>Likely cause</b>
              <span className="block text-muted-foreground">{ai.rootCauseHypothesis}</span>
            </p>
          )}
          {ai.suggestedActions?.[0]?.action && (
            <p>
              <b>First step</b>
              <span className="block text-muted-foreground">{ai.suggestedActions[0].action}</span>
            </p>
          )}
          {!ai.rootCauseHypothesis && !ai.suggestedActions?.length && ai.summary && <p className="text-muted-foreground">{ai.summary}</p>}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Peakhour hasn&apos;t read this ticket yet.</p>
      )}
      {t.duplicateOf && (
        <p className="text-sm">
          <b>Joined to</b> {ticketLabel(t.duplicateOf.ticketNumber)} · {t.duplicateOf.title}
          {t.duplicateOf.businessName ? ` (${t.duplicateOf.businessName})` : ""}
        </p>
      )}
      {(t.duplicates?.count ?? 0) > 0 && (
        <div className="text-sm">
          <b>Joined to this ticket · {t.duplicates?.count}</b>
          <ul className="text-muted-foreground">
            {t.duplicates?.items.map((d) => (
              <li key={d._id}>
                {ticketLabel(d.ticketNumber)} · {d.title}
                {d.businessName ? ` (${d.businessName})` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {joinRows(t).map((s) => (
        <div key={s._id} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1">
            <b>Same as</b> {ticketLabel(s.ticketNumber)} · {s.title}
          </span>
          <Button size="sm" variant="outline" disabled={joining} onClick={() => onJoin(s._id)}>
            Join them
          </Button>
        </div>
      ))}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void joinByNumber();
        }}
      >
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Same as another ticket?</span>
          <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="Ticket number" aria-label="Ticket number to join" className="w-40" />
        </label>
        <Button type="submit" size="sm" variant="outline" disabled={!number.trim() || joining}>
          Join them
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={analyzing} onClick={onLook}>
          {analyzing ? "Looking…" : "Look again"}
        </Button>
      </form>
      {joinError && (
        <p role="alert" className="text-sm text-destructive-on-tint">
          {joinError}
        </p>
      )}
      <p className="text-xs text-muted-foreground">A guess to start from. The customer never sees it.</p>
    </Card>
  );
}

function KnownIssue({ t, saving, onSave }: { t: StaffTicketDetail; saving: boolean; onSave: (b: { title: string; active: boolean }) => void }) {
  const [title, setTitle] = useState(t.knownIssue?.title ?? "");
  const active = t.knownIssue?.active === true;
  return (
    <Card title="Known issue" aside={active ? "Showing to customers" : "Not set"}>
      <p className="text-sm text-muted-foreground">
        A short public title. A business that describes the same problem sees it and can add itself instead of raising another ticket. Never put a customer or business name in it.
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) onSave({ title: title.trim(), active: true });
        }}
      >
        <label className="grid min-w-52 flex-1 gap-1 text-sm">
          <span className="font-medium">Public title</span>
          <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Product pictures show grey boxes on Stock" />
        </label>
        <Button type="submit" size="sm" disabled={!title.trim() || saving}>
          {active ? "Update known issue" : "Set as known issue"}
        </Button>
        {active && (
          <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => onSave({ title: title.trim() || (t.knownIssue?.title ?? ""), active: false })}>
            Stop showing it
          </Button>
        )}
      </form>
    </Card>
  );
}
