"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PriceButton } from "@/components/console";
import { roleOf } from "../lib/source-view";
import { useSourceActions } from "../lib/use-source-actions";
import type { FetchFrequency, PatchSourceInput, SourceRole, TrustedSource } from "../types";
import { Segmented } from "./segmented";

const FREQUENCIES: { value: FetchFrequency; label: string }[] = [
  { value: "hourly", label: "Every hour" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "manual", label: "Only when I ask" },
];

const ROLES: { value: SourceRole; label: string }[] = [
  { value: "news", label: "News" },
  { value: "own", label: "Your own words and people you follow" },
];

/**
 * "Edit a source", opened under the row it belongs to. The name, how often it is read and where it is listed can change; the address cannot (to change it, add the new one
 * and pause this one). The reliability figure is read-only: Peakhour uses it to decide which source leads a story.
 */
export function EditPanel({ source, onClose }: { source: TrustedSource; onClose: () => void }) {
  const actions = useSourceActions(source);
  const [name, setName] = useState(source.displayName);
  const [frequency, setFrequency] = useState<FetchFrequency>(source.fetchFrequency);
  const [role, setRole] = useState<SourceRole>(roleOf(source));
  const trimmed = name.trim();
  const changes: PatchSourceInput = {
    ...(trimmed && trimmed !== source.displayName ? { displayName: trimmed } : {}),
    ...(frequency !== source.fetchFrequency ? { fetchFrequency: frequency } : {}),
    ...(role !== roleOf(source) ? { sourceRole: role } : {}),
  };
  const dirty = Object.keys(changes).length > 0;
  const nameId = `edit-name-${source._id}`;

  return (
    <form
      aria-label={`Edit ${source.displayName}`}
      className="flex flex-col gap-3 border-t bg-muted/30 px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!dirty || !trimmed) return;
        actions.save.mutate(changes, { onSuccess: onClose });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={nameId}>Name</Label>
          <Input id={nameId} value={name} maxLength={256} onChange={(e) => setName(e.target.value)} aria-invalid={!trimmed} />
          {!trimmed ? <p className="text-xs text-destructive">A source needs a name.</p> : null}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`edit-address-${source._id}`}>Address</Label>
          <Input id={`edit-address-${source._id}`} value={source.identifier} readOnly aria-describedby={`edit-address-hint-${source._id}`} />
          <p id={`edit-address-hint-${source._id}`} className="text-xs text-muted-foreground">To change the address, add the new one and pause this one.</p>
        </div>
      </div>
      <div className="grid gap-1.5">
        <span className="text-sm font-medium">How often to read it</span>
        <Segmented label="How often to read it" value={frequency} onChange={setFrequency} options={FREQUENCIES} disabled={actions.busy} />
      </div>
      <div className="grid gap-1.5">
        <span className="text-sm font-medium">List it under</span>
        <Segmented label="List it under" value={role} onChange={setRole} options={ROLES} disabled={actions.busy} />
      </div>
      <p className="text-sm text-muted-foreground">
        How reliable: <b className="text-foreground">{Math.round(source.trustScore * 100)} out of 100</b>. Peakhour uses this to decide which source leads a story.
      </p>
      <div className="flex flex-wrap gap-2">
        <PriceButton size="sm" type="submit" price={0} disabled={!dirty || !trimmed || actions.busy}>
          {actions.save.isPending ? "Saving…" : "Save"}
        </PriceButton>
        {source.status === "active" ? (
          <Button size="sm" variant="outline" type="button" disabled={actions.busy} onClick={() => actions.pause.mutate(undefined, { onSuccess: onClose })}>
            Pause
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" type="button" disabled={actions.busy} onClick={onClose}>
          Close
        </Button>
      </div>
    </form>
  );
}
