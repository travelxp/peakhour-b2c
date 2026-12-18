"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { api, newActionKey } from "@/lib/api";
import { ActionCostShort } from "@/components/dashboard/action-cost";
import { ElapsedTimer } from "@/components/molecules/elapsed-timer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CONTENT_FORMAT_OPTIONS, readSSEStream, type ContentFormatChoice } from "../_lib/get-ideas-stream";
import { planKeys } from "../_lib/plan-api";
import { PressBox } from "./press-box";

/**
 * "Get ideas": the price, the optional topic and format, the progress line and the result, all in ONE box that exists only after its button is pressed.
 * `fixedTopic` is for a holiday row: the date is the topic, so the box asks nothing and names the date. The generation is the existing
 * POST /v1/content/suggest stream, charged once per press (the action key).
 */
export function GetIdeasBox({
  open,
  onClose,
  label,
  fixedTopic,
  forEventKey,
  intro,
  returnFocusTo,
  onBusy,
}: {
  open: boolean;
  onClose: () => void;
  onBusy?: (busy: boolean) => void;
  label: string;
  fixedTopic?: string;
  /** A holiday row's key: the api links every idea of this run to that date. */
  forEventKey?: string;
  intro?: string;
  returnFocusTo?: React.RefObject<HTMLElement | null>;
}) {
  // The form lives only while the box is open, so closing it clears the result, the topic and the format; a run in flight holds the box open.
  const busy = useRef(false);
  return (
    <PressBox open={open} onClose={() => { if (!busy.current) onClose(); }} label={label} returnFocusTo={returnFocusTo}>
      <GetIdeasForm
        label={label}
        fixedTopic={fixedTopic}
        forEventKey={forEventKey}
        intro={intro}
        onClose={onClose}
        onBusy={(b) => { busy.current = b; onBusy?.(b); }}
      />
    </PressBox>
  );
}

function GetIdeasForm({
  onClose,
  label,
  fixedTopic,
  forEventKey,
  intro,
  onBusy,
}: {
  onClose: () => void;
  /** Told when a run starts and ends, so the button that opens this box can be held still while it runs (no second press, no toggling it shut). */
  onBusy?: (busy: boolean) => void;
  label: string;
  fixedTopic?: string;
  forEventKey?: string;
  intro?: string;
}) {
  const qc = useQueryClient();
  const [topic, setTopic] = useState("");
  const [format, setFormat] = useState<ContentFormatChoice>("any");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ step: number; label: string; hint?: string } | null>(null);
  const [result, setResult] = useState<{ count: number; ideas: { topic: string }[] } | null>(null);

  // held in a ref so a parent that passes a new function each render cannot fire the cleanup (and release a running form's hold) between runs
  const onBusyRef = useRef(onBusy);
  useEffect(() => {
    onBusyRef.current = onBusy;
  });
  useEffect(() => {
    onBusyRef.current?.(running);
  }, [running]);
  // the form leaving (box closed, row gone) must never leave its row's button held
  useEffect(() => () => onBusyRef.current?.(false), []);
  const run = useCallback(async () => {
    if (running) return;
    setRunning(true);
    setResult(null);
    setProgress({ step: 0, label: "Starting…" });
    try {
      const body: { topic?: string; contentFormat?: Exclude<ContentFormatChoice, "any">; forEvent?: { key: string } } = {};
      const t = (fixedTopic ?? topic).trim();
      if (t) body.topic = t;
      if (format !== "any") body.contentFormat = format;
      if (forEventKey) body.forEvent = { key: forEventKey };
      const res = await api.streamPost("/v1/content/suggest", Object.keys(body).length ? body : undefined, newActionKey());
      await readSSEStream(res, setProgress, setResult, (msg) => toast.error(msg));
      void qc.invalidateQueries({ queryKey: planKeys.all });
      void qc.invalidateQueries({ queryKey: ["pipeline-ideas"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't get ideas. No Peaks were used.");
    }
    setRunning(false);
    setProgress(null);
  }, [running, fixedTopic, forEventKey, topic, format, qc]);

  return (
    <>
      <h2 className="font-display text-[0.9375rem] font-semibold">{label}</h2>
      {result ? (
        <div className="flex flex-col gap-1.5" role="status">
          <p className="font-medium">{result.count} new {result.count === 1 ? "idea" : "ideas"} added</p>
          {result.ideas.length ? <ul className="list-disc pl-5 text-sm text-muted-foreground">{result.ideas.map((i, n) => <li key={n}>{i.topic}</li>)}</ul> : null}
          <Button className="self-start" size="sm" variant="outline" onClick={() => { setResult(null); onClose(); }}>Done</Button>
        </div>
      ) : running ? (
        <div className="flex items-center gap-3" role="status" aria-live="polite">
          <Loader2 aria-hidden className="size-5 shrink-0 animate-spin" />
          <div className="min-w-0">
            <p className="text-sm font-medium">Looking for ideas… <ElapsedTimer running={running} estimatedSeconds={20} /></p>
            {progress ? <p className="text-sm text-muted-foreground">{progress.label}</p> : null}
          </div>
        </div>
      ) : (
        <>
          {fixedTopic === undefined ? (
            <>
              <label className="flex flex-col gap-1 text-sm font-medium">
                About something in particular? <span className="font-normal text-muted-foreground">(optional)</span>
                <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="For example: spices for winter cooking" />
              </label>
              <div className="flex flex-col gap-1.5">
                <span id="get-ideas-format" className="text-sm font-medium">What are the ideas for?</span>
                <ToggleGroup type="single" variant="outline" aria-labelledby="get-ideas-format" value={format} onValueChange={(v) => setFormat((v || "any") as ContentFormatChoice)} className="flex-wrap">
                  {CONTENT_FORMAT_OPTIONS.map((o) => <ToggleGroupItem key={o.value} value={o.value}>{o.value === "any" ? "You choose" : o.label}</ToggleGroupItem>)}
                </ToggleGroup>
              </div>
            </>
          ) : null}
          <p className="text-sm text-muted-foreground">{intro ?? "Peakhour uses this week's goal, customer questions, news and your past posts, then adds up to 7 new ideas, best first. Nothing is posted."}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" data-testid="get-ideas-confirm" onClick={() => void run()}>Get ideas<ActionCostShort action="contentIdeas" prefix=" · " /></Button>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          </div>
        </>
      )}
    </>
  );
}
