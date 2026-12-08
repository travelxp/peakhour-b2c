"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api, ApiError } from "@/lib/api";
import {
  HAND_TO_SUPPORT_LINE_MAX,
  HAND_TO_SUPPORT_MAX,
  NEVER_PROMISE_LINE_MAX,
  NEVER_PROMISE_MAX,
  budgetStatus,
  growthDialTarget,
  growthStepAboveEarned,
  parseMoneyLimit,
  parsePeaksBudget,
  parseRuleLines,
  useAutonomyLimits,
  useSaveLimits,
  useSetGrowthDial,
  type BudgetAgent,
  type GrowthDialStep,
  type LimitsPatch,
} from "@/lib/api/autonomy-limits";
import type { AutonomyLevel } from "@/lib/api/growth-v2";
import { parseShopperCapInput, SHOPPER_CAP_KEY, shopperCapStatus, type ShopperCap } from "@/lib/shopper-cap";

const STEPS: ReadonlyArray<{ value: GrowthDialStep; label: string }> = [
  { value: "watch", label: "Watch" },
  { value: "ask", label: "Ask me first" },
  { value: "own", label: "On its own" },
];

const stepOf = (l: AutonomyLevel): GrowthDialStep => (l === 0 ? "watch" : l === 1 ? "ask" : "own");

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label className="text-sm font-medium">{label}</Label>
      {children}
      {error ? <p role="alert" className="text-micro text-destructive">{error}</p> : hint ? <p className="text-micro text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError && err.status === 403 ? "Only an owner or admin can change this." : err instanceof ApiError ? err.message : fallback);

/** The Growth ads dial: the owner may hold it lower and put it back, never above the level Peakhour earned. */
export function GrowthDialControl({ level, earned, canEdit, hint }: { level: AutonomyLevel; earned: AutonomyLevel; canEdit: boolean; hint?: string }) {
  const set = useSetGrowthDial();
  const value = stepOf(level);
  // ★COMPARE THE TARGET LEVEL, NOT THE STEP (re-audit C3): levels 2 and 3 are both "On its own", so clicking it at level 2 with 3 earned is a real move to 3. A click on the
  // item (not the group's value change, which a re-click on the selected item turns into "nothing") asks what level the step means now.
  const pick = (step: GrowthDialStep) => {
    if (!canEdit || set.isPending) return;
    const target = growthDialTarget(step, level, earned);
    if (target === null) return;
    set.mutate(target, {
      onSuccess: () => toast.success("Growth ads dial saved."),
      onError: (e) => toast.error(messageOf(e, "Could not change the dial.")),
    });
  };
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">How much it does</span>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={value}
        aria-label="Growth ads autonomy"
        className="flex-wrap justify-start"
      >
        {STEPS.map((s) => (
          <ToggleGroupItem key={s.value} value={s.value} className="px-3" onClick={() => pick(s.value)} disabled={!canEdit || set.isPending || growthStepAboveEarned(s.value, earned)}>
            {s.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-micro text-muted-foreground">
        {hint ? `${hint} ` : ""}
        {earned > level
          ? `Peakhour earned "${STEPS.find((s) => s.value === stepOf(earned))!.label}". You are holding it lower, and can move it back up to there.`
          : "Peakhour earns each level from its results and asks you before moving up. You can hold it lower at any time, and it can never go above what it earned."}
        {!canEdit ? " Only an owner or admin changes the dial." : ""}
      </p>
    </div>
  );
}

/** A saved-once panel body: reads the limits, hands them to `children`, and shows the read's own failure. */
function useLimitsBody() {
  const q = useAutonomyLimits();
  const save = useSaveLimits();
  const submit = (patch: LimitsPatch, done: string) =>
    save.mutate(patch, { onSuccess: () => toast.success(done), onError: (e) => toast.error(messageOf(e, "Could not save that.")) });
  return { q, save, submit };
}

/** The daily ad spend limit and the largest budget change. Empty means no limit. */
export function AdsLimitsFields({ canEdit }: { canEdit: boolean }) {
  const { q, save, submit } = useLimitsBody();
  const [daily, setDaily] = useState<string | null>(null);
  const [largest, setLargest] = useState<string | null>(null);
  const [error, setError] = useState<{ daily?: string; largest?: string }>({});
  if (q.isError) return <ErrorState what="Ad spend limits" onRetry={() => void q.refetch()} />;
  if (!q.data) return <LoadingState shape="form" />;
  const ads = q.data.ads;
  const dailyText = daily ?? (ads.dailySpendLimit === null ? "" : String(ads.dailySpendLimit));
  const largestText = largest ?? (ads.largestBudgetChange === null ? "" : String(ads.largestBudgetChange));
  const dirty = daily !== null || largest !== null;
  const unit = ads.currency ? `In ${ads.currency}. ` : "";
  const onSave = () => {
    const d = parseMoneyLimit(dailyText);
    const l = parseMoneyLimit(largestText);
    setError({ ...(d.ok ? {} : { daily: d.message }), ...(l.ok ? {} : { largest: l.message }) });
    if (!d.ok || !l.ok) return;
    submit({ adsDailySpendLimit: d.value, adsLargestBudgetChange: l.value }, "Ad spend limits saved.");
    setDaily(null);
    setLargest(null);
  };
  return (
    <div className="grid gap-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Daily spend limit" hint={`${unit}Total across all campaigns. Peakhour will not let the daily budgets add up to more than this. Empty means no limit.`} error={error.daily}>
          <Input inputMode="decimal" aria-label="Daily spend limit" className="tabular-nums" disabled={!canEdit} value={dailyText} onChange={(e) => setDaily(e.target.value)} />
        </Field>
        <Field label="Largest budget change" hint={`${unit}The most Peakhour may raise one campaign's daily budget in a single move. Empty means no limit. Cuts are never held.`} error={error.largest}>
          <Input inputMode="decimal" aria-label="Largest budget change" className="tabular-nums" disabled={!canEdit} value={largestText} onChange={(e) => setLargest(e.target.value)} />
        </Field>
      </div>
      {canEdit ? (
        <div><Button size="sm" disabled={!dirty || save.isPending} onClick={onSave}>Save limits</Button></div>
      ) : (
        <p className="text-micro text-muted-foreground">Only an owner or admin changes these limits.</p>
      )}
    </div>
  );
}

/** A monthly Peaks budget for Pricing, Merchandising or Inbox replies. */
export function AgentBudgetField({ agent, label, canEdit }: { agent: BudgetAgent; label: string; canEdit: boolean }) {
  const { q, save, submit } = useLimitsBody();
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState("");
  if (q.isError) return <ErrorState what={`${label} budget`} onRetry={() => void q.refetch()} />;
  if (!q.data) return <LoadingState shape="form" />;
  const b = q.data.agents[agent];
  const text = typed ?? (b.budget === null ? "" : String(b.budget));
  const onSave = () => {
    const p = parsePeaksBudget(text);
    if (!p.ok) return setError(p.message);
    setError("");
    submit({ agentPeaksBudgets: { [agent]: p.value } }, `${label} budget saved.`);
    setTyped(null);
  };
  return (
    <div className="grid gap-2">
      <Field label="Monthly Peaks budget" hint={budgetStatus(b)} error={error}>
        <div className="flex flex-wrap items-center gap-2">
          <Input inputMode="numeric" aria-label={`${label} monthly Peaks budget`} className="w-48 tabular-nums" disabled={!canEdit} value={text} onChange={(e) => setTyped(e.target.value)} />
          {canEdit ? <Button size="sm" disabled={typed === null || save.isPending} onClick={onSave}>Save budget</Button> : null}
        </div>
      </Field>
      {!canEdit ? <p className="text-micro text-muted-foreground">Only an owner or admin changes the budget.</p> : null}
    </div>
  );
}

/** The Shopper assistant's monthly budget: the cap the Peaks page also edits (one value, one place). */
export function AssistantBudgetField({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const { data, isError, refetch } = useQuery({ queryKey: [SHOPPER_CAP_KEY], queryFn: () => api.get<ShopperCap>(SHOPPER_CAP_KEY), staleTime: 60_000 });
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: (cap: number | null) => api.put<ShopperCap>(SHOPPER_CAP_KEY, { cap }),
    onSuccess: (next) => {
      qc.setQueryData([SHOPPER_CAP_KEY], next);
      setTyped(null);
      toast.success("Shopper assistant budget saved.");
    },
    onError: (e) => toast.error(messageOf(e, "Could not save that.")),
  });
  if (isError) return <ErrorState what="Shopper assistant budget" onRetry={() => void refetch()} />;
  if (!data) return <LoadingState shape="form" />;
  const text = typed ?? (data.cap === null ? "" : String(data.cap));
  return (
    <div className="grid gap-2">
      <Field label="Monthly Peaks budget" hint={shopperCapStatus(data)} error={error}>
        <div className="flex flex-wrap items-center gap-2">
          <Input inputMode="numeric" aria-label="Shopper assistant monthly Peaks budget" className="w-48 tabular-nums" disabled={!canEdit} value={text} onChange={(e) => setTyped(e.target.value)} />
          {canEdit ? (
            <Button
              size="sm"
              disabled={typed === null || save.isPending}
              onClick={() => {
                const p = parseShopperCapInput(text);
                if (!p.ok) return setError(p.message);
                setError("");
                save.mutate(p.cap);
              }}
            >
              Save budget
            </Button>
          ) : null}
        </div>
      </Field>
    </div>
  );
}

const RULES = {
  handToSupport: {
    label: "Hand the chat to Support when",
    placeholder: "One rule a line, for example:\nThe shopper asks for a refund\nThe shopper mentions a legal problem",
    hint: "The assistant tells the shopper your team will take over when a chat matches one of these.",
    max: HAND_TO_SUPPORT_MAX,
    lineMax: HAND_TO_SUPPORT_LINE_MAX,
    saved: "Hand-to-Support rules saved.",
  },
  neverPromise: {
    label: "Never promise",
    placeholder: "One thing a line, for example:\nA delivery date\nA discount that is not on the site",
    hint: "The assistant and the inbox replies will not promise any of these. They will say your team will confirm.",
    max: NEVER_PROMISE_MAX,
    lineMax: NEVER_PROMISE_LINE_MAX,
    saved: "Never-promise list saved.",
  },
} as const;

/** One list of the owner's reply rules, one line each. An empty box clears the list. */
export function ReplyRulesField({ kind, canEdit }: { kind: keyof typeof RULES; canEdit: boolean }) {
  const { q, save, submit } = useLimitsBody();
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState("");
  const c = RULES[kind];
  if (q.isError) return <ErrorState what={c.label} onRetry={() => void q.refetch()} />;
  if (!q.data) return <LoadingState shape="form" />;
  const text = typed ?? q.data[kind].join("\n");
  const onSave = () => {
    const p = parseRuleLines(text, c.max, c.lineMax);
    if (!p.ok) return setError(p.message);
    setError("");
    submit({ [kind]: p.lines }, c.saved);
    setTyped(null);
  };
  return (
    <div className="grid gap-2">
      <Field label={c.label} hint={c.hint} error={error}>
        <Textarea aria-label={c.label} rows={4} placeholder={c.placeholder} disabled={!canEdit} value={text} onChange={(e) => setTyped(e.target.value)} />
      </Field>
      {canEdit ? <div><Button size="sm" disabled={typed === null || save.isPending} onClick={onSave}>Save rules</Button></div> : <p className="text-micro text-muted-foreground">Only an owner or admin changes these rules.</p>}
    </div>
  );
}
