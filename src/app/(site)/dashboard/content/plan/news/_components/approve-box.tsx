"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ChannelIconCompact } from "@/components/brand/channel-icon";
import { homeSummaryKey } from "@/hooks/use-home-summary";
import { needsOkApi, needsOkKeys, type NeedsOkChannel } from "@/hooks/use-needs-ok";
import { approvedMessage, calendarPostHref, errorCode, errorWords, inputValue, maxInput, minInput, undoWindowOpen, whenLabel } from "@/lib/content-needs-ok";
import { CONTENT_CALENDAR } from "@/lib/content-nav";
import { PressBox } from "../../_components/press-box";
import type { NewsStory } from "../_lib/news-api";
import { approveWhen, planTimes, publicLine, timesProblem, type Spread } from "../_lib/news-view";

const APPROVED_KEYS = [needsOkKeys.all, ["pipeline-ideas"], ["needs-you"], ["scheduler:items"], ["linkedin-scheduled-items"], homeSummaryKey] as const;

/**
 * "When should this go out?": the box that exists only after Approve and schedule is pressed. Your best time or a day and time you pick, one row per channel (Change time, Add another,
 * Remove), and under More choices how several channels go out, the reminder, and the reminder. Approving is Needs your OK's own approve, so a post approved here leaves that page too.
 * Free: the Peaks were spent when it was written.
 */
export function ApproveBox({ story, zone, open, onClose, returnFocusTo, onDone }: { story: NewsStory; zone: string; open: boolean; onClose: () => void; returnFocusTo: React.RefObject<HTMLElement | null>; onDone: (words: { calendar?: boolean }) => void }) {
  return (
    <PressBox open={open} onClose={onClose} label={`Approve and schedule: ${story.row.title}`} returnFocusTo={returnFocusTo} className="border-primary shadow-lg">
      {/* mounted only while open, so its state starts fresh each time and nothing runs while it is closed */}
      <Body story={story} zone={zone} onClose={onClose} onDone={onDone} />
    </PressBox>
  );
}

function Body({ story, zone, onClose, onDone }: { story: NewsStory; zone: string; onClose: () => void; onDone: (w: { calendar?: boolean }) => void }) {
  const { row } = story;
  const qc = useQueryClient();
  const now = useMemo(() => new Date(), []);
  const [chosen, setChosen] = useState<string[]>(() => row.channels.filter((c) => c.chosen).map((c) => c.channel));
  const [mode, setMode] = useState<"best" | "pick">("best");
  const [pick, setPick] = useState(() => inputValue({ at: null, suggestedAt: row.channels.find((c) => c.chosen)?.suggestedAt ?? null }, zone, now));
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [spread, setSpread] = useState<Spread>("best");
  const [remind, setRemind] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosenRows = row.channels.filter((c) => chosen.includes(c.channel));
  const others = row.channels.filter((c) => !chosen.includes(c.channel));
  const input = { channels: chosenRows, now, zone, mode, pick, overrides, spread } as const;
  const times = planTimes(input); // cheap and pure: the React Compiler keeps it from running again when nothing it reads changed
  const problem = timesProblem(input, row.usefulUntil);
  // a time that is wrong is said first (in "pick" mode an empty or past time is the problem, not "no suggested time")
  const missing = chosen.length === 0 ? "Choose a channel to post on." : problem ?? (times.some((t) => !t.at) ? "Pick a time: there is no suggested time yet." : null);
  const when = approveWhen(times, zone, now);

  // the same rows are shown on Needs your OK, Plan, Calendar and Home: every way out of this box refreshes all of them
  const refreshAll = () => { for (const key of APPROVED_KEYS) void qc.invalidateQueries({ queryKey: key }); };

  const approve = useMutation({
    mutationFn: (chosenTimes: Array<{ channel: string; at: string }>) => needsOkApi.approve(row, chosenTimes, { remindMe: remind }),
    onSuccess: (done) => {
      const n = done.scheduled.length;
      refreshAll();
      if (n === 0) {
        setError(approvedMessage(0, done.notScheduled));
        return;
      }
      const undo = undoWindowOpen(done.undoUntil);
      const calendar = calendarPostHref(done.scheduled);
      toast.success(approvedMessage(n, done.notScheduled), {
        ...(undo ? { action: { label: "Undo", onClick: () => void needsOkApi.undoApprove(row).then(refreshAll).catch((e) => toast.error(errorWords(e, zone))) } } : {}),
        // a client-side link (no page load, no use of the Cancel slot)
        ...(calendar ? { description: <Link href={calendar} className="underline underline-offset-2">Open on Calendar</Link> } : {}),
      });
      onDone({});
    },
    onError: (e) => {
      const code = errorCode(e);
      if (code === "ALREADY_DECIDED" || code === "NOT_PENDING") {
        refreshAll();
        onDone({ calendar: true });
        return;
      }
      setError(code === null || code === "INTERNAL" ? "Couldn't schedule this post. It is still waiting here for your OK." : errorWords(e, zone));
    },
  });

  // ★THE CLOCK MOVES WHILE THE BOX IS OPEN: at the press the times are worked out again against the time NOW, so a "best time" that has just passed (or a picked time gone stale) is refused here, in words, never sent.
  const press = () => {
    setError(null);
    const at = new Date();
    const fresh = { ...input, now: at };
    const stale = timesProblem(fresh, row.usefulUntil);
    const again = planTimes(fresh);
    if (stale || again.some((t) => !t.at)) {
      setError(stale ?? "Pick a time: there is no suggested time yet.");
      return;
    }
    approve.mutate(again.map((t) => ({ channel: t.channel, at: t.at! })));
  };

  const change = (channel: string, local: string) => setOverrides((o) => ({ ...o, [channel]: local }));

  return (
    <>
      <h3 data-press-focus tabIndex={-1} className="font-display text-[0.9375rem] font-semibold outline-none">When should this go out?</h3>

      <RadioGroup value={mode} onValueChange={(v) => { setMode(v as "best" | "pick"); setOverrides({}); setError(null); }} aria-label="When" className="flex flex-wrap gap-2">
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
          <RadioGroupItem value="best" /> Your best time{mode === "best" && when ? ` · ${when}` : ""}
        </label>
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
          <RadioGroupItem value="pick" /> Pick a day and time
        </label>
      </RadioGroup>
      {mode === "pick" ? (
        <Input type="datetime-local" aria-label="Day and time" value={pick} min={minInput(zone, now)} max={maxInput(row.usefulUntil, zone)} onChange={(e) => { setPick(e.target.value); setError(null); }} className="w-fit" />
      ) : null}

      <ul className="m-0 flex list-none flex-col p-0">
        {chosenRows.map((c) => (
          <ChannelLine key={c.channel} c={c} at={times.find((t) => t.channel === c.channel)?.at ?? null} zone={zone} now={now} remind={remind}
            editing={editing === c.channel} value={overrides[c.channel] ?? inputValue({ at: times.find((t) => t.channel === c.channel)?.at ?? c.at, suggestedAt: c.suggestedAt }, zone, now)}
            min={minInput(zone, now)} max={maxInput(row.usefulUntil, zone)}
            onEdit={() => setEditing(editing === c.channel ? null : c.channel)} onChange={(v) => { change(c.channel, v); setError(null); }}
            onRemove={chosen.length > 1 ? () => { setChosen(chosen.filter((x) => x !== c.channel)); setOverrides((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== c.channel))); } : undefined} />
        ))}
        <li className="flex flex-wrap items-center gap-2 border-t py-2 text-sm">
          <span className="min-w-0 flex-1"><b className="font-medium">Add another channel</b><span className="block text-micro text-muted-foreground">Only the channels you choose here get the post.</span></span>
          {others.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="outline"><Plus aria-hidden /> Add</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {others.map((c) => <DropdownMenuItem key={c.channel} onSelect={() => setChosen([...chosen, c.channel])}>{c.name}</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : <span className="text-micro text-muted-foreground">No other channel is offered for this post.</span>}
        </li>
      </ul>

      <details className="group rounded-lg border bg-card px-3.5 py-2.5 text-sm">
        <summary className="cursor-pointer font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">More choices</summary>
        <div className="flex flex-col gap-2.5 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span id="news-spread" className="min-w-0 flex-1"><b className="font-medium">With more than one channel</b><span className="block text-micro text-muted-foreground">Each at its own best time, all at once, or one after another</span></span>
            <ToggleGroup type="single" variant="outline" size="sm" aria-labelledby="news-spread" value={spread} disabled={chosen.length < 2} onValueChange={(v) => v && setSpread(v as Spread)}>
              <ToggleGroupItem value="best">Best time</ToggleGroupItem>
              <ToggleGroupItem value="same">All at once</ToggleGroupItem>
              <ToggleGroupItem value="turn">In turn</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1"><label htmlFor="news-remind" className="font-medium">Remind me, and I&apos;ll post it myself</label><span className="block text-micro text-muted-foreground">You get the text and a reminder at that time</span></span>
            <Switch id="news-remind" checked={remind} onCheckedChange={setRemind} />
          </div>
        </div>
      </details>

      <p className="text-sm text-muted-foreground">{publicLine(chosenRows.map((c) => c.name), remind)} You can stop it in <Link className="underline" href={CONTENT_CALENDAR}>Calendar</Link> until then. No more Peaks are used.</p>
      {error ? <p role="alert" className="text-sm text-destructive-on-tint">{error}</p> : missing ? <p className="text-micro text-muted-foreground">{missing}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={approve.isPending || !!missing} onClick={press}>
          {approve.isPending ? "Scheduling…" : <>Approve{when ? ` for ${when}` : ""} <span className="font-normal opacity-80">· free</span></>}
        </Button>
        <Button type="button" variant="ghost" disabled={approve.isPending} onClick={onClose}>Back</Button>
      </div>
    </>
  );
}

function ChannelLine({ c, at, zone, now, remind, editing, value, min, max, onEdit, onChange, onRemove }: { c: NeedsOkChannel; at: string | null; zone: string; now: Date; remind: boolean; editing: boolean; value: string; min: string; max: string | undefined; onEdit: () => void; onChange: (v: string) => void; onRemove: (() => void) | undefined }) {
  return (
    <li className="flex flex-wrap items-center gap-2 border-t py-2 text-sm">
      <ChannelIconCompact channel={c.channel} />
      <span className="min-w-0 flex-1">
        <b className="font-medium">{c.name}</b>
        <span className="block text-micro text-muted-foreground">{remind ? "A reminder" : "Public"} · {at ? `${whenLabel(at, zone, now)}, ${zoneName(zone)}` : "No time yet"}</span>
      </span>
      {editing ? <Input type="datetime-local" aria-label={`${c.name} day and time`} value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} className="w-fit" /> : null}
      <Button type="button" size="sm" variant="outline" aria-expanded={editing} onClick={onEdit}>{editing ? "Done" : "Change time"}</Button>
      {onRemove ? <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${c.name}`} onClick={onRemove}>Remove</Button> : null}
    </li>
  );
}

/** "Kochi time" style: the zone's city, which is what a merchant calls their clock. */
const zoneName = (zone: string): string => `${(zone.split("/").pop() ?? zone).replace(/_/g, " ")} time`;
