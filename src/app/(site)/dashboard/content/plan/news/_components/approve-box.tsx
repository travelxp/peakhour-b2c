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
import { schedulerFeatureEnabled, useSchedulerEntitlements } from "@/components/scheduler/use-scheduler-entitlements";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { homeSummaryKey } from "@/hooks/use-home-summary";
import { needsOkApi, needsOkKeys, type NeedsOkChannel } from "@/hooks/use-needs-ok";
import { approvedMessage, errorCode, errorWords, inputValue, maxInput, minInput, undoWindowOpen, whenLabel } from "@/lib/content-needs-ok";
import { CONTENT_CALENDAR } from "@/lib/content-nav";
import { PressBox } from "../../_components/press-box";
import type { NewsStory } from "../_lib/news-api";
import { approveWhen, planTimes, publicLine, timesProblem, type Spread } from "../_lib/news-view";

/**
 * "When should this go out?": the box that exists only after Approve and schedule is pressed. Your best time or a day and time you pick, one row per channel (Change time, Add another,
 * Remove), and under More choices how several channels go out, the reminder, and skipping the last look. Approving is Needs your OK's own approve, so a post approved here leaves that page too.
 * Free: the Peaks were spent when it was written.
 */
export function ApproveBox({ story, zone, skipSaved, open, onClose, returnFocusTo, onDone }: { story: NewsStory; zone: string; skipSaved: boolean; open: boolean; onClose: () => void; returnFocusTo: React.RefObject<HTMLElement | null>; onDone: (words: { calendar?: boolean }) => void }) {
  return (
    <PressBox open={open} onClose={onClose} label={`Approve and schedule: ${story.row.title}`} returnFocusTo={returnFocusTo} className="border-primary shadow-lg">
      {/* mounted only while open, so its state starts fresh each time and nothing runs while it is closed */}
      <Body story={story} zone={zone} skipSaved={skipSaved} onClose={onClose} onDone={onDone} />
    </PressBox>
  );
}

function Body({ story, zone, skipSaved, onClose, onDone }: { story: NewsStory; zone: string; skipSaved: boolean; onClose: () => void; onDone: (w: { calendar?: boolean }) => void }) {
  const { row } = story;
  const qc = useQueryClient();
  const now = useMemo(() => new Date(), []);
  const ent = useSchedulerEntitlements();
  // the saved choice is the business's, so only an owner or admin changes it; turning an already saved choice OFF is always allowed, turning it ON needs a plan that includes it
  const skipNote = useRoleNote("manage", "change this");
  const planAllowsSkip = schedulerFeatureEnabled(ent.data, "autoApprove");
  const [chosen, setChosen] = useState<string[]>(() => row.channels.filter((c) => c.chosen).map((c) => c.channel));
  const [mode, setMode] = useState<"best" | "pick">("best");
  const [pick, setPick] = useState(() => inputValue({ at: null, suggestedAt: row.channels.find((c) => c.chosen)?.suggestedAt ?? null }, zone, now));
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [spread, setSpread] = useState<Spread>("best");
  const [remind, setRemind] = useState(false);
  const [skipLook, setSkipLook] = useState(skipSaved);
  const [error, setError] = useState<string | null>(null);

  const chosenRows = row.channels.filter((c) => chosen.includes(c.channel));
  const others = row.channels.filter((c) => !chosen.includes(c.channel));
  const input = { channels: chosenRows, now, zone, mode, pick, overrides, spread } as const;
  const times = planTimes(input); // cheap and pure: the React Compiler keeps it from running again when nothing it reads changed
  const problem = timesProblem(input, row.usefulUntil);
  const missing = chosen.length === 0 ? "Choose a channel to post on." : times.some((t) => !t.at) ? "Pick a time: there is no suggested time yet." : problem;
  const when = approveWhen(times, zone, now);

  const approve = useMutation({
    mutationFn: () => needsOkApi.approve(row, times.map((t) => ({ channel: t.channel, at: t.at! })), { remindMe: remind, ...(skipLook !== skipSaved ? { skipLastLookNext: skipLook } : {}) }),
    onSuccess: (done) => {
      const n = done.scheduled.length;
      // the same rows are shown on Needs your OK, Plan, Calendar and Home
      for (const key of [needsOkKeys.all, ["pipeline-ideas"], ["needs-you"], ["scheduler:items"], ["linkedin-scheduled-items"], homeSummaryKey]) void qc.invalidateQueries({ queryKey: key });
      if (n === 0) {
        setError(approvedMessage(0, done.notScheduled));
        return;
      }
      if (done.skipLastLookSaved === false) toast.error("Your post is scheduled, but the choice about the last look could not be saved. Set it again on the News page.");
      const undo = undoWindowOpen(done.undoUntil);
      toast.success(approvedMessage(n, done.notScheduled), undo ? { action: { label: "Undo", onClick: () => void needsOkApi.undoApprove(row).then(() => { for (const key of [needsOkKeys.all, ["pipeline-ideas"], ["needs-you"]]) void qc.invalidateQueries({ queryKey: key }); }).catch((e) => toast.error(errorWords(e, zone))) } } : undefined);
      onDone({});
    },
    onError: (e) => {
      const code = errorCode(e);
      if (code === "ALREADY_DECIDED" || code === "NOT_PENDING") {
        void qc.invalidateQueries({ queryKey: ["pipeline-ideas"] });
        onDone({ calendar: true });
        return;
      }
      setError(code === null || code === "INTERNAL" ? "Couldn't schedule this post. It is still waiting here for your OK." : errorWords(e, zone));
    },
  });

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
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1">
              <label htmlFor="news-skip" className="font-medium">Skip the last look on news from now on</label>
              <span className="block text-micro text-muted-foreground">
                {skipNote ?? (!planAllowsSkip && !skipSaved ? "Not in your plan: you always get one last look." : skipLook ? "Saved for your business. News written from now on goes out as soon as you approve it, with no extra look. This post still waits for your OK. Turn it off any time." : "Off: you get one last look.")}
              </span>
            </span>
            <Switch id="news-skip" checked={skipLook} disabled={!!skipNote || (!planAllowsSkip && !skipSaved)} onCheckedChange={setSkipLook} />
          </div>
        </div>
      </details>

      <p className="text-sm text-muted-foreground">{publicLine(chosenRows.map((c) => c.name), remind)} You can stop it in <Link className="underline" href={CONTENT_CALENDAR}>Calendar</Link> until then. No more Peaks are used.</p>
      {error ? <p role="alert" className="text-sm text-destructive-on-tint">{error}</p> : missing ? <p className="text-micro text-muted-foreground">{missing}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={approve.isPending || !!missing} onClick={() => { setError(null); approve.mutate(); }}>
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
