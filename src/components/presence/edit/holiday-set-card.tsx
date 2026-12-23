"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useEditCapabilities, useHolidayAutonomy, useHolidaySet, useWaitingHoliday } from "@/hooks/use-presence-edit";
import { keepInViewInBrowser } from "@/lib/keep-in-view";
import { capabilityFor, errorWords, holidayApprovedWords, type ChangeCardData, type HolidayMode } from "@/lib/presence-edit";

const MODE_LABEL: Record<HolidayMode, string> = { off: "Off", ask: "Ask me first", auto: "Send by itself" };
const MODE_HELP: Record<HolidayMode, string> = {
  off: "Peakhour does not prepare holiday hours.",
  ask: "Peakhour prepares them and waits for your approval.",
  auto: "Peakhour prepares them and sends them. Each one shows in your Activity.",
};

/**
 * Holiday hours across your places. The autonomy setting (Off, Ask me first, Send by itself) is the owner's or an admin's to set; everyone else reads it.
 * "Prepare for all places" makes ONE holiday set (a change per place, each sent on its own) and ONE approval sends every place that is ticked. A place we
 * could not prepare says why. Sending is always the place's own call: a place that fails does not stop the others.
 */
export function HolidaySetCard({ listingId }: { listingId: string | undefined }) {
  const auto = useHolidayAutonomy();
  const set = useHolidaySet(listingId);
  const caps = useEditCapabilities();
  const [items, setItems] = useState<ChangeCardData[] | null>(null);
  const [skipped, setSkipped] = useState<Array<{ listingId: string; network: string; message?: string }>>([]);
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [sentNote, setSentNote] = useState<string | null>(null);
  const canApprove = caps.data?.can?.approve === true;
  // Holiday hours already waiting in ANY place (Peakhour prepared them, or a person did), so one approval here sends them all.
  const waiting = useWaitingHoliday(canApprove);
  // Do next links here (#holiday-set). The card draws after its data and the cards around it settle later still, so keep it in view for a moment.
  const ready = !auto.isPending;
  useEffect(() => {
    if (!ready || typeof window === "undefined" || window.location.hash !== "#holiday-set") return;
    const el = document.getElementById("holiday-set");
    return el ? keepInViewInBrowser(el) : undefined;
  }, [ready]);

  if (auto.isPending) return <Card className="p-4 text-sm text-muted-foreground" aria-busy="true">Loading holiday hours settings...</Card>;
  if (auto.isError) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm" role="alert">
        <span>We could not read your holiday hours setting. This is a problem loading it, not a missing setting.</span>
        <Button size="sm" variant="outline" onClick={() => void auto.refetch()}>Try again</Button>
      </Card>
    );
  }
  const { mode, canSet } = auto.data;
  // what can be approved here: what is waiting in every place, plus the set just prepared (each once)
  const shown = [...new Map([...(waiting.data ?? []), ...(items ?? [])].map((i) => [i.id, i])).values()];
  const chosen = shown.filter((i) => !left.has(i.id));
  // The network's name for the sentence: said only when every chosen place is on the same network.
  const labels = [...new Set(chosen.map((i) => capabilityFor(caps.data, i.network)?.label ?? ""))];
  const networkLabel = labels.length === 1 && labels[0] ? labels[0] : "the network";

  return (
    <Card id="holiday-set" className="scroll-mt-4 space-y-3 p-4" data-testid="holiday-set-card">
      <div>
        <h2 className="text-base font-semibold">Holiday hours</h2>
        <p className="text-sm text-muted-foreground">{MODE_HELP[mode]}</p>
      </div>
      <fieldset className="flex flex-wrap gap-2" disabled={!canSet || set.setMode.isPending}>
        <legend className="sr-only">Send holiday hours</legend>
        {(auto.data.modes ?? (["off", "ask", "auto"] as HolidayMode[])).map((k) => (
          <label key={k} className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm ${mode === k ? "border-primary bg-primary/5 font-medium" : ""}`}>
            <input type="radio" name="holiday-mode" value={k} checked={mode === k} onChange={() => set.setMode.mutate(k)} />
            {MODE_LABEL[k]}
          </label>
        ))}
      </fieldset>
      {!canSet ? <p className="text-xs text-muted-foreground">Only an owner or admin can change this.</p> : null}
      <p className="text-xs text-muted-foreground">Send by itself is also set in <Link className="underline" href="/dashboard/settings/autonomy">Settings › Autonomy</Link> and is for owners and admins only.</p>
      {set.setMode.isError ? <p role="alert" className="text-sm text-destructive">{errorWords(set.setMode.error)}</p> : null}

      {canSet && mode !== "off" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={set.prepare.isPending}
            onClick={() => {
              setSentNote(null);
              set.prepare.mutate({}, {
                onSuccess: (r) => {
                  setItems(r.items.filter((i) => i.status === "proposed" || i.status === "validated"));
                  setLeft(new Set());
                  setSkipped(r.places.filter((p) => p.status !== "prepared"));
                  const byItself = r.places.filter((p) => p.approvedBySystem);
                  if (byItself.length > 0) setSentNote(`Sent to ${byItself.filter((p) => p.sent).length} of ${byItself.length} places by itself.${byItself.some((p) => p.held) ? " Some are held until sending is switched on." : ""}`);
                },
              });
            }}
          >
            {set.prepare.isPending ? "Preparing..." : "Prepare for all places"}
          </Button>
        </div>
      ) : null}
      {set.prepare.isError ? <p role="alert" className="text-sm text-destructive">{errorWords(set.prepare.error)}</p> : null}

      {caps.isPending ? <p className="text-sm text-muted-foreground" aria-busy="true">Checking what you can approve...</p> : null}
      {caps.isError ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          We could not check what you can approve. This is a problem loading it, not a missing permission.
          <Button size="sm" variant="outline" onClick={() => void caps.refetch()}>Try again</Button>
        </p>
      ) : null}
      {caps.data && !canApprove ? (
        <p className="text-sm text-muted-foreground">
          Only an owner or admin can approve holiday hours. See what is waiting in <Link className="underline" href="/dashboard/presence/requests">Requests</Link>.
        </p>
      ) : null}
      {canApprove && waiting.isError ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          We could not read the holiday hours waiting for approval. This is a problem loading them, not an empty list.
          <Button size="sm" variant="outline" onClick={() => void waiting.refetch()}>Try again</Button>
        </p>
      ) : null}
      {canApprove && waiting.isPending ? <p className="text-sm text-muted-foreground" aria-busy="true">Loading the holiday hours waiting for approval...</p> : null}
      {canApprove && !waiting.isPending && !waiting.isError && shown.length === 0 ? <p className="text-sm text-muted-foreground">No holiday hours are waiting for your approval.</p> : null}
      {canApprove && shown.length > 0 ? (
        <div className="space-y-2">
          <ul className="flex flex-col gap-1 text-sm" aria-label="Places in this holiday set">
            {shown.map((i) => (
              <li key={i.id}>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={!left.has(i.id)} onChange={(e) => setLeft((s) => { const n = new Set(s); if (e.target.checked) n.delete(i.id); else n.add(i.id); return n; })} />
                  <span>{i.network} · place {i.listingId.slice(-4)}</span>
                </label>
              </li>
            ))}
          </ul>
          <Button
            size="sm"
            disabled={chosen.length === 0 || set.approve.isPending}
            onClick={() =>
              set.approve.mutate(chosen.map((i) => i.id), {
                onSuccess: (r) => {
                  setSentNote(holidayApprovedWords(r.results, networkLabel));
                  setItems(null);
                  setLeft(new Set());
                },
              })
            }
          >
            {set.approve.isPending ? "Sending..." : `Approve and send to ${chosen.length} ${chosen.length === 1 ? "place" : "places"}`}
          </Button>
        </div>
      ) : null}
      {set.approve.isError ? <p role="alert" className="text-sm text-destructive">{errorWords(set.approve.error)}</p> : null}
      {skipped.length > 0 ? (
        <ul className="text-xs text-muted-foreground" aria-label="Places not prepared">
          {skipped.map((p) => <li key={`${p.listingId}|${p.network}`}>{p.network} · place {p.listingId.slice(-4)}: {p.message ?? "not prepared"}</li>)}
        </ul>
      ) : null}
      {sentNote ? <p role="status" className="text-sm">{sentNote}</p> : null}
    </Card>
  );
}
