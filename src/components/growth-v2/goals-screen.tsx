"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  useFirstRunDraft,
  useGrowthV2Home,
  useGrowthV2Rules,
  type DraftOffer,
  type GoalCampaignView,
  type GoalParseResponse,
  type HomeGoal,
  type MandateGoalView,
  type MandateView,
  type RulesResponse,
} from "@/lib/api/growth-v2";
import { CAMPAIGNS_ROUTE, GROWTH_HOME } from "@/lib/growth-v2-nav";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { PLATFORM_LABEL, figureText, formatMoney, unitFor } from "@/lib/growth-v2-figure";
import { GOAL_MAX, offerKey } from "@/lib/growth-v2-firstrun";
import {
  STATUS_WORD,
  activeGoals,
  addGoalPatch,
  assignPatch,
  countsWhat,
  editFormOf,
  goalsSavePatches,
  endGoalPatch,
  formFromParsed,
  namedGoal,
  parsePct,
  pctOf,
  preselected,
  rebalance,
  resultOf,
  sharesAfterAdd,
  unfilledOf,
  type GoalAddForm,
  type GoalEditForm,
} from "@/lib/growth-v2-goals";
import { DescribeGoal } from "./describe-goal";
import { LockedGoalCards } from "./locked-goals";
import { PageHead } from "./page-head";
import { PageShell } from "@/components/dashboard/page-shell";
import { PendingChangeNote, PlanChangeDialog } from "./plan-change";
import { ChangeNote } from "./change-note";
import { useCanSpend } from "@/hooks/use-can-spend";
import { endGoalNote } from "@/lib/growth-v2-role";
import { QueryBoundary } from "./query-boundary";
import { ToneBadge } from "./tone";

/**
 * Goals (T5 settings form, PL-3): what your ads are for. Each goal's target and share, which goal each campaign serves, and ONE Save for all of it.
 * Limits (the ceiling, the daily cap, the Emergency stop) are read-only here: they are changed in Settings › Autonomy, the one place that owns them.
 *
 * ★SAVING IS A PLAN CHANGE (applied at once for an owner or admin, confirmed on WhatsApp for anyone else) and is confirmed first, since a target or share
 * decides what Peakhour spends. The api's target change names one goal, so several edited goals are several changes, sent in order.
 * ★THE MONEY FOLLOWS THE CAMPAIGNS: Peakhour moves a campaign's budget only inside the goal it belongs to, so a campaign with no
 * goal in a plan of several goals is left exactly as it is. A suggested goal is only pre-selected; it is sent when you save.
 */
export function GoalsScreen() {
  const rules = useGrowthV2Rules();
  const home = useGrowthV2Home();
  const homeData = home.data && "data" in home.data ? home.data : undefined;
  const [adding, setAdding] = useState(false);
  const m = rules.data?.data.mandate;
  return (
    <PageShell width="narrow">
      <PageHead
        title="Goals"
        description="What your ads are for. Peakhour judges every campaign and decision against the goal it serves."
        actions={
          <Button type="button" variant="outline" disabled={!m || rules.data?.preview === true || m.goals.length >= GOAL_MAX} onClick={() => setAdding(true)}>
            Add a goal
          </Button>
        }
      />
      <QueryBoundary query={rules} what="your goals" shape="form">
        {(r) => <GoalsBody rules={r.data} preview={r.preview} results={homeData && homeData.preview === r.preview ? homeData.data.goals?.items : undefined} adding={adding} onAddClose={() => setAdding(false)} />}
      </QueryBoundary>
    </PageShell>
  );
}

const STATUS_TONE: Record<MandateGoalView["status"], StatusTone> = { active: "ok", scheduled: "info", done: "med" };

type Open = { kind: "end"; goal: MandateGoalView } | { kind: "save" } | undefined;

export function GoalsBody({
  rules,
  preview,
  results,
  adding = false,
  onAddClose,
}: {
  rules: RulesResponse;
  preview: boolean;
  results?: HomeGoal[];
  adding?: boolean;
  onAddClose?: () => void;
}) {
  const m = rules.mandate;
  const [open, setOpen] = useState<Open>();
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [forms, setForms] = useState<Record<string, GoalEditForm>>({});

  if (!m) {
    return (
      <Card>
        <CardContent className="space-y-3 py-8 text-center">
          <p className="font-medium">There is no plan yet.</p>
          <p className="mx-auto max-w-prose text-sm text-muted-foreground">Answer a few questions and press Start plan, and your goals appear here.</p>
          <Button asChild>
            <Link href={`${GROWTH_HOME}/start`}>Start the first run</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const active = activeGoals(m);
  const close = () => setOpen(undefined);
  const campaigns = rules.campaigns ?? [];
  const formOf = (g: MandateGoalView): GoalEditForm => forms[g.goalId] ?? editFormOf(g);
  // Only the goals the person has touched are sent; an untouched goal's own figures are never re-sent.
  const touched = Object.fromEntries(Object.entries(forms).filter(([id, f]) => {
    const g = m.goals.find((x) => x.goalId === id);
    return g && (f.target !== editFormOf(g).target || f.share !== editFormOf(g).share);
  }));
  const save = goalsSavePatches(m, touched, campaigns, picks);
  const dirty = save !== undefined;

  return (
    <div className="grid gap-4">
      {rules.pendingChange ? <PendingChangeNote change={rules.pendingChange} /> : null}

      {m.goals.map((g) => {
        const f = formOf(g);
        const done = g.status === "done";
        const so = resultOf(results, g.goalId);
        const unitWord = unitFor(g.outcome.kind).one;
        return (
          <Card key={g.goalId}>
            <CardHeader>
              <CardTitle>{g.label}</CardTitle>
              <CardAction>
                <StatusPill tone={STATUS_TONE[g.status]}>
                  {done && g.dayWords ? g.dayWords : g.status === "active" && so ? `${STATUS_WORD[g.status]} · ${figureText(so)} this month` : STATUS_WORD[g.status]}
                </StatusPill>
              </CardAction>
              <CardDescription>
                Counts {countsWhat(g)}
                {g.dayWords && !done ? ` · ${g.dayWords}` : ""}. <ChangeNote />
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {g.note ? (
                <p role="status" data-note-id={g.note.id} className="rounded-md border border-warning/30 bg-warning/10 px-2 py-1 text-sm">
                  {g.note.detail}
                </p>
              ) : null}
              <div className="grid gap-1.5">
                <label htmlFor={`goal-target-${g.goalId}`} className="text-sm font-medium">
                  {g.target.kind === "roas" ? "Return you need (×)" : `Most you'll pay per ${unitWord} (${m.currency})`}
                </label>
                <Input id={`goal-target-${g.goalId}`} inputMode="decimal" className="max-w-48 tabular-nums" disabled={preview || done} value={f.target} onChange={(e) => setForms({ ...forms, [g.goalId]: { ...f, target: e.target.value } })} />
                <p className="text-micro text-muted-foreground">Campaigns above this for 7 days come to you as a decision.</p>
              </div>
              {g.status === "active" ? (
                <div className="grid gap-1.5">
                  <label htmlFor={`goal-share-${g.goalId}`} className="text-sm font-medium">
                    Share of the monthly ceiling (%)
                  </label>
                  <Input id={`goal-share-${g.goalId}`} inputMode="decimal" className="max-w-48 tabular-nums" disabled={preview || active.length === 1} value={f.share} onChange={(e) => setForms({ ...forms, [g.goalId]: { ...f, share: e.target.value } })} />
                  <p className="text-micro text-muted-foreground">
                    {active.length === 1 ? "Your only active goal has all of the ceiling." : `${formatMoney(Math.round((m.monthlyCeiling * (parsePct(f.share) ?? pctOf(g.share))) / 100), m.currency)} a month.`}
                  </p>
                </div>
              ) : null}
              {done ? null : (
                <div>
                  <Button type="button" size="sm" variant="ghost" disabled={preview || (g.status === "active" && active.length === 1)} title={g.status === "active" && active.length === 1 ? "Add another goal before ending your only one." : undefined} onClick={() => setOpen({ kind: "end", goal: g })}>
                    End this goal
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      <Card>
        <CardHeader>
          <CardTitle>Which campaign serves which goal</CardTitle>
          <CardDescription>
            Peakhour moves a campaign&apos;s budget only inside its goal. {active.length > 1 ? "A campaign with no goal is left exactly as it is." : "With one goal, every campaign serves it."}{" "}
            <Link href={CAMPAIGNS_ROUTE} className="underline underline-offset-2">
              Open Campaigns
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {campaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">No live or paused campaigns yet.</p>
          ) : (
            <ul className="divide-y" aria-label="Campaigns">
              {campaigns.map((c) => (
                <CampaignRow key={c.campaignId} c={c} m={m} value={picks[c.campaignId] ?? preselected(c)} disabled={preview} noneAllowed={active.length > 1} onPick={(v) => setPicks({ ...picks, [c.campaignId]: v })} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3">
          <div className="min-w-48 flex-1">
            <h2 className="text-sm font-semibold">Spend limits</h2>
            <p className="text-sm text-muted-foreground">
              Limits and the Emergency stop live in Settings › Autonomy: the {formatMoney(m.monthlyCeiling, m.currency)} monthly ceiling, the daily cap and what Peakhour may change on its own.
            </p>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/dashboard/settings/autonomy">Open Autonomy</Link>
          </Button>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={preview || !dirty || (save !== undefined && "error" in save)} onClick={() => setOpen({ kind: "save" })}>
          Save
        </Button>
        <span className="text-sm text-muted-foreground">
          {save && "error" in save ? save.error : dirty ? "Saves your goals and the campaign list." : "Nothing to save."}
        </span>
      </div>

      {open?.kind === "end" ? <EndGoalDialog m={m} goal={open.goal} onClose={close} /> : null}
      {adding ? <AddGoalDialog m={m} onClose={() => onAddClose?.()} /> : null}
      {open?.kind === "save" && save && "patches" in save ? (
        <PlanChangeDialog title="Save these changes?" build={() => save.patches} onSent={() => { setForms({}); setPicks({}); }} onClose={close}>
          <ul className="grid gap-1 text-sm">
            {[
              ...Object.keys(touched).map((id) => m.goals.find((g) => g.goalId === id)?.label ?? id),
              ...(assignPatch(m, campaigns, picks)?.assign ?? []).map((a) => campaigns.find((c) => c.campaignId === a.campaignId)?.name ?? a.campaignId),
            ].map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </PlanChangeDialog>
      ) : null}
    </div>
  );
}

const HOW: Record<GoalCampaignView["how"], string | undefined> = {
  assigned: undefined,
  trail: "From the last change Peakhour made to it.",
  only: "Your plan has one goal.",
  unknown: undefined,
};

/** `noneAllowed` is false in a plan of one active goal: it owns every campaign, so "No goal" could not stick. */
function CampaignRow({ c, m, value, disabled, noneAllowed, onPick }: { c: GoalCampaignView; m: MandateView; value: string; disabled: boolean; noneAllowed: boolean; onPick: (goalId: string) => void }) {
  const suggestedShown = c.suggested !== undefined && value === c.suggested.goalId && namedGoal(m, c.campaignId) === "";
  const id = `campaign-goal-${c.campaignId}`;
  return (
    <li className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] sm:items-center">
      <div className="min-w-0">
        <label htmlFor={id} className="block truncate text-sm font-medium">
          {c.name}
        </label>
        <p className="text-xs text-muted-foreground">
          {PLATFORM_LABEL[c.platform] ?? c.platform}
          {c.status === "paused" ? " · Paused" : ""}
          {HOW[c.how] && value === c.goalId ? ` · ${HOW[c.how]}` : ""}
        </p>
        {suggestedShown ? (
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <ToneBadge tone="ai">Suggested</ToneBadge>
            {c.suggested!.why}
          </p>
        ) : null}
      </div>
      <select id={id} className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={value} disabled={disabled} onChange={(e) => onPick(e.target.value)}>
        {noneAllowed || value === "" ? <option value="">No goal</option> : null}
        {m.goals
          .filter((g) => g.status !== "done" || g.goalId === value)
          .map((g) => (
            <option key={g.goalId} value={g.goalId}>
              {g.label}
            </option>
          ))}
      </select>
    </li>
  );
}

/** The split the form will send, in words, so the merchant confirms the other goals' new shares. */
function SplitPreview({ m, pcts }: { m: MandateView; pcts: Record<string, number> }) {
  const rows = Object.entries(pcts);
  if (rows.length === 0) return null;
  return (
    <div className="rounded-lg border p-3 text-sm">
      <p className="mb-1 text-xs text-muted-foreground">Your other goals become</p>
      <ul className="grid gap-0.5">
        {rows.map(([id, pct]) => (
          <li key={id} className="flex justify-between gap-2">
            <span>{m.goals.find((g) => g.goalId === id)?.label ?? id}</span>
            <b className="tabular-nums">
              {pct}% · {formatMoney(Math.round((m.monthlyCeiling * pct) / 100), m.currency)}
            </b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EndGoalDialog({ m, goal, onClose }: { m: MandateView; goal: MandateGoalView; onClose: () => void }) {
  const rest = activeGoals(m).filter((g) => g.goalId !== goal.goalId);
  const canSpend = useCanSpend();
  return (
    <PlanChangeDialog title={`End ${goal.label}`} build={() => endGoalPatch(m, goal)} onClose={onClose} submitLabel={canSpend === false ? "End goal and send for confirmation" : "End goal"}>
      <p className="text-sm">
        {endGoalNote(goal.label, canSpend)} It stays on this page as ended{goal.campaignIds?.length ? ", with its campaigns left as they are" : ""}.
      </p>
      {goal.status === "active" && rest.length > 0 ? <SplitPreview m={m} pcts={rebalance(rest, {})} /> : null}
    </PlanChangeDialog>
  );
}

function AddGoalDialog({ m, onClose }: { m: MandateView; onClose: () => void }) {
  const draft = useFirstRunDraft({}).data;
  const lines = draft?.lines ?? [];
  const [form, setForm] = useState<GoalAddForm>({ lineId: "", offer: "", target: "", share: "" });
  const line = lines.find((l) => l.id === form.lineId);
  const offers: DraftOffer[] = line ? line.offers : lines.length > 0 ? [] : (draft?.offers ?? []);
  const offer = offers.find((o) => offerKey(o) === form.offer) ?? offers[0];
  const chosen: GoalAddForm = { ...form, offer: offer ? offerKey(offer) : "" };
  const pct = parsePct(form.share);
  // PL-9: a draft from a sentence only fills the form; nothing is sent until the merchant presses the dialog's own button.
  const fill = (goal: GoalParseResponse["goal"]): string[] => {
    const drafted = formFromParsed(goal, lines, draft?.offers ?? []);
    // A share the merchant already typed is theirs: the sentence only replaces it when it gave one.
    const next = drafted.share === "" ? { ...drafted, share: form.share } : drafted;
    setForm(next);
    return unfilledOf(goal, next);
  };
  return (
    <PlanChangeDialog title="Add a goal" build={() => addGoalPatch(m, chosen, offers)} onClose={onClose}>
      {!draft ? <p className="text-sm text-muted-foreground">Loading what your business can be measured on.</p> : null}
      <DescribeGoal ready={draft !== undefined} onDraft={fill} />
      {lines.length > 0 ? (
        <div className="grid gap-1.5">
          <label htmlFor="goal-line" className="text-sm font-medium">
            What it is for
          </label>
          <select id="goal-line" className="h-9 rounded-md border bg-background px-2 text-sm" value={form.lineId} onChange={(e) => setForm({ ...form, lineId: e.target.value, offer: "", target: "" })}>
            <option value="">Choose one</option>
            {lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="grid gap-1.5">
        <label htmlFor="goal-outcome" className="text-sm font-medium">
          What you want more of
        </label>
        <select id="goal-outcome" className="h-9 rounded-md border bg-background px-2 text-sm" value={chosen.offer} disabled={offers.length === 0} onChange={(e) => setForm({ ...form, offer: e.target.value, target: "" })}>
          {offers.map((o) => (
            <option key={offerKey(o)} value={offerKey(o)}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <LockedGoalCards locked={line ? line.locked : lines.length > 0 ? [] : (draft?.locked ?? [])} />
      <div className="grid gap-1.5">
        <label htmlFor="goal-new-target" className="text-sm font-medium">
          {offer?.optimizeFor === "value" ? "Target return (x)" : `Target cost per outcome (${m.currency})`}
        </label>
        <Input
          id="goal-new-target"
          inputMode="decimal"
          className="tabular-nums"
          placeholder={offer?.defaultTarget ? `${offer.defaultTarget.value} (the playbook's)` : "Enter a target"}
          value={form.target}
          onChange={(e) => setForm({ ...form, target: e.target.value })}
        />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="goal-new-share" className="text-sm font-medium">
          Share of the monthly ceiling (%)
        </label>
        <Input id="goal-new-share" inputMode="decimal" className="tabular-nums" value={form.share} onChange={(e) => setForm({ ...form, share: e.target.value })} />
      </div>
      {pct !== undefined && pct > 0 && pct < 100 && form.timing?.status !== "scheduled" ? <SplitPreview m={m} pcts={sharesAfterAdd(m, pct)} /> : null}
    </PlanChangeDialog>
  );
}
