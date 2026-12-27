"use client";

import { useState } from "react";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHANNEL_COPY, CHANNEL_MODE_OPTIONS, autoWriteErrorMessage, channelMeaning, selfConfirmText, type AutoWriteChannelRow, type AutoWriteInput, type AutoWriteStatus, type ChannelMode } from "@/lib/auto-write";

export interface ChannelModesViewProps {
  channels: AutoWriteChannelRow[];
  allChannelsOff: boolean;
  /** Another save is running (this card's or the host's): every control waits, so no two PUTs are ever in flight. */
  busy: boolean;
  /** May this person change anything here? Owners and admins only, like every other automatic-writing control. */
  canChange: boolean;
  error: string | null;
  /** The channel whose Post by itself confirm is showing. */
  confirming: string | null;
  onChoose: (row: AutoWriteChannelRow, mode: ChannelMode) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/** The per-channel control as a pure view: one row per channel, Off / Ask me first / Post by itself, with the meaning of the chosen one beneath. */
export function ChannelModesView(p: ChannelModesViewProps) {
  const asking = p.channels.find((c) => c.channel === p.confirming);
  return (
    <section className="grid gap-2" aria-label={CHANNEL_COPY.heading} data-testid="channel-modes">
      <h3 className="text-sm font-medium">{CHANNEL_COPY.heading}</h3>
      {p.allChannelsOff ? (
        <p role="status" className="text-micro text-muted-foreground" data-testid="channel-modes-all-off">
          {CHANNEL_COPY.allOff}
        </p>
      ) : null}
      <ul className="divide-y rounded-lg border">
        {p.channels.map((c) => (
          <li key={c.channel} className="grid gap-1.5 p-3" data-testid={`channel-mode-${c.channel}`}>
            {/* the api's name is the visible one (it matches the control's name), the catalogue supplies only the official logo */}
            <ChannelLogo channel={c.channel} label={c.name} showName />
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={c.mode}
              disabled={p.busy || !p.canChange}
              aria-label={`Automatic writing for ${c.name}`}
              className="flex-wrap justify-start"
              onValueChange={(v) => {
                if (v && v !== c.mode) p.onChoose(c, v as ChannelMode);
              }}
            >
              {CHANNEL_MODE_OPTIONS.map((o) => (
                <ToggleGroupItem key={o.key} value={o.key} className="px-3" aria-label={`${o.label} for ${c.name}`} disabled={p.busy || !p.canChange || (o.key === "self" && !c.canSelf && c.mode !== "self")}>
                  {o.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="text-micro text-muted-foreground">{channelMeaning(c.mode)}</p>
            {!p.canChange || !c.canSelf ? <p className="text-micro text-muted-foreground">{CHANNEL_COPY.ownersOnly}</p> : null}
            {c.connectionUnknown ? <p className="text-micro text-muted-foreground">{CHANNEL_COPY.connectionUnknown}</p> : c.needsReconnect ? <p className="text-micro text-muted-foreground">{CHANNEL_COPY.needsReconnect}</p> : !c.connected ? <p className="text-micro text-muted-foreground">{CHANNEL_COPY.notConnected}</p> : null}
          </li>
        ))}
      </ul>
      {p.error ? (
        <p role="alert" className="text-sm text-destructive-on-tint" data-testid="channel-modes-error">
          {p.error}
        </p>
      ) : null}
      <ConfirmAction
        open={asking !== undefined}
        onOpenChange={(o) => {
          if (!o) p.onCancel();
        }}
        title={CHANNEL_COPY.confirmTitle}
        what={asking ? selfConfirmText(asking.name) : ""}
        where={asking?.name}
        stops="You can change this back here at any time."
        confirmLabel={CHANNEL_COPY.confirmYes}
        cancelLabel={CHANNEL_COPY.confirmKeep}
        pending={p.busy}
        onConfirm={p.onConfirm}
      />
    </section>
  );
}

/** The confirm state around the pure view: Off and Ask me first save at once; Post by itself asks first. The saving itself belongs to the host (`onChannel`), so one busy flag covers every save on the screen. */
export function useChannelConfirm(onChannel: (channel: string, mode: ChannelMode) => void) {
  const [confirming, setConfirming] = useState<string | null>(null);
  return {
    confirming,
    onChoose: (row: AutoWriteChannelRow, mode: ChannelMode) => (mode === "self" ? setConfirming(row.channel) : onChannel(row.channel, mode)),
    onConfirm: () => {
      const c = confirming;
      setConfirming(null);
      if (c) onChannel(c, "self");
    },
    onCancel: () => setConfirming(null),
  };
}

/**
 * The control for a host that has its own save and busy flag (Settings > Autonomy): `save` is the host's PUT, `busy` is true while ANY of the host's saves runs, so no two are in flight at
 * once. A refusal is said in the api's words.
 */
export function ChannelModes({ status, canChange, busy, save }: { status: AutoWriteStatus; canChange: boolean; busy: boolean; save: (input: AutoWriteInput) => Promise<unknown> }) {
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState(false);
  const confirm = useChannelConfirm((channel, mode) => {
    setError(null);
    setMine(true);
    void save({ channels: { [channel]: mode } })
      .catch((err: unknown) => setError(autoWriteErrorMessage(err)))
      .finally(() => setMine(false));
  });
  const channels = status.channels ?? [];
  if (channels.length === 0) return null;
  return <ChannelModesView channels={channels} allChannelsOff={status.allChannelsOff === true} busy={busy || mine} canChange={canChange && status.canChange !== false} error={error} {...confirm} />;
}
