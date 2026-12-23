"use client";

/**
 * Ask answer parts (Phase 4, K11): what the api's `ui` tool returns, drawn with ui-sdk inside the message. Every control is a ui-sdk part with a name that carries the
 * part's title and the answer's place in the thread ("Which business? · answer 3"), so an agent and a screen reader can tell two questions apart.
 *
 *   choice          RadioGroup (up to 6, one), Checkbox list (up to 6, several), Select (more than 6). The pick goes back as the member's next message.
 *   form            Field + Input, NumberInput, DateInput, product Combobox or Switch. The submit button says what happens next.
 *   setting_editor  G0's own editor for the row, saved through the plan route (`PUT /v1/growth/plans/:id`), paused: nothing starts.
 *   table           sortable, Tabs for a window or business, always with an Open link to its source.
 *   progress        a Start or a job, read from the plan or the job; Stop only for a background job.
 *
 * A part the person answered is read-only in the thread (its answer in words, no controls). Typing still works: no part is the only way to answer.
 * Sending a reply is a normal Ask turn (Ask is free), so the submit carries `data-agent-confirm` like the composer's Send does.
 */

import * as React from "react";
import { serverTime, startRunning, startStalled } from "@/lib/plan-started";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Loader2 } from "lucide-react";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { AskButton } from "@/components/ask/ask-ui";
import { AmountField, DayField, SwitchControl } from "@/components/growth-campaign/sdk-controls";
import { ChoiceSelect } from "@/components/growth-campaign/setting-editors/parts";
import { ProductPicker } from "@/components/growth-campaign/setting-editors/products-editor";
import { SettingEditor } from "@/components/growth-campaign/setting-editors";
import { useOrgRole } from "@/hooks/use-autonomy-page";
import { ApiError, api } from "@/lib/api";
import { roleAtLeast } from "@/lib/api/ask";
import { choiceReply, formReply, jobCancelRoute, missingFields, type AnswerMeta, type ChoicePart, type FormPart, type FormValues, type KeyedPart, type ProgressPart, type SettingEditorPart, type TablePart } from "@/lib/api/ask-parts";
import { planApi } from "@/lib/api/campaign-plan";
import { PLANS_KEY } from "@/components/growth-campaign/use-plan-drafts";
import type { SettingValue } from "@/lib/channel-settings-spec";
import { cn } from "@/lib/utils";

import { formatInBusinessZone } from "@/lib/zoned-format";
/** Its own words, not the plan page's: nothing may treat this text as an allow signal. */
const SAVE_CONFIRM = "Saves this one setting to the plan, paused. Nothing starts and nothing spends.";
const SEND_CONFIRM = "Sends your answer to Ask Peakhour";
const BOX = "flex w-full max-w-[92%] flex-col gap-2 rounded-lg border bg-background p-3 text-sm";
const INPUT_CLS = "h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-[disabled]:opacity-50";
const OPTION_CLS = "flex cursor-pointer items-start gap-2 rounded-md px-1 py-1 hover:bg-muted";
const RADIO_CLS = "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border outline-none focus-visible:ring-2 focus-visible:ring-ring data-[checked]:border-primary";
const CHECK_CLS = "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border outline-none focus-visible:ring-2 focus-visible:ring-ring data-[checked]:border-primary data-[checked]:bg-primary data-[checked]:text-primary-foreground";

/** What every part is told: its key, its place in the thread (for a unique name) and how to send a reply. */
export interface PartEnv {
  /** The answer's place in the thread, as in "Copy answer 3". */
  ordinal: number;
  /** The reply in words and its structured answer; the thread sends it as the member's next message. */
  onSend: (text: string, meta: AnswerMeta, key: string) => void;
  /** A part was answered without a message (a saved setting): the thread remembers it. */
  onAnswered: (key: string) => void;
  busy: boolean;
}

const nameOf = (title: string, ordinal: number, n: number, of: number) => `${title} · answer ${of > 1 ? `${ordinal}.${n + 1}` : ordinal}`;

function Title({ children }: { children: React.ReactNode }) {
  return <b className="font-semibold">{children}</b>;
}

/** The read-only line a part shows once answered. */
export type AnsweredBy = ReadonlyMap<string, { by: string; at: string }>;

/** "Picked by Tara, 6 Dec, 09:41": who answered and when (RA-ASK-11). A time that does not parse is left out. */
export function pickedLine(by: { by: string; at: string }): string {
  const d = new Date(by.at);
  const when = Number.isNaN(d.getTime()) ? "" : `, ${formatInBusinessZone(d, "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
  return `Picked by ${by.by}${when}. It can no longer be changed here; ask again to change it.`;
}

function Answered({ title, said, slot, done = "Answered", by }: { title: string; said: string; slot: string; done?: string; by?: { by: string; at: string } }) {
  return (
    <div data-slot={slot} data-answered="" className={cn(BOX, "bg-muted/40")}>
      <Title>{title}</Title>
      <span className="inline-flex items-center gap-1 text-micro font-medium text-success"><Check className="size-3.5" aria-hidden /> {said ? `You answered: ${said}` : done}</span>
      {by && <span data-slot="answered-by" className="block text-micro text-muted-foreground">{pickedLine(by)}</span>}
    </div>
  );
}

// ── choice ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function ChoiceView({ k, part, name, env }: { k: string; part: ChoicePart; name: string; env: PartEnv }) {
  const [picked, setPicked] = React.useState<string[]>([]);
  const many = part.options.length > 6;
  const items = part.options.map((o) => ({ value: o.value, label: o.label, ...(o.hint ? { note: o.hint } : {}) }));
  const submit = () => {
    if (picked.length === 0) return;
    env.onSend(choiceReply(part, picked), { answer: { key: k, kind: "choice", value: part.multiple ? picked : picked[0] } }, k);
  };
  return (
    <div data-slot="answer-choice" className={BOX}>
      <Title>{part.title}</Title>
      {many ? (
        part.multiple ? (
          <ChoiceSelect label={name} items={items} multiple value={picked} onChange={setPicked} placeholder="Choose one or more" />
        ) : (
          <ChoiceSelect label={name} items={items} value={picked[0] ?? null} onChange={(v) => setPicked([v])} />
        )
      ) : part.multiple ? (
        <Field className="grid gap-0.5">
          <FieldLabel className="sr-only">{name}</FieldLabel>
          <div role="group" aria-label={name} className="grid gap-0.5">
            {part.options.map((o) => (
              <label key={o.value} data-slot="label" className={OPTION_CLS}>
                <Checkbox checked={picked.includes(o.value)} onCheckedChange={(on) => setPicked((p) => (on ? [...p, o.value] : p.filter((x) => x !== o.value)))} className={CHECK_CLS}>
                  <CheckboxIndicator><Check className="size-3" aria-hidden /></CheckboxIndicator>
                </Checkbox>
                <span>{o.label}{o.hint ? <span className="block text-micro text-muted-foreground">{o.hint}</span> : null}</span>
              </label>
            ))}
          </div>
        </Field>
      ) : (
        <Field className="grid gap-0.5">
          <FieldLabel className="sr-only">{name}</FieldLabel>
          <RadioGroup value={picked[0] ?? ""} onValueChange={(v) => setPicked(typeof v === "string" && v ? [v] : [])} className="grid gap-0.5">
            {part.options.map((o) => (
              <label key={o.value} data-slot="label" className={OPTION_CLS}>
                <Radio value={o.value} className={RADIO_CLS}><RadioIndicator className="size-2 rounded-full bg-primary" /></Radio>
                <span>{o.label}{o.hint ? <span className="block text-micro text-muted-foreground">{o.hint}</span> : null}</span>
              </label>
            ))}
          </RadioGroup>
        </Field>
      )}
      <div>
        <AskButton variant="primary" size="sm" aria-label={`${part.submitLabel} · ${name}`} data-agent-confirm={SEND_CONFIRM} disabled={picked.length === 0 || env.busy} onClick={submit}>
          {part.submitLabel}
        </AskButton>
      </div>
    </div>
  );
}

// ── form ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function initialValues(part: FormPart): FormValues {
  const v: FormValues = {};
  for (const f of part.fields) {
    if (f.default !== undefined) v[f.name] = f.default;
    else if (f.kind === "switch") v[f.name] = false;
  }
  return v;
}

export function FormView({ k, part, name, env }: { k: string; part: FormPart; name: string; env: PartEnv }) {
  const [values, setValues] = React.useState<FormValues>(() => initialValues(part));
  const [names, setNames] = React.useState<Record<string, string>>({});
  const [tried, setTried] = React.useState(false);
  const set = (field: string, v: FormValues[string]) => setValues((all) => ({ ...all, [field]: v }));
  const missing = missingFields(part, values);
  const submit = () => {
    if (missing.length > 0) { setTried(true); return; }
    env.onSend(formReply(part, values, names), { answer: { key: k, kind: "form", value: values } }, k);
  };
  return (
    <div data-slot="answer-form" className={BOX}>
      <Title>{part.title}</Title>
      {part.fields.map((f) => {
        const label = `${f.label} · ${name}`;
        const v = values[f.name];
        const shown = f.required ? f.label : `${f.label} (optional)`;
        if (f.kind === "number") return <AmountField key={f.name} label={`${shown} · ${name}`} value={typeof v === "number" ? v : null} min={f.min} max={f.max} onChange={(n) => set(f.name, n)} />;
        if (f.kind === "switch") return <div key={f.name} className="flex items-center gap-2"><SwitchControl label={label} checked={v === true} onChange={(b) => set(f.name, b)} /><span aria-hidden>{f.label}</span></div>;
        if (f.kind === "date") return <DayField key={f.name} label={`${shown} · ${name}`} value={typeof v === "string" ? v : ""} onChange={(d) => set(f.name, d)} />;
        if (f.kind === "daterange") {
          const r = (v && typeof v === "object" && !Array.isArray(v) ? v : { start: "", end: "" }) as { start: string; end: string };
          return (
            <div key={f.name} className="grid gap-1 sm:grid-cols-2">
              <DayField label={`${f.label} from · ${name}`} value={r.start} onChange={(d) => set(f.name, { ...r, start: d })} />
              <DayField label={`${f.label} to · ${name}`} value={r.end} min={r.start || undefined} onChange={(d) => set(f.name, { ...r, end: d })} />
            </div>
          );
        }
        if (f.kind === "select") return <div key={f.name} className="grid gap-1"><span className="font-medium">{shown}</span><ChoiceSelect label={label} items={f.options ?? []} value={typeof v === "string" ? v : null} onChange={(o) => set(f.name, o)} /></div>;
        if (f.kind === "product") {
          return (
            <div key={f.name} className="grid gap-1">
              <span className="font-medium">{shown}</span>
              <ProductPicker label={label} removeName={(n) => `Remove ${n} · ${name}`} value={Array.isArray(v) ? v : []} max={1} onChange={(ids) => set(f.name, ids)} onLabels={setNames} />
            </div>
          );
        }
        return (
          <Field key={f.name} className="grid gap-1">
            <FieldLabel className="font-medium">{shown}<span className="sr-only"> · {name}</span></FieldLabel>
            <Input value={typeof v === "string" ? v : ""} maxLength={200} className={INPUT_CLS} onValueChange={(t) => set(f.name, t)} />
            {f.hint ? <FieldDescription className="text-micro text-muted-foreground">{f.hint}</FieldDescription> : null}
          </Field>
        );
      })}
      {tried && missing.length > 0 && <span role="alert" className="text-micro text-destructive">Still needed: {missing.join(", ")}.</span>}
      <div>
        <AskButton variant="primary" size="sm" aria-label={`${part.submitLabel} · ${name}`} data-agent-confirm={SEND_CONFIRM} disabled={env.busy} onClick={submit}>
          {part.submitLabel}
        </AskButton>
      </div>
    </div>
  );
}

// ── setting_editor ──────────────────────────────────────────────────────────────────────────────────────────────────────

export function SettingEditorView({ k, part, name, env }: { k: string; part: SettingEditorPart; name: string; env: PartEnv }) {
  const role = useOrgRole();
  const qc = useQueryClient();
  const [value, setValue] = React.useState<SettingValue | undefined>(part.value);
  const [state, setState] = React.useState<"idle" | "saving" | "error">("idle");
  const [problem, setProblem] = React.useState<string | null>(null);
  // Both must agree, as on the plan page: the api's view of the session and this app's role check. The plan route checks again.
  const allowed = part.canEdit && roleAtLeast(role, "editor");

  async function save() {
    setState("saving");
    setProblem(null);
    try {
      // Only this setting travels (atomic on the server), so a save here cannot overwrite what the plan page saved or autosaves meanwhile.
      await planApi.setSetting(part.planId, part.channel, part.row.key, value);
      void qc.invalidateQueries({ queryKey: [PLANS_KEY] });
      env.onAnswered(k);
    } catch (err) {
      setState("error");
      setProblem(err instanceof ApiError ? (err.status === 403 ? "Only an editor, admin or owner can change a plan." : err.message) : "That did not save. Please try again.");
    }
  }

  return (
    <div data-slot="answer-setting_editor" className={BOX}>
      <Title>{part.row.label} · {part.planName}</Title>
      {part.row.reason ? <span className="text-micro text-muted-foreground">{part.row.reason}</span> : null}
      <span className="sr-only">{name}</span>
      <SettingEditor row={part.row} channel={part.channel} value={value} currency={part.currency} disabled={!allowed || state === "saving" || env.busy} onChange={setValue} onClear={() => setValue(undefined)} />
      {!allowed && <span className="text-micro text-warning-on-tint">{part.roleNotice ?? "Only an editor, admin or owner can change a plan."}</span>}
      <div className="flex flex-wrap items-center gap-2">
        <AskButton variant="primary" size="sm" aria-label={`Save ${part.row.label.toLowerCase()} paused · ${name}`} data-agent-confirm={SAVE_CONFIRM} disabled={!allowed || state === "saving" || env.busy} onClick={save}>
          {state === "saving" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          {state === "error" ? "Try again" : "Save to the plan"}
        </AskButton>
        <span className="text-micro text-muted-foreground">Saved paused. Nothing starts.</span>
      </div>
      {problem && <span aria-live="assertive" className="text-micro text-destructive">{problem}</span>}
    </div>
  );
}

// ── table ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

function sortRows(rows: Array<Record<string, string | number | null>>, key: string | null, dir: 1 | -1) {
  if (!key) return rows;
  return [...rows].sort((a, b) => {
    const x = a[key] ?? null;
    const y = b[key] ?? null;
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * dir;
  });
}

function RowsTable({ part, rows, name }: { part: TablePart; rows: Array<Record<string, string | number | null>>; name: string }) {
  const [sort, setSort] = React.useState<{ key: string | null; dir: 1 | -1 }>({ key: null, dir: 1 });
  const shown = sortRows(rows, sort.key, sort.dir);
  return (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs">
        <caption className="sr-only">{name}</caption>
        <thead>
          <tr className="border-b">
            {part.columns.map((c) => (
              <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className={cn("px-2 py-1 font-medium text-muted-foreground", c.align === "end" && "text-right")}>
                {c.sortable ? (
                  <AskButton variant="ghost" size="xs" aria-label={`Sort by ${c.label.toLowerCase()} · ${name}`} onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key && s.dir === 1 ? -1 : 1 }))}>
                    {c.label}{sort.key === c.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                  </AskButton>
                ) : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={i} className="border-b last:border-0">
              {part.columns.map((c) => <td key={c.key} className={cn("px-2 py-1 tabular-nums", c.align === "end" && "text-right")}>{r[c.key] ?? "–"}</td>)}
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={part.columns.length} className="px-2 py-2 text-muted-foreground">Nothing to show for this window.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const TAB_CLS = "inline-flex items-center border-b-2 border-transparent px-2.5 py-1.5 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[selected]:border-primary data-[selected]:text-foreground";

export function TableView({ part, name }: { part: TablePart; name: string }) {
  const [tab, setTab] = React.useState(part.tabs[0]!.label);
  return (
    <div data-slot="answer-table" className={BOX}>
      <Title>{part.title}</Title>
      {part.tabs.length > 1 ? (
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <TabsList aria-label={`Window or business · ${name}`} className="flex flex-wrap gap-1 border-b">
            {part.tabs.map((t) => <TabsTab key={t.label} value={t.label} className={TAB_CLS}>{t.label}</TabsTab>)}
          </TabsList>
          {part.tabs.map((t) => <TabsPanel key={t.label} value={t.label}><RowsTable part={part} rows={t.rows} name={`${t.label} · ${name}`} /></TabsPanel>)}
        </Tabs>
      ) : (
        <RowsTable part={part} rows={part.tabs[0]!.rows} name={name} />
      )}
      <AskButton size="xs" className="self-start bg-card font-medium" render={<a href={part.source.href} />}>
        <ExternalLink className="size-3" aria-hidden /> Open {part.source.label}
      </AskButton>
    </div>
  );
}

// ── progress ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const JOB_ID = /^[0-9a-f]{24}$/i;

type ProgressNow = { state: ProgressPart["state"]; percent: number | null; cancelled: boolean; unreadable?: boolean; notStarted?: boolean; /** a Start past the server's cutoff that the api has not finalised: still running, said slowly */ slow?: boolean };

function useProgressState(part: ProgressPart): ProgressNow {
  const job = part.state === "running" ? part.job : undefined;
  const q = useQuery({
    queryKey: ["ask-part-progress", job?.kind, job?.kind === "plan_start" ? job.planId : job?.kind === "bg_job" ? job.jobId : null],
    enabled: Boolean(job),
    retry: false,
    // Settled, or the read failed: stop asking (a dead link must not poll forever).
    refetchInterval: (query) => (query.state.status === "error" || (query.state.data && (query.state.data.state !== "running" || query.state.data.notStarted)) ? false : query.state.data?.slow ? 30_000 : 3000),
    queryFn: async (): Promise<ProgressNow> => {
      if (job?.kind === "plan_start") {
        const { plan } = await planApi.get(job.planId);
        // ★a Start is running while the plan's status is `starting`, until the api says how it ended: past the server's cutoff the card says "Taking longer" and asks slowly, it never says "Did not finish" before the api does
        if (startRunning(plan)) return { state: "running", percent: null, cancelled: false, ...(startStalled(plan, serverTime(plan, Date.now(), Date.now())) ? { slow: true } : {}) };
        // A plan that is still a draft was never started (or was put back): that is a state, not progress, so it does not poll.
        if (plan.status === "draft" || plan.status === "saved_paused") return { state: "running", percent: null, cancelled: false, notStarted: true };
        return { state: plan.status === "started" ? "done" : plan.status === "start_failed" ? "failed" : "running", percent: null, cancelled: false };
      }
      if (job?.kind === "bg_job" && JOB_ID.test(job.jobId)) {
        const j = await api.get<{ status?: string; progress?: unknown }>(`/v1/jobs/${job.jobId}`);
        const p = typeof j.progress === "number" ? j.progress : typeof (j.progress as { percent?: unknown } | undefined)?.percent === "number" ? (j.progress as { percent: number }).percent : null;
        return { state: j.status === "pending" || j.status === "running" ? "running" : j.status === "done" ? "done" : "failed", percent: p === null ? null : Math.min(100, Math.max(0, p)), cancelled: j.status === "cancelled" };
      }
      return { state: "running", percent: null, cancelled: false };
    },
  });
  if (q.isError) return { state: "failed", percent: null, cancelled: false, unreadable: true };
  return q.data ?? { state: part.state, percent: null, cancelled: false };
}

export function ProgressView({ part, name, busy = false }: { part: ProgressPart; name: string; busy?: boolean }) {
  const live = useProgressState(part);
  const qc = useQueryClient();
  const [stopping, setStopping] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const route = part.job?.kind === "bg_job" ? jobCancelRoute(part.job.jobId) : null;
  const running = live.state === "running" && !live.notStarted;
  const words = live.notStarted ? "Not started yet" : live.unreadable ? "Could not check progress just now" : live.cancelled ? "Stopped" : live.state === "done" ? "Done" : live.state === "failed" ? "Did not finish" : live.slow ? "Taking longer than usual" : "Working on it";

  async function stop() {
    if (!route) return;
    setStopping(true);
    setProblem(null);
    try {
      await api.post(route);
      void qc.invalidateQueries({ queryKey: ["ask-part-progress"] });
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "That could not be stopped. Please try again.");
    } finally {
      setStopping(false);
    }
  }

  return (
    <div data-slot="answer-progress" data-state={live.state} className={BOX}>
      <Title>{part.title}</Title>
      <Progress value={running ? live.percent : live.state === "done" ? 100 : 0} aria-label={name} className="grid gap-1">
        <ProgressTrack className="h-1.5 overflow-hidden rounded-full bg-muted"><ProgressIndicator className={cn("h-full bg-primary transition-[width]", running && live.percent === null && "w-1/3 animate-pulse")} /></ProgressTrack>
      </Progress>
      <span aria-live="polite" className="text-micro text-muted-foreground">{words}{part.detail ? `. ${part.detail}` : ""}</span>
      {running && part.stoppable && route && (
        <div>
          <AskButton size="xs" aria-label={`Stop · ${name}`} data-agent-confirm="Stops this job. Work already done stays." disabled={stopping || busy} onClick={stop}>Stop</AskButton>
        </div>
      )}
      {problem && <span aria-live="assertive" className="text-micro text-destructive">{problem}</span>}
    </div>
  );
}

// ── the message's parts ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Draws the parts of one `ui` output. `answered` maps a key to the person's reply in words (empty when only the api remembers it). */
export function AnswerParts({ parts, answered, answeredBy, env }: { parts: KeyedPart[]; answered: ReadonlyMap<string, string>; answeredBy?: AnsweredBy; env: PartEnv }) {
  return (
    <>
      {parts.map(({ key, part }, n) => {
        const name = nameOf(part.type === "setting_editor" ? part.row.label : part.title, env.ordinal, n, parts.length);
        const said = answered.get(key);
        if (said !== undefined && (part.type === "choice" || part.type === "form" || part.type === "setting_editor")) {
          return <Answered key={key} slot={`answer-${part.type}`} title={part.type === "setting_editor" ? `${part.row.label} · ${part.planName}` : part.title} said={part.type === "setting_editor" ? "" : said} done={part.type === "setting_editor" ? "Saved to the plan, paused" : "Answered"} {...(answeredBy?.get(key) ? { by: answeredBy.get(key)! } : {})} />;
        }
        switch (part.type) {
          case "choice": return <ChoiceView key={key} k={key} part={part} name={name} env={env} />;
          case "form": return <FormView key={key} k={key} part={part} name={name} env={env} />;
          case "setting_editor": return <SettingEditorView key={key} k={key} part={part} name={name} env={env} />;
          case "table": return <TableView key={key} part={part} name={name} />;
          case "progress": return <ProgressView key={key} part={part} name={name} busy={env.busy} />;
        }
      })}
    </>
  );
}
