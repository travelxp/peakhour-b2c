"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { RoleFence } from "@/components/role-fence";
import { useActionCost } from "@/components/dashboard/action-cost";
import { AddLanguageDialog } from "@/components/whatsapp/add-language-dialog";
import { useMessageList, useStudioMessage, useWaConnection, type StudioMessage } from "@/hooks/use-wa-channel";
import { api, ApiError } from "@/lib/api";
import {
  CATEGORY_OF_KIND,
  KIND_HELP,
  KIND_LABEL,
  KIND_OF_CATEGORY,
  WA_NEW_MESSAGE,
  WA_TEMPLATES,
  waMessageHref,
  type MessageKind,
} from "@/lib/wa-channel";
import {
  BLANK_SUGGESTIONS,
  LANGUAGES,
  START_FROM,
  blanksOf,
  fromStored,
  hasLinkBlank,
  languageNameOf,
  localChecks,
  nameFor,
  renderPreview,
  titleFromName,
  toStored,
  variablesFromStored,
  type Blank,
  type CheckLine,
} from "@/lib/wa-template-editor";

import { formatInBusinessZone } from "@/lib/zoned-format";
const STUDIO = "/v1/meta/whatsapp/studio";
const noticeKey = (id: string) => ["wa-channel", "notice", id] as const;

type Status = StudioMessage["status"] | "new";
type Components = NonNullable<StudioMessage["components"]>;
interface LintIssue { severity: "error" | "warning"; field: string; message: string }

const STATUS_PILL: Record<Status, { word: string; tone: StatusTone }> = {
  new: { word: "Not saved yet", tone: "med" },
  draft: { word: "Draft", tone: "med" },
  submitted: { word: "With Meta", tone: "info" },
  approved: { word: "Ready", tone: "ok" },
  rejected: { word: "Not approved", tone: "crit" },
  paused: { word: "Paused", tone: "high" },
  disabled: { word: "Disabled", tone: "crit" },
};

/** What the editor holds: the message in the words a merchant uses (blanks as {name}), apart from how Meta stores it. */
export interface Draft {
  id?: string;
  /** The api's name for a saved message or another language of one: never changed from here. Null for a brand-new message (derived from the title at save). */
  name: string | null;
  /** The stored components, kept whole: what the editor does not show (media heading, quick replies, phone and extra buttons) is saved back untouched. */
  original: Components | null;
  status: Status;
  language: string;
  kind: MessageKind;
  title: string;
  body: string;
  header: string;
  footer: string;
  buttonText: string;
  buttonUrl: string;
  /** Example link for a button whose link has {{1}} */
  buttonExample: string;
  variables: Blank[];
  reason: string | null;
  changedBy: string | null;
  changedAt: string | null;
}

export const EMPTY_DRAFT: Draft = { name: null, original: null, status: "new", language: "en", kind: "service", title: "", body: "", header: "", footer: "", buttonText: "", buttonUrl: "", buttonExample: "", variables: [], reason: null, changedBy: null, changedAt: null };

/** The words the editor shows from a set of stored components. */
export function fieldsOf(c: Components | null | undefined): Pick<Draft, "body" | "header" | "footer" | "buttonText" | "buttonUrl" | "buttonExample" | "variables"> {
  const btn = c?.buttons?.find((b) => b.type === "URL");
  return {
    body: fromStored(c?.body?.text ?? "", c?.variables),
    header: c?.header && c.header.format !== "TEXT" ? "" : (c?.header?.text ?? ""),
    footer: c?.footer?.text ?? "",
    buttonText: btn?.text ?? "",
    buttonUrl: btn?.url ?? "",
    buttonExample: btn?.example ?? "",
    variables: variablesFromStored(c?.body?.text ?? "", c?.variables),
  };
}

/** A stored message -> the editor's words. */
export function draftOf(m: StudioMessage): Draft {
  return {
    ...EMPTY_DRAFT,
    ...fieldsOf(m.components),
    id: m._id,
    name: m.name,
    original: m.components ?? null,
    status: m.status,
    language: m.language || "en",
    kind: KIND_OF_CATEGORY[m.category] ?? "service",
    title: titleFromName(m.name),
    reason: m.rejectionReason ?? null,
    changedBy: m.updatedByName ?? m.createdByName ?? null,
    changedAt: m.updatedAt ?? null,
  };
}

/** True when the stored heading is a picture, video or document: the editor keeps it as it is. */
export const hasMediaHeader = (d: Pick<Draft, "original">): boolean => Boolean(d.original?.header && d.original.header.format !== "TEXT");

/** The editor's words -> what the api stores: the stored components with only the edited fields changed (blanks numbered, examples beside them). */
export function componentsOf(d: Draft): Components {
  const o: Components = d.original ?? { body: { text: "" } };
  const { text, variables } = toStored(d.body, d.variables);
  const out: Components = { ...o, body: { ...o.body, text } };
  if (hasMediaHeader(d)) out.header = o.header;
  else if (d.header.trim()) out.header = { ...(o.header ?? {}), format: "TEXT", text: d.header.trim() };
  else delete out.header;
  if (d.footer.trim()) out.footer = { ...(o.footer ?? {}), text: d.footer.trim() };
  else delete out.footer;
  const others = o.buttons ?? [];
  const at = others.findIndex((b) => b.type === "URL");
  const edited = d.buttonText.trim() && d.buttonUrl.trim() ? { ...(at >= 0 ? others[at]! : {}), type: "URL", text: d.buttonText.trim(), url: d.buttonUrl.trim(), example: hasLinkBlank(d.buttonUrl) && d.buttonExample.trim() ? d.buttonExample.trim() : undefined } : null;
  const buttons = edited ? (at >= 0 ? others.map((b, i) => (i === at ? edited : b)) : [...others, edited]) : at >= 0 ? others.filter((_b, i) => i !== at) : others;
  if (buttons.length) out.buttons = buttons;
  else delete out.buttons;
  if (variables.length) out.variables = variables;
  else delete out.variables;
  return out;
}

/** What an AI draft or repair changes in the editor: its words only, matched to the blanks the merchant already named; nothing the editor does not show is dropped. */
export function applyWords(d: Draft, c: Components): Partial<Draft> {
  const body = fromStored(c.body?.text ?? "", d.variables);
  const variables = blanksOf(body).map((label) => d.variables.find((v) => v.label.toLowerCase() === label.toLowerCase()) ?? { label, example: "" });
  return { body, variables, ...(hasMediaHeader(d) ? {} : { header: c.header?.text ?? "" }), footer: c.footer?.text ?? "" };
}

const dayText = (iso: string | null): string => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? formatInBusinessZone(d, "en-GB", { day: "numeric", month: "short" }) : "";
};

/** One message: opens a saved one (`id`) or a new one (from `?name=&language=&from=` for another language, or the start screen). */
export function MessageEditorPage({ id }: { id?: string }) {
  const params = useSearchParams();
  const from = params.get("from") ?? undefined;
  const seedLanguage = params.get("language") ?? undefined;
  const seedName = params.get("name") ?? undefined;
  const fresh = params.get("fresh") === "1";
  const open = useStudioMessage(id ?? from);

  let body: React.ReactNode;
  if (open.isPending && (id || from)) body = <LoadingState shape="form" label="Opening the message…" />;
  else if (open.isError) body = <ErrorState what="this message" reason="This is a problem reading it, not a missing message." onRetry={() => void open.refetch()} />;
  else if ((id || from) && open.data === null) {
    body = (
      <EmptyState title="This message is gone" action={<Button asChild size="sm"><Link href={WA_TEMPLATES}>All messages</Link></Button>} />
    );
  } else {
    const m = open.data ?? null;
    const base: Draft = m ? draftOf(m) : EMPTY_DRAFT;
    const initial: Draft = id
      ? base
      : {
          ...EMPTY_DRAFT,
          ...(m ? { kind: base.kind, body: base.body, header: base.header, footer: base.footer, variables: base.variables, buttonText: base.buttonText, buttonUrl: base.buttonUrl, buttonExample: base.buttonExample, original: base.original } : {}),
          // another language of a saved message keeps its stored name; a new message or a "write a new one" gets its name from its title at save
          name: seedName && !fresh ? seedName : null,
          title: fresh && m ? `${base.title} new` : seedName ? titleFromName(seedName) : "",
          language: seedLanguage ?? (m ? m.language || "en" : "en"),
        };
    // a new message with nothing to start from opens on the question; everything else opens on the editor
    const startScreen = !id && !from && !seedName;
    body = <EditorBody key={`${id ?? "new"}:${from ?? ""}`} initial={initial} startScreen={startScreen} lockedName={Boolean(!id && seedName && !fresh)} />;
  }

  return (
    <PageShell width="wide">
      <Link href={WA_TEMPLATES} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Message templates
      </Link>
      {body}
    </PageShell>
  );
}

function EditorBody({ initial, startScreen, lockedName }: { initial: Draft; startScreen: boolean; lockedName: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const conn = useWaConnection();
  const list = useMessageList();
  const price = useActionCost("waTemplateStudio");
  const peaks = price.state === "priced" ? (price.upTo ? { upTo: price.peaks } : price.peaks) : price.state === "free" ? 0 : undefined;

  const [d, setD] = useState<Draft>(initial);
  const [started, setStarted] = useState(!startScreen);
  const [goal, setGoal] = useState("");
  const [lint, setLint] = useState<LintIssue[] | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [replace, setReplace] = useState<{ id: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(() => (initial.id ? (qc.getQueryData<string | null>(noticeKey(initial.id)) ?? null) : null));
  const [failure, setFailure] = useState<{ text: string; peaks?: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const savedId = useRef<string | undefined>(initial.id);
  // a title in a script with no Latin letters gets a generated name; the seed is fixed so it does not change as the merchant types
  const replaceConfirmed = useRef(false);
  const [nameSeed] = useState(() => crypto.randomUUID().replace(/-/g, "").slice(0, 8));
  const effName = d.name ?? nameFor(d.title, nameSeed);

  const readOnly = d.status === "submitted" || d.status === "approved" || d.status === "paused" || d.status === "disabled";
  const change = (patch: Partial<Draft>) => { setD((x) => ({ ...x, ...patch })); setLint(null); setFailure(null); };
  const withBody = (body: string) => {
    // blanks keep their examples by name; a blank that no longer appears drops its example
    const labels = blanksOf(body);
    change({ body, variables: labels.map((label) => d.variables.find((v) => v.label.toLowerCase() === label.toLowerCase()) ?? { label, example: "" }) });
  };

  const labels = blanksOf(d.body);
  const checks: CheckLine[] = useMemo(() => {
    const base = localChecks({ name: effName, kind: d.kind, body: d.body, header: d.header, footer: d.footer, variables: d.variables, buttonText: d.buttonText, buttonUrl: d.buttonUrl, buttonExample: d.buttonExample });
    if (!lint) return base;
    const extra: CheckLine[] = lint.map((i) => ({ tone: i.severity === "error" ? "fix" : "warn", title: i.message, detail: i.field }));
    const withoutOk = base.filter((c) => c.tone !== "ok");
    const ok = base.filter((c) => c.tone === "ok");
    return lint.length === 0 ? [...withoutOk, ...ok, { tone: "ok", title: "Meta's rules look fine" }] : [...withoutOk, ...extra];
  }, [d, lint, effName]);
  const toFix = checks.filter((c) => c.tone === "fix");
  const connected = conn.data?.connected === true;

  const payload = () => ({ id: savedId.current, name: effName, language: d.language, category: CATEGORY_OF_KIND[d.kind], components: componentsOf(d) });
  const refreshLists = () => void qc.invalidateQueries({ queryKey: ["wa-channel"] });

  const explain = (e: unknown, doing: string): { text: string; peaks?: boolean } => {
    if (e instanceof ApiError && e.code === "CREDITS_EXHAUSTED") return { text: "Not enough Peaks to do this. Writing it yourself and sending it to Meta are free.", peaks: true };
    if (e instanceof ApiError && e.code === "DUPLICATE") return { text: `You already have “${d.title}” in ${languageNameOf(d.language)}. Open that one, or give this message another name.` };
    if (e instanceof ApiError && e.message) return { text: e.message };
    return { text: `${doing} did not work. Try again.` };
  };

  const save = useMutation({
    mutationFn: () => api.post<{ template: { _id: string } }>(`${STUDIO}/templates/draft`, payload()),
    onSuccess: (r) => {
      refreshLists();
      savedId.current = r.template._id;
      setD((x) => ({ ...x, id: r.template._id, status: x.status === "new" ? "draft" : x.status }));
    },
  });
  const draftIt = useMutation({
    mutationFn: () => api.post<{ suggestion: { name: string; category: keyof typeof KIND_OF_CATEGORY; components: Components } }>(`${STUDIO}/templates/suggest`, { goal, language: d.language }),
    onSuccess: ({ suggestion: s }) => {
      // the model's whole structure is kept (its buttons too); its words fill the editor and none of its examples are taken
      setD((x) => { const f = fieldsOf(s.components); return { ...x, ...f, variables: blanksOf(f.body).map((label) => ({ label, example: "" })), original: s.components, title: x.title || titleFromName(s.name), kind: KIND_OF_CATEGORY[s.category] ?? x.kind }; });
      setStarted(true);
      setFailure(null);
    },
    onError: (e) => {
      const f = explain(e, "Drafting");
      setFailure(f.peaks ? f : { ...f, text: `${f.text} Your words are still here.` });
    },
  });
  const check = useMutation({
    mutationFn: () => api.post<{ ok: boolean; issues: LintIssue[] }>(`${STUDIO}/templates/policy-lint`, { category: CATEGORY_OF_KIND[d.kind], components: componentsOf(d) }),
    onSuccess: (r) => { setLint(r.issues); setFailure(null); },
    onError: (e) => setFailure(explain(e, "Checking")),
  });
  const suggestFix = useMutation({
    mutationFn: (rowId: string) => api.post<{ repair: { components: Components; category: keyof typeof KIND_OF_CATEGORY; explanation: string } }>(`${STUDIO}/templates/${rowId}/repair`),
    onSuccess: ({ repair }) => {
      setD((x) => ({ ...x, ...applyWords(x, repair.components), kind: KIND_OF_CATEGORY[repair.category] ?? x.kind }));
      setLint(null);
      toast.success(repair.explanation || "Suggested a fix. Read it, then send it to Meta.");
    },
    onError: (e) => setFailure(explain(e, "Suggesting a fix")),
  });
  const send = useMutation({
    mutationFn: async (confirmReplaceApproved: boolean) => {
      const saved = await api.post<{ template: { _id: string } }>(`${STUDIO}/templates/draft`, payload());
      const rowId = saved.template._id;
      // the editor is on this row from here on, so a refused send leaves it there and a retry saves over it
      savedId.current = rowId;
      setD((x) => ({ ...x, id: rowId, status: x.status === "new" ? "draft" : x.status }));
      const res = await api.post<{ template: { _id: string }; notice?: string }>(`${STUDIO}/templates/${rowId}/submit`, confirmReplaceApproved ? { confirmReplaceApproved: true } : undefined);
      return { rowId, notice: res.notice };
    },
    onSuccess: ({ rowId, notice: n }) => {
      refreshLists();
      void qc.invalidateQueries({ queryKey: ["wa-channel", "message"] });
      setSendOpen(false);
      setReplace(null);
      // kept in the query cache under the row, so it is still there when the page moves to /templates/<id>
      qc.setQueryData(noticeKey(rowId), n ?? null);
      setNotice(n ?? null);
      setD((x) => ({ ...x, id: rowId, status: "submitted" }));
      if (!initial.id) router.replace(waMessageHref(rowId));
      toast.success("Sent to Meta. It usually answers within a day.");
    },
    onError: (e, confirmed) => {
      refreshLists();
      setSendOpen(false);
      if (e instanceof ApiError && e.code === "SUBMIT_WOULD_UNPUBLISH") {
        if (confirmed) {
          setReplace(null);
          setFailure({ text: "WhatsApp refused it again, so nothing was changed and the approved one is still live. Try again in a moment, or send this under a new name." });
        } else if (savedId.current) setReplace({ id: savedId.current, message: e.message });
        return;
      }
      setFailure(explain(e, "Sending to Meta"));
    },
  });

  const peersOf = list.data?.rows.find((r) => r.source === "yours" && r.name === effName);
  const duplicateOf = useMemo(() => {
    const row = peersOf;
    const mine = d.language.replace(/-/g, "_").toLowerCase();
    return row?.languages.find((l) => l.language.replace(/-/g, "_").toLowerCase() === mine && l.id !== d.id) ?? null;
  }, [peersOf, d.language, d.id]);
  // the list holds only the newest messages: past its cap, ask the api whether this name and language exist
  const truncated = list.data?.truncated === true;
  const remote = useQuery({
    queryKey: ["wa-channel", "exists", effName, d.language],
    queryFn: () => api.get<{ exists: boolean }>(`${STUDIO}/templates/check-existing`, { name: effName, language: d.language }),
    enabled: truncated && !d.id && Boolean(effName) && !duplicateOf,
  });
  const remoteClash = remote.data?.exists === true && !duplicateOf;
  const clash = Boolean(duplicateOf) || remoteClash;
  // a new message whose title is the name of one you already have: the other languages of it are in the list
  const sameName = !d.id && d.name === null && !clash ? peersOf : undefined;

  if (!started) {
    return (
      <>
        <PageHeader title="New message" description="Tell Peakhour what to say, or write it yourself. Nothing is sent to anyone from here." icon={<ChannelLogo channel="whatsapp" size={28} />} />
        <section className="flex max-w-2xl flex-col gap-3 rounded-lg border bg-card p-4" aria-labelledby="wa-start">
          <h2 id="wa-start" className="font-display text-[0.9375rem] font-semibold">What do you want to tell your customers?</h2>
          <Textarea aria-label="What do you want to tell your customers?" rows={4} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Remind people who bought a hamper last year that this year's ship until 18 December, and let them reply for a gift note." />
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-muted-foreground">Or start from</span>
            {START_FROM.map((s) => (
              <Button key={s.label} size="sm" variant="outline" onClick={() => setGoal(s.goal)}>{s.label}</Button>
            ))}
          </div>
          {failure ? <FailureLine failure={failure} /> : null}
          <RoleFence needs="edit" what="write messages">
            <div className="flex flex-wrap items-center gap-2">
              <PriceButton price={peaks} disabled={goal.trim().length < 3 || draftIt.isPending} onClick={() => draftIt.mutate()}>{draftIt.isPending ? "Drafting…" : "Draft it"}</PriceButton>
              <Button variant="outline" onClick={() => setStarted(true)}>Write it myself · free</Button>
            </div>
          </RoleFence>
        </section>
      </>
    );
  }

  const pill = STATUS_PILL[d.status];
  const preview = renderPreview(d.body, d.variables);
  const kindLine = `${KIND_LABEL[d.kind]} message`;
  const lastChange = d.changedBy ? ` · last changed by ${d.changedBy}${d.changedAt ? ` on ${dayText(d.changedAt)}` : ""}` : "";
  const step = !d.body.trim() ? 1 : toFix.length ? 2 : 3;

  return (
    <>
      <PageHeader
        title={d.title.trim() || "New message"}
        description={`${kindLine}${lastChange}`}
        icon={<ChannelLogo channel="whatsapp" size={28} />}
        actions={<StatusPill tone={pill.tone}>{pill.word}</StatusPill>}
      />
      <ol className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Steps">
        {["Say what you want", "Check the message", "Send it to Meta"].map((s, i) => (
          <li key={s} aria-current={i + 1 === step ? "step" : undefined} className={i + 1 === step ? "font-semibold" : "text-muted-foreground"}>
            <span aria-hidden>{i + 1 < step ? "✓" : i + 1}</span> {s}
          </li>
        ))}
      </ol>

      {d.status === "rejected" ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1">
            <strong className="font-semibold">Meta refused this{d.changedAt ? ` on ${dayText(d.changedAt)}` : ""}.</strong> {d.reason ?? "Meta gave no reason."}
          </span>
          {d.id ? (
            <RoleFence needs="edit" what="change messages" hideNote>
              <PriceButton size="sm" variant="outline" price={peaks} disabled={suggestFix.isPending} onClick={() => suggestFix.mutate(d.id!)}>{suggestFix.isPending ? "Working on it…" : "Suggest a fix"}</PriceButton>
            </RoleFence>
          ) : null}
        </div>
      ) : null}
      {d.status === "submitted" ? <p role="status" className="rounded-lg border bg-card px-3.5 py-2.5 text-sm">With Meta{d.changedAt ? ` since ${dayText(d.changedAt)}` : ""}. You can read it, but not change it until Meta answers.</p> : null}
      {d.status === "approved" ? <p role="status" className="rounded-lg border bg-card px-3.5 py-2.5 text-sm">Meta has approved this, so it can&apos;t be changed. To say it differently, <Link className="underline underline-offset-2" href={`${WA_NEW_MESSAGE}?from=${d.id}&fresh=1&language=${encodeURIComponent(d.language)}`}>write a new one</Link>.</p> : null}
      {d.status === "paused" || d.status === "disabled" ? <p role="status" className="rounded-lg border bg-card px-3.5 py-2.5 text-sm">Meta {d.status === "paused" ? "paused" : "turned off"} this message, so it can&apos;t be sent or changed. <Link className="underline underline-offset-2" href={`${WA_NEW_MESSAGE}?from=${d.id}&fresh=1&language=${encodeURIComponent(d.language)}`}>Write a new one</Link>.</p> : null}
      {notice ? (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1">{notice}</span>
          <Button size="sm" variant="outline" onClick={() => { setNotice(null); if (d.id) qc.setQueryData(noticeKey(d.id), null); }}>Got it</Button>
        </p>
      ) : null}
      {duplicateOf ? (
        <p role="alert" className="rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          You already have “{d.title}” in {languageNameOf(d.language)}. <Link className="underline underline-offset-2" href={waMessageHref(duplicateOf.id!)}>Open that one</Link>, or give this message another name.
        </p>
      ) : null}
      {remoteClash ? (
        <p role="alert" className="rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          You already have “{d.title}” in {languageNameOf(d.language)}. <Link className="underline underline-offset-2" href={WA_TEMPLATES}>Find it in the list</Link>, or give this message another name.
        </p>
      ) : null}
      {sameName ? (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1">You already have a message called “{sameName.title}” ({sameName.languages.map((l) => l.languageName).join(", ")}). Open it, or add a language to it, instead of starting another.</span>
          <Button asChild size="sm" variant="outline"><Link href={waMessageHref(sameName.next.id ?? sameName.languages[0]?.id ?? "")}>Open it</Link></Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)}>Add a language</Button>
        </p>
      ) : null}
      {failure ? <FailureLine failure={failure} /> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <RoleFence needs="edit" what="change messages">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-sm font-medium">Language</span>
              {d.id ? (
                <span className="flex flex-wrap items-center gap-1.5 text-sm">
                  {(peersOf?.languages ?? [{ language: d.language, languageName: languageNameOf(d.language), id: d.id }]).map((l) => (
                    l.id === d.id || !l.id ? <strong key={l.language} className="font-semibold" aria-current="true">{l.languageName}</strong> : <Link key={l.language} href={waMessageHref(l.id)} className="underline underline-offset-2">{l.languageName}</Link>
                  ))}
                  {peersOf ? <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)} disabled={false}>+ Add a language</Button> : null}
                </span>
              ) : lockedName ? (
                <strong className="text-sm font-semibold">{languageNameOf(d.language)}</strong>
              ) : (
                <Select value={d.language} onValueChange={(language) => change({ language })}>
                  <SelectTrigger aria-label="Language" className="w-52"><SelectValue /></SelectTrigger>
                  <SelectContent>{LANGUAGES.map((l) => <SelectItem key={l.code} value={l.code}>{l.name}</SelectItem>)}</SelectContent>
                </Select>
              )}
            </div>

            <fieldset disabled={readOnly} className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wa-body">Message</Label>
              <Textarea id="wa-body" ref={bodyRef} rows={7} value={d.body} onChange={(e) => withBody(e.target.value)} placeholder="Write it as you would say it. Press a gold word below to put one in." aria-describedby="wa-body-help" />
              <div className="flex flex-wrap items-center gap-1.5">
                {BLANK_SUGGESTIONS.map((b) => (
                  <Button key={b} type="button" size="sm" variant="outline" onClick={() => insertAt(bodyRef.current, d.body, `{${b}}`, withBody)}>+ {b.charAt(0).toUpperCase() + b.slice(1)}</Button>
                ))}
              </div>
              <p id="wa-body-help" className="text-micro text-muted-foreground">Gold words are filled in for each customer. Write one as {"{customer name}"}, or press a button.</p>
            </div>

            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-1.5 text-sm font-medium">What kind of message is it?</legend>
              <RadioGroup value={d.kind} onValueChange={(v) => change({ kind: v as MessageKind })} className="gap-2">
                {(Object.keys(KIND_LABEL) as MessageKind[]).map((k) => (
                  <label key={k} className="flex cursor-pointer items-start gap-2 text-sm">
                    <RadioGroupItem value={k} className="mt-0.5" aria-label={KIND_LABEL[k]} />
                    <span><strong className="font-semibold">{KIND_LABEL[k]}</strong>: {KIND_HELP[k]}</span>
                  </label>
                ))}
              </RadioGroup>
            </fieldset>

            <details className="rounded-lg border bg-card px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold">Heading, small print, button and samples</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field id="wa-header" label="Heading (optional)" value={d.header} onChange={(v) => change({ header: v })} placeholder="A change to your delivery" disabled={hasMediaHeader(d)} help={hasMediaHeader(d) ? "This message has a picture, video or document heading. It is kept as it is." : undefined} />
                <Field id="wa-footer" label="Small print (optional)" value={d.footer} onChange={(v) => change({ footer: v })} placeholder="Table Story, Kochi" />
                <Field id="wa-btn-text" label="Button (optional)" value={d.buttonText} onChange={(v) => change({ buttonText: v })} placeholder="Track my order" />
                <Field id="wa-btn-url" label="Button opens" value={d.buttonUrl} onChange={(v) => change({ buttonUrl: v })} placeholder="https://your-tracking-page" />
                {hasLinkBlank(d.buttonUrl) ? (
                  <Field id="wa-btn-example" label="Example link" value={d.buttonExample} onChange={(v) => change({ buttonExample: v })} placeholder="https://tablestory.in/o/TS-1042" help="A real-looking link, e.g. https://tablestory.in/o/TS-1042. Meta checks it; customers never see it." />
                ) : null}
                <Field id="wa-name" label="Name in your list" value={d.title} onChange={(v) => change({ title: v })} placeholder="Order delayed" help={d.name !== null ? "Customers never see it. It can't be changed once saved." : "Customers never see it."} disabled={d.name !== null} />
              </div>
              <div className="mt-4 flex flex-col gap-2">
                <h3 className="text-sm font-semibold">Samples Meta sees</h3>
                {labels.length === 0 ? (
                  <p className="text-micro text-muted-foreground">This message has no gold words, so it needs no samples.</p>
                ) : (
                  <>
                    <p className="text-micro text-muted-foreground">Meta needs a made-up example for every gold word. Customers never see these.</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {d.variables.map((v) => (
                        <Field
                          key={v.label}
                          id={`wa-sample-${v.label}`}
                          label={`Example for “${v.label}”`}
                          value={v.example}
                          onChange={(example) => change({ variables: d.variables.map((x) => (x.label === v.label ? { ...x, example } : x)) })}
                          placeholder="Lakshmi"
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </details>

            <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3" aria-labelledby="wa-check">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 id="wa-check" className="font-display text-[0.9375rem] font-semibold">Check</h2>
                <span className="text-sm text-muted-foreground">{toFix.length === 0 ? "Nothing to fix" : toFix.length === 1 ? "1 thing to fix" : `${toFix.length} things to fix`}</span>
              </div>
              <ul className="flex flex-col gap-1.5 text-sm">
                {checks.map((c, i) => (
                  <li key={`${i}-${c.title}`} className="flex gap-2">
                    <span aria-hidden className={c.tone === "ok" ? "text-success-on-tint" : c.tone === "fix" ? "text-destructive-on-tint" : "text-warning-on-tint"}>{c.tone === "ok" ? "✓" : "!"}</span>
                    <span><span className="font-medium">{c.tone === "fix" ? <span className="sr-only">Fix: </span> : c.tone === "warn" ? <span className="sr-only">Worth a look: </span> : null}{c.title}</span>{c.detail ? <span className="block text-micro text-muted-foreground">{c.detail}</span> : null}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <PriceButton variant="outline" size="sm" price={peaks} disabled={!d.body.trim() || check.isPending} onClick={() => check.mutate()}>{check.isPending ? "Checking…" : "Check Meta's rules"}</PriceButton>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!d.body.trim() || !effName || save.isPending || clash}
                  onClick={() => save.mutate(undefined, { onSuccess: (r) => { toast.success("Draft saved."); if (!d.id) router.replace(waMessageHref(r.template._id)); }, onError: (e) => setFailure(explain(e, "Saving")) })}
                >
                  {save.isPending ? "Saving…" : "Save draft · free"}
                </Button>
                <Button size="sm" disabled={toFix.length > 0 || !connected || send.isPending || clash} onClick={() => setSendOpen(true)}>{send.isPending ? "Sending to Meta…" : "Send to Meta…"}</Button>
              </div>
              <p className="text-micro text-muted-foreground">
                {!connected ? "Connect WhatsApp first: Meta can only approve this once your number is connected." : "Send to Meta opens when nothing is left to fix."}
              </p>
            </section>
            </fieldset>
          </div>
        </RoleFence>

        <aside className="flex flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3" aria-labelledby="wa-preview">
            <h2 id="wa-preview" className="font-display text-[0.9375rem] font-semibold">What a customer sees on WhatsApp</h2>
            <div className="rounded-2xl bg-muted/50 p-3 text-sm" data-testid="wa-preview">
              {d.header.trim() ? <p className="font-semibold">{d.header}</p> : null}
              <p className="whitespace-pre-wrap">{preview || <span className="text-muted-foreground">Your message shows here as you write it.</span>}</p>
              {d.footer.trim() ? <p className="mt-1 text-micro text-muted-foreground">{d.footer}</p> : null}
              {d.buttonText.trim() && d.buttonUrl.trim() ? <p className="mt-2 border-t pt-1.5 text-center text-sm font-medium text-info-on-tint">{d.buttonText}</p> : null}
            </div>
          </section>
          <section className="flex flex-col gap-1.5 rounded-lg border bg-card px-4 py-3" aria-labelledby="wa-after">
            <h2 id="wa-after" className="font-display text-[0.9375rem] font-semibold">After you send it</h2>
            <ol className="list-decimal pl-5 text-sm text-muted-foreground">
              <li>Meta reads it, usually within a day</li>
              <li>If it is approved, it can go out to your customers</li>
              <li>If not, it comes back here with Meta&apos;s reason</li>
            </ol>
          </section>
        </aside>
      </div>

      <ConfirmAction
        open={sendOpen}
        onOpenChange={setSendOpen}
        title={`Send “${d.title.trim() || "this message"}” to Meta?`}
        what={`Meta reads the ${languageNameOf(d.language)} version. You can't change it while it is being read. No customer gets a message from this step.`}
        cost={0}
        confirmLabel="Send to Meta"
        cancelLabel="Keep editing"
        pending={send.isPending}
        onConfirm={() => send.mutate(false)}
      />
      <ConfirmAction
        open={replace !== null}
        onOpenChange={(o) => {
          if (o) return;
          // pressing the button also closes the dialog; only a dismissal says nothing was sent
          if (replaceConfirmed.current) { replaceConfirmed.current = false; return; }
          setReplace(null);
          setFailure({ text: "Nothing was sent. The approved version is still live." });
        }}
        title={`Replacing “${d.title.trim()}” takes a live message off the air`}
        what={replace?.message ?? ""}
        cost={0}
        confirmLabel="Replace it and send to Meta"
        cancelLabel="Keep the approved one"
        pending={send.isPending}
        onConfirm={() => { replaceConfirmed.current = true; send.mutate(true); }}
      />
      <AddLanguageDialog
        // from this page, a new language starts from the version being looked at
        row={adding && peersOf ? { ...peersOf, languages: peersOf.languages.map((l) => ({ ...l, updatedAt: null })), next: { ...peersOf.next, id: d.id ?? peersOf.next.id } } : null}
        onClose={() => setAdding(false)}
      />
    </>
  );
}

function FailureLine({ failure }: { failure: { text: string; peaks?: boolean } }) {
  return (
    <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm">
      <span className="min-w-0 flex-1">{failure.text}</span>
      {failure.peaks ? <Button asChild size="sm" variant="outline"><Link href="/dashboard/settings/billing">Add Peaks</Link></Button> : null}
    </p>
  );
}

function Field({ id, label, value, onChange, placeholder, help, disabled }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; help?: string; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} disabled={disabled} />
      {help ? <p className="text-micro text-muted-foreground">{help}</p> : null}
    </div>
  );
}

/** Put `text` where the cursor is in the message (or at the end), then give the box its focus back. */
function insertAt(el: HTMLTextAreaElement | null, current: string, text: string, set: (v: string) => void): void {
  const at = el ? [el.selectionStart ?? current.length, el.selectionEnd ?? current.length] : [current.length, current.length];
  set(current.slice(0, at[0]) + text + current.slice(at[1]));
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    const pos = at[0]! + text.length;
    el.setSelectionRange(pos, pos);
  });
}
