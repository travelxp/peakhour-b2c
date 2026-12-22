"use client";

import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/console";
import { cn } from "@/lib/utils";
import { metaLine, stateOf } from "../lib/source-view";
import { useSourceActions } from "../lib/use-source-actions";
import type { TrustedSource } from "../types";
import { EditPanel } from "./edit-panel";
import { SourceIcon } from "./source-icon";

/**
 * One source in a list. In use: Edit and Pause. Paused: Turn back on. Turned down: Bring it back, only when the api says the merchant may (`canBringBack`); a Peakhour takedown says "Contact support to restore" instead. (A suggestion has its buttons in Needs you and in the Suggested list: see NeedsYouCard.)
 * The grey line is built by `metaLine`, which never says a source was read when Peakhour cannot read that kind of source yet.
 */
export function SourceRow({ source, now, highlighted, editing, onEdit, canChange }: { source: TrustedSource; now: Date; highlighted: boolean; editing: boolean; onEdit: (open: boolean) => void; canChange: boolean }) {
  const actions = useSourceActions(source);
  const state = stateOf(source);
  const name = source.displayName;
  return (
    <div id={`source-${source._id}`} data-highlighted={highlighted ? "true" : undefined} className={cn("border-t first:border-t-0", highlighted && "bg-primary/5 ring-2 ring-inset ring-primary")}>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <SourceIcon type={source.type} />
        <div className="min-w-0 flex-1 basis-56">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="text-xs text-muted-foreground">
            {source.status === "rejected" && source.rejectionReason ? `${source.rejectedBy === "user" ? "You said" : "Peakhour removed it"}: ${source.rejectionReason} · ` : ""}
            {metaLine(source, now)}
          </p>
        </div>
        <StatusPill tone={state.tone}>{state.label}</StatusPill>
        {canChange ? (
          <div className="flex gap-1">
            {source.status === "active" ? (
              <>
                <Button size="sm" variant="ghost" aria-label={`Edit ${name}`} aria-expanded={editing} disabled={actions.busy} onClick={() => onEdit(!editing)}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" aria-label={`Pause ${name}`} disabled={actions.busy} onClick={() => actions.pause.mutate()}>
                  {actions.pause.isPending ? "Pausing…" : "Pause"}
                </Button>
              </>
            ) : null}
            {source.status === "inactive" && source.canBringBack !== false ? (
              <Button size="sm" variant="outline" aria-label={`Turn ${name} back on`} disabled={actions.busy} onClick={() => actions.turnOn.mutate()}>
                {actions.turnOn.isPending ? "Turning on…" : "Turn back on"}
              </Button>
            ) : null}
            {source.status === "rejected" && source.canBringBack === true ? (
              <Button size="sm" variant="outline" aria-label={`Bring ${name} back`} disabled={actions.busy} onClick={() => actions.bringBack.mutate()}>
                {actions.bringBack.isPending ? "Bringing it back…" : "Bring it back"}
              </Button>
            ) : null}
            {(source.status === "rejected" && source.canBringBack !== true) || (source.status === "inactive" && source.canBringBack === false) ? (
              <p className="max-w-56 text-xs text-muted-foreground">Peakhour took this down. Contact support to restore.</p>
            ) : null}
          </div>
        ) : null}
      </div>
      {editing && source.status === "active" && canChange ? <EditPanel source={source} onClose={() => onEdit(false)} /> : null}
    </div>
  );
}
