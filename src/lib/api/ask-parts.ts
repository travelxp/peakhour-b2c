import { isSameSitePath } from "@/lib/same-site-path";
import type { SettingRow, SettingValue, SettingsChannelKey } from "@/lib/channel-settings-spec";
import { SETTINGS_CHANNEL_ORDER } from "@/lib/channel-settings-spec";

/**
 * Ask answer parts (Phase 4, K11): the typed output of the api's `ui` tool (peakhour-api `ai/ask/ui-parts.ts`), read in ONE place.
 * The output is model-adjacent data, so every part is read defensively: an unknown or malformed part is dropped, never drawn. The shapes below are the api's zod.
 *
 * A part is addressed by `<toolCallId>.<n>`, n being its place in the output's `parts`. That key is what a reply and the api's "answered" memory use.
 */

export const UI_TOOL = "ui";

export interface ChoiceOption { value: string; label: string; hint?: string }
export interface ChoicePart { type: "choice"; title: string; options: ChoiceOption[]; multiple: boolean; submitLabel: string }

export type FormFieldKind = "text" | "number" | "date" | "daterange" | "product" | "switch" | "select";
export interface FormField { name: string; label: string; kind: FormFieldKind; required: boolean; hint?: string; options?: Array<{ value: string; label: string }>; min?: number; max?: number; default?: string | number | boolean }
export interface FormPart { type: "form"; title: string; fields: FormField[]; submitLabel: string }

export interface SettingEditorPart {
  type: "setting_editor";
  planId: string;
  planName: string;
  currency: string;
  channel: SettingsChannelKey;
  row: SettingRow;
  value?: SettingValue;
  canEdit: boolean;
  roleNotice?: string;
}

export type Cell = string | number | null;
export interface TableTab { label: string; rows: Array<Record<string, Cell>> }
export interface TablePart { type: "table"; title: string; columns: Array<{ key: string; label: string; align: "start" | "end"; sortable: boolean }>; tabs: TableTab[]; source: { label: string; href: string } }

export type ProgressJob = { kind: "plan_start"; planId: string } | { kind: "bg_job"; jobId: string };
export interface ProgressPart { type: "progress"; title: string; state: "running" | "done" | "failed"; detail?: string; job?: ProgressJob; stoppable: boolean }

export type AnswerPart = ChoicePart | FormPart | SettingEditorPart | TablePart | ProgressPart;
export interface KeyedPart { key: string; part: AnswerPart }

const str = (v: unknown, max = 600): string | null => (typeof v === "string" && v.trim() && v.length <= max ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const HEX24 = /^[0-9a-f]{24}$/i;
const FIELD_KINDS = new Set<string>(["text", "number", "date", "daterange", "product", "switch", "select"]);

function readChoice(o: Record<string, unknown>): ChoicePart | null {
  const title = str(o.title, 120);
  const raw = Array.isArray(o.options) ? o.options : [];
  const options: ChoiceOption[] = [];
  for (const r of raw) {
    const x = obj(r);
    const value = str(x?.value, 64);
    const label = str(x?.label, 80);
    if (value && label && !options.some((p) => p.value === value)) options.push({ value, label, ...(str(x?.hint, 120) ? { hint: str(x?.hint, 120)! } : {}) });
  }
  if (!title || options.length < 2) return null;
  return { type: "choice", title, options, multiple: o.multiple === true, submitLabel: str(o.submitLabel, 40) ?? "Send my choice" };
}

function readForm(o: Record<string, unknown>): FormPart | null {
  const title = str(o.title, 120);
  const submitLabel = str(o.submitLabel, 60);
  const fields: FormField[] = [];
  for (const r of Array.isArray(o.fields) ? o.fields : []) {
    const x = obj(r);
    const name = str(x?.name, 31);
    const label = str(x?.label, 80);
    const kind = str(x?.kind, 12);
    if (!x || !name || !/^[a-z][a-z0-9_]*$/.test(name) || !label || !kind || !FIELD_KINDS.has(kind) || fields.some((f) => f.name === name)) continue;
    const options = Array.isArray(x.options) ? x.options.flatMap((p) => { const q = obj(p); const value = str(q?.value, 64); const l = str(q?.label, 80); return value && l ? [{ value, label: l }] : []; }) : undefined;
    if (kind === "select" && (options?.length ?? 0) < 2) continue;
    const def = x.default;
    fields.push({
      name, label, kind: kind as FormFieldKind, required: x.required === true,
      ...(str(x.hint, 160) ? { hint: str(x.hint, 160)! } : {}),
      ...(options && kind === "select" ? { options } : {}),
      ...(typeof x.min === "number" ? { min: x.min } : {}),
      ...(typeof x.max === "number" ? { max: x.max } : {}),
      ...(typeof def === "string" || typeof def === "number" || typeof def === "boolean" ? { default: def } : {}),
    });
  }
  return title && submitLabel && fields.length > 0 ? { type: "form", title, fields, submitLabel } : null;
}

function readEditor(o: Record<string, unknown>): SettingEditorPart | null {
  const planId = str(o.planId, 24);
  const row = obj(o.row);
  const channel = str(o.channel, 12);
  if (!planId || !HEX24.test(planId) || !row || !str(row.key, 60) || !str(row.type, 20) || !channel || !(SETTINGS_CHANNEL_ORDER as readonly string[]).includes(channel)) return null;
  return {
    type: "setting_editor", planId, planName: str(o.planName, 200) ?? "Campaign plan", currency: str(o.currency, 8) ?? "", channel: channel as SettingsChannelKey,
    row: row as unknown as SettingRow, ...(o.value !== undefined && o.value !== null ? { value: o.value as SettingValue } : {}),
    canEdit: o.canEdit === true, ...(str(o.roleNotice) ? { roleNotice: str(o.roleNotice)! } : {}),
  };
}

const readRows = (v: unknown): Array<Record<string, Cell>> =>
  (Array.isArray(v) ? v : []).slice(0, 50).flatMap((r) => {
    const x = obj(r);
    return x ? [Object.fromEntries(Object.entries(x).filter(([, c]) => c === null || typeof c === "string" || (typeof c === "number" && Number.isFinite(c))) as Array<[string, Cell]>)] : [];
  });

function readTable(o: Record<string, unknown>): TablePart | null {
  const title = str(o.title, 120);
  const columns = (Array.isArray(o.columns) ? o.columns : []).slice(0, 8).flatMap((c) => {
    const x = obj(c);
    const key = str(x?.key, 31);
    const label = str(x?.label, 60);
    return key && label ? [{ key, label, align: x?.align === "end" ? ("end" as const) : ("start" as const), sortable: x?.sortable === true }] : [];
  });
  const src = obj(o.source);
  const href = str(src?.href, 300);
  const sourceLabel = str(src?.label, 60);
  const tabs: TableTab[] = Array.isArray(o.tabs) && o.tabs.length > 0
    ? o.tabs.slice(0, 6).flatMap((t) => { const x = obj(t); const label = str(x?.label, 40); return label ? [{ label, rows: readRows(x?.rows) }] : []; })
    : [{ label: "All", rows: readRows(o.rows) }];
  // A table with no safe source link is not drawn: every figure needs an Open link.
  if (!title || columns.length === 0 || tabs.length === 0 || !href || !sourceLabel || !href.startsWith("/") || !isSameSitePath(href)) return null;
  return { type: "table", title, columns, tabs, source: { label: sourceLabel, href } };
}

function readProgress(o: Record<string, unknown>): ProgressPart | null {
  const title = str(o.title, 120);
  if (!title) return null;
  const j = obj(o.job);
  const job: ProgressJob | undefined =
    j?.kind === "plan_start" && typeof j.planId === "string" && HEX24.test(j.planId) ? { kind: "plan_start", planId: j.planId }
    : j?.kind === "bg_job" && typeof j.jobId === "string" && HEX24.test(j.jobId) ? { kind: "bg_job", jobId: j.jobId }
    : undefined;
  const state = o.state === "done" || o.state === "failed" ? o.state : "running";
  return { type: "progress", title, state, ...(str(o.detail, 200) ? { detail: str(o.detail, 200)! } : {}), ...(job ? { job } : {}), stoppable: o.stoppable === true && job?.kind === "bg_job" };
}

/** The interactive parts of one tool output, each with its key; a part that is not understood is left out. Not a `ui` output: none. */
export function readUiParts(toolCallId: string | undefined, raw: unknown): KeyedPart[] {
  const parts = obj(raw)?.parts;
  if (!toolCallId || !Array.isArray(parts)) return [];
  const out: KeyedPart[] = [];
  parts.slice(0, 4).forEach((p, i) => {
    const o = obj(p);
    if (!o) return;
    const part = o.type === "choice" ? readChoice(o) : o.type === "form" ? readForm(o) : o.type === "setting_editor" ? readEditor(o) : o.type === "table" ? readTable(o) : o.type === "progress" ? readProgress(o) : null;
    if (part) out.push({ key: `${toolCallId}.${i}`, part });
  });
  return out;
}

/** The api's stored key for an answered part (its `confirmedCards` entry): `u:<key>`. Only a part that waits for the person is ever marked. */
export const answeredEntry = (key: string) => `u:${key}`;
export const isAnswerable = (p: AnswerPart): boolean => p.type === "choice" || p.type === "form" || p.type === "setting_editor";

/** What a person's pick is sent as: the label, the value when it differs, and what it answers. The model reads this text; the structured answer rides in message metadata. */
export function choiceReply(part: ChoicePart, values: readonly string[]): string {
  const picked = values.flatMap((v) => { const o = part.options.find((x) => x.value === v); return o ? [o] : []; });
  const body = picked.map((o) => (o.value === o.label ? o.label : `${o.label} [${o.value}]`)).join(", ");
  return `${body} (answer to: ${part.title})`;
}

export type FormValues = Record<string, string | number | boolean | string[] | { start: string; end: string } | null | undefined>;

/** A form answer in words, field by field, in the form's own order; an empty optional field is left out. */
export function formReply(part: FormPart, values: FormValues, productNames: Record<string, string> = {}): string {
  const bits = part.fields.flatMap((f) => {
    const v = values[f.name];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) return [];
    let text: string;
    if (f.kind === "switch") text = v === true ? "yes" : "no";
    else if (f.kind === "select") text = f.options?.find((o) => o.value === v)?.label ?? String(v);
    else if (f.kind === "daterange") { const r = v as { start: string; end: string }; text = `${r.start} to ${r.end}`; }
    else if (f.kind === "product") text = (Array.isArray(v) ? v : [String(v)]).map((id) => (productNames[id] ? `${productNames[id]} [${id}]` : id)).join(", ");
    else text = String(v);
    return [`${f.label}: ${text}`];
  });
  return `${bits.join("; ") || "No details"} (answer to: ${part.title})`;
}

/** Whether every required field of a form has a value (a switch always has one). */
export function missingFields(part: FormPart, values: FormValues): string[] {
  return part.fields.filter((f) => {
    if (!f.required || f.kind === "switch") return false;
    const v = values[f.name];
    if (v === undefined || v === null || v === "") return true;
    if (Array.isArray(v)) return v.length === 0;
    if (f.kind === "daterange") { const r = v as { start?: string; end?: string }; return !r.start || !r.end || r.end < r.start; }
    return false;
  }).map((f) => f.label);
}

/** The metadata a reply carries: which part it answers and with what. */
export interface AnswerMeta { answer: { key: string; kind: "choice" | "form"; value: unknown } }

/** Part keys already answered in a thread: the api's memory (`u:<key>` entries) and replies in this transcript. Also the words of each reply, for the read-only line. */
export function answeredParts(saved: ReadonlySet<string>, messages: ReadonlyArray<{ role?: string; metadata?: unknown; parts?: unknown[] }>): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of saved) if (e.startsWith("u:")) out.set(e.slice(2), "");
  for (const m of messages) {
    const a = obj(obj(m.metadata)?.answer);
    const key = str(a?.key, 80);
    if (m.role !== "user" || !key) continue;
    const text = (m.parts ?? []).flatMap((p) => { const x = obj(p); return x?.type === "text" && typeof x.text === "string" ? [x.text] : []; }).join(" ");
    out.set(key, text);
  }
  return out;
}

/** Only a background job's cancel route may be called from a part, whatever the output says. */
export function jobCancelRoute(jobId: string): string | null {
  return HEX24.test(jobId) ? `/v1/jobs/${jobId.toLowerCase()}/cancel` : null;
}
