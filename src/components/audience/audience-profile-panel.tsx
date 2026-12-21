"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { toastUnhandledApiError } from "@/lib/toast-errors";
import {
  audiencesApi,
  type CorrectableFieldSpec,
  type ProfileResponse,
} from "@/lib/api/audiences";
import {
  correctionBlockedReason,
  correctionIsNoop,
  dedupeLabels,
} from "@/lib/audience-profile-rules";
import {
  POSITIONING_FIELD_LABEL,
  basisLine,
  choicesFor,
  listedLabel,
  type Choice,
} from "@/lib/positioning-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RefreshCw, X } from "lucide-react";
import { MARKET_TYPE_LABEL } from "@/lib/market-type-labels";
import { useAuth } from "@/providers/auth-provider";
import { businessRows, groupRows, needsCount, needsYou, type BusinessRow, type NeedItem } from "@/lib/business-view";
import { readKept, writeKept } from "@/lib/business-kept";

/**
 * "Here's what we understand about your business" — the Audience Engine's
 * first user-facing surface, and the one that makes Phase 1 testable.
 *
 * WHY IT LOOKS LIKE THIS. The engine's whole claim is that it reads a business
 * before it proposes an audience. A panel that showed a tidy summary would be
 * indistinguishable from a black box guessing; what makes it a strategist is
 * that every line says WHERE it came from and can be told it is wrong. So:
 *
 *   - EVERY claim carries its evidence tier — a human typed it / we measured it
 *     / the model judged it — because the difference between those is the
 *     difference between confidence and a guess, and the user is the only one
 *     who can settle it.
 *   - CONFLICTS ARE SURFACED FIRST, not resolved. A business that says it sells
 *     to enterprises while its content addresses freelancers is the most
 *     interesting thing the engine noticed. Flattening it into one answer is
 *     the one thing this panel must never do.
 *   - `classified: false` says the deeper read is UNAVAILABLE. An empty ICP
 *     because the model call failed is not the finding "you have no ICP", and
 *     rendering the two the same way is how absence gets read as fact.
 *
 * ★THE CORRECTABLE FIELDS COME FROM THE SERVER. `correctableFields` carries the
 * field, its shape (one value vs a list), its length cap and any closed
 * vocabulary. Hardcoding that list here is how a client comes to offer a
 * control the server refuses — a dead control the user operates and nothing
 * happens — which is the exact failure mode this engine keeps finding in
 * itself.
 */

/** Human labels for the server's field ids. Anything the server sends that is
 *  not here still renders — under its raw id — because a missing label must
 *  never hide a control the server offers. */
const FIELD_LABEL: Record<string, string> = {
  "classification.industry": "Industry",
  "classification.subIndustry": "Sub-industry",
  "classification.marketType": "Who pays",
  "classification.lifecycleStage": "Stage",
  "classification.regionalPresence": "Where you operate",
  icp: "Who buys from you",
  personas: "The people inside them",
  painPoints: "Problems you solve",
  decisionMakers: "Who signs",
};

/** Editing state: one field at a time, so a half-finished correction can never
 *  be submitted alongside a finished one. */
type Editing = {
  spec: CorrectableFieldSpec;
  value: string;
  list: string[];
  /** PL-0: what the correction can be picked from (an enum's values, or the category's list of sub-categories and
   *  styles), and whether the merchant may type something the list lacks. Absent for a free-text field. */
  choices?: { choices: Choice[]; allowUnlisted: boolean };
  /** What the profile said when the editor opened — so a no-op save can be
   *  refused, and so the delta the log records is one the user actually made. */
  original: { value: string; list: string[] };
  /** The profile this snapshot came from. If the underlying profile moves —
   *  a refetch on window focus, a re-read, a business switch — the snapshot is
   *  stale and saving it would write values the user never saw. */
  profileVersion: number;
} | null;

/**
 * ★MOVED OUT OF `dashboard/ads/_components` (G2). It is not an ads screen: it
 * is what the platform understands about the CUSTOMER, and Content, Support and
 * Commerce all want to read it. Burying it under Ads is why nobody has ever
 * corrected one.
 *
 * `defaultOpen` exists because on its own page there is nothing else to look
 * at, and collapsing the only content behind a click is how a surface stays
 * unread. It defaults to collapsed so that any future caller embedding this
 * beside other things gets the old behaviour; the Ads hub now renders
 * `BusinessProfileSummary` instead.
 */
export function AudienceProfilePanel({ afterNeeds }: { afterNeeds?: React.ReactNode } = {}) {
  const queryClient = useQueryClient();
  const { business, org, orgs } = useAuth();
  const role = orgs?.find((o) => o._id === org?._id)?.role;
  // The correction routes are for editors and above; a viewer reads the page and is offered no control.
  const canEdit = role === "owner" || role === "admin" || role === "editor";
  // ★KEPT BELONGS TO A BUSINESS: the answer is stored with the id it was read for, so a switch reads the new business's own answers.
  const [keptState, setKeptState] = useState<{ id: string | undefined; set: Set<string> }>(() => ({ id: business?._id, set: readKept(business?._id) }));
  const kept = useMemo(() => (keptState.id === business?._id ? keptState.set : readKept(business?._id)), [keptState, business?._id]);
  const [editing, setEditing] = useState<Editing>(null);
  /** The control that opened the editor, so focus can go back to it on close.
   *  Without this the editor unmounts and focus falls to `<body>` — the
   *  keyboard user is dropped at the top of the document. */
  const openerRef = useRef<HTMLElement | null>(null);
  /** Set when the reconcile above closed an editor out from under the user. */
  const [closedByRefresh, setClosedByRefresh] = useState(false);
  const closeEditor = useCallback(() => {
    setEditing(null);
    openerRef.current?.focus();
  }, []);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["audience-profile"],
    queryFn: () => audiencesApi.getProfile(),
  });

  const profile = data?.profile ?? null;
  const specs = useMemo(() => data?.correctableFields ?? [], [data]);
  const specFor = (field: string) => specs.find((s) => s.field === field);

  const refresh = useMutation({
    mutationFn: () => audiencesApi.refreshProfile(),
    onSuccess: (res) => {
      // ★UPDATER FORM, so the specs come from whatever the cache already holds
      // rather than from this render's closure. If the initial GET had failed,
      // `specs` here is [] — and writing that back would leave the freshly
      // refreshed profile with no edit controls at all, which reads as "this
      // is not correctable" rather than "we lost the spec list".
      queryClient.setQueryData(
        ["audience-profile"],
        (old: Partial<ProfileResponse> | undefined) => ({
          ...old,
          profile: res.profile,
          correctableFields: old?.correctableFields ?? specs,
        }),
      );
      // The positioning block reads the api's own answer (words and tiers), so it is read again.
      void queryClient.invalidateQueries({ queryKey: ["audience-profile"] });
      // A re-read replaces the profile underneath any open editor, so the
      // snapshot in it describes a profile that no longer exists. Closing is
      // the honest move — saving it would write values the user never saw.
      setEditing(null);
      toast.success(
        res.classified
          ? "Refreshed what we understand about your business."
          : // NOT presented as a success with gaps: the deeper read genuinely
            // did not happen, and saying so is the difference between "you have
            // no ICP" and "we couldn't work one out just now".
            "Refreshed the facts we can measure. The deeper read wasn't available just now — try again later.",
      );
    },
    onError: (err) => toastUnhandledApiError(err, "refresh the business profile"),
  });

  const correct = useMutation({
    mutationFn: (corrections: Parameters<typeof audiencesApi.correctProfile>[0]) =>
      audiencesApi.correctProfile(corrections),
    onSuccess: (res) => {
      queryClient.setQueryData(
        ["audience-profile"],
        (old: Partial<ProfileResponse> | undefined) => ({
          ...old,
          profile: res.profile,
          correctableFields: old?.correctableFields ?? specs,
        }),
      );
      void queryClient.invalidateQueries({ queryKey: ["audience-profile"] });
      closeEditor();
      toast.success("Thanks — we'll use that from now on.");
      // The audience is built from this profile, so a correction changes what
      // the next campaign WOULD target.
      //
      // ★THE PROPOSAL, WHICH NOTHING HAS EVER INVALIDATED. `audience-proposal`
      // is the query that literally resolves this profile into targeting, and
      // it is cached for five minutes — so correcting Industry and returning to
      // the boost dialog inside that window shows, and boosts against, the
      // pre-correction audience. That is the failure this line was written for,
      // in the one query it never named.
      //
      // ★AND NOT THE CAMPAIGN LISTS. A first cut invalidated LinkedIn's; the
      // fix after that looped over the ads hub's channel registry — which is
      // documented as "what to invalidate after a CRON fires" and is a
      // different question, so it both missed this and dragged in
      // `content-hub-integrations`, a connection list a profile correction
      // cannot change. A campaign's stored provenance records what was chosen
      // at the time and does not move when the profile does; re-fetching it
      // would be work that changes nothing.
      void queryClient.invalidateQueries({ queryKey: ["audience-proposal"] });
    },
    onError: (err) => toastUnhandledApiError(err, "save that correction"),
  });

  const startEdit = (field: string, current: string | string[], opener?: HTMLElement | null, draftList?: string[]) => {
    openerRef.current = opener ?? null;
    setClosedByRefresh(false);
    const spec = specFor(field);
    if (!spec || !profile) return;
    const original = {
      value: typeof current === "string" ? current : "",
      list: Array.isArray(current) ? current : [],
    };
    const choices = choicesFor(spec, data?.positioningOptions ?? null, profile.classification.subIndustry?.value) ?? undefined;
    // `draftList` opens the editor on a list that already carries a suggested addition, while `original` stays what is stored (so Save is a real change)
    setEditing({ spec, ...original, ...(draftList ? { list: draftList } : {}), ...(choices ? { choices } : {}), original, profileVersion: profile.profileVersion });
  };

  const submitEdit = () => {
    if (!editing) return;
    const { spec } = editing;
    // ★A NO-OP SAVE IS NOT HARMLESS. Every entry a list correction names is
    // rewritten as `stated / user_correction`, so opening the editor, changing
    // nothing and pressing Save would turn inferred claims into "You told us"
    // ones the user never made — and append a null delta to the log. The
    // server cannot tell the difference; only this can.
    if (correctionIsNoop(spec, editing.original, { value: editing.value, list: editing.list })) {
      // Said out loud. Closing silently is indistinguishable from Cancel, and
      // the list hint invites exactly this on an already-empty list — a user
      // who follows it would believe they made a statement they did not.
      toast.info("That's what we already have — nothing to save.");
      closeEditor();
      return;
    }
    // Every limit the server enforces, checked here first — with the server's
    // own numbers, which arrived in the spec. A user should never learn a
    // limit by being refused.
    const blocked = correctionBlockedReason(spec, { value: editing.value, list: editing.list });
    if (blocked) {
      toast.error(blocked);
      return;
    }
    if (spec.shape === "list") {
      // Deduped exactly as the server dedupes, so the correction log and the
      // field it produces cannot disagree.
      correct.mutate([{ field: spec.field, toList: dedupeLabels(editing.list) }]);
      return;
    }
    correct.mutate([{ field: spec.field, to: editing.value.trim() }]);
  };

  // ★THE SNAPSHOT IS RECONCILED, not trusted. react-query refetches on window
  // focus and `switchBusiness` clears the whole cache without unmounting this
  // panel, so the profile can move or vanish under an open editor. Saving then
  // writes a list the user never saw — and after a business switch, writes
  // business A's ICP onto business B, the wrong-business class of bug the
  // server is business-scoped to prevent.
  //
  // TWO DIFFERENT CHECKS, because they catch different things and only one of
  // them is the version. `!profile` is what catches the business switch — two
  // businesses are both `profileVersion: 1` far more often than not, since only
  // a re-read increments it. The version catches a re-read from another tab.
  // (A correction from another tab moves neither: PATCH does not bump the
  // version. That case is not covered, and saying so is better than implying
  // it is.)
  //
  // DURING RENDER, which is React's sanctioned "adjust state when the input
  // changes" pattern — same component, conditional, and it converges because
  // `editing` becomes null. An effect would be the obvious alternative and is
  // lint-forbidden here for good reason: it would render one frame with a stale
  // editor still on screen. The cost is that a toast cannot fire from render,
  // so the explanation is a NOTICE instead — closing silently is what the last
  // version did, and it is indistinguishable from the editor never having
  // opened.
  if (editing && (!profile || profile.profileVersion !== editing.profileVersion)) {
    setEditing(null);
    setClosedByRefresh(Boolean(profile));
  }

  // ★THE SLOT IS ON EVERY PAGE STATE: "Your kind of business" is not a fact of the profile, so a slow or failed read must not take it away.
  if (isLoading) {
    return (
      <div className="space-y-4">
        <div role="status" aria-busy="true" aria-label="Loading what we know">
          <Card>
            <CardContent className="space-y-2 py-4">
              <Skeleton className="h-4 w-64" />
              <Skeleton className="h-3 w-full max-w-md" />
            </CardContent>
          </Card>
        </div>
        {afterNeeds}
      </div>
    );
  }

  // A failed READ is not "no profile" — offering the build button here would
  // invite a user to rebuild something that may already exist.
  // `isError && !data`: a BACKGROUND refetch failure must not throw away a
  // perfectly good cached profile. Replacing it with an error card would hide
  // the user's own data because a refresh blinked.
  if (isError && !data) {
    return (
      <div className="space-y-4">
        <Card>
          <CardContent role="alert" className="flex flex-wrap items-center gap-3 py-4 text-sm">
            <span className="min-w-0 flex-1"><b className="font-medium">We couldn&apos;t read your business.</b> Nothing was changed.</span>
            <Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button>
          </CardContent>
        </Card>
        {afterNeeds}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div>
            <div className="text-sm font-medium">Peakhour hasn&apos;t read your business yet</div>
            <p className="text-sm text-muted-foreground">It looks at your store, website and posts.</p>
          </div>
          {canEdit ? (
            <Button onClick={() => refresh.mutate()} disabled={refresh.isPending}>
              {refresh.isPending ? "Reading…" : "Read my business"} <span className="ml-1 opacity-80">· free</span>
            </Button>
          ) : null}
        </CardContent>
      </Card>
      {afterNeeds}
      </div>
    );
  }

  // ★"NOTHING HERE YET" vs "WE COULDN'T WORK IT OUT" — the same empty list, two completely different facts. `GET /profile` does not return the
  // refresh route's `classified` flag, but the profile records which classifier produced it, and its absence means the deeper read never succeeded.
  const classified = Boolean(profile.skillVersions?.understand_business_for_ads);
  const correctable = new Set(specs.map((x) => x.field));
  const rows = businessRows(profile, data?.positioning, (field) => {
    const c = profile.classification;
    if (field === "classification.buyingPattern" && data?.positioning?.buyingPattern?.tier === "observed") return basisLine(field, c.buyingPattern?.basis);
    if (field === "classification.priceTier") return basisLine(field, c.priceTier?.basis);
    return undefined;
  });
  const needs = needsYou(profile, rows, correctable, kept);
  const keep = (key: string) => {
    const next = new Set(kept).add(key);
    setKeptState({ id: business?._id, set: next });
    writeKept(business?._id, next);
  };
  const act = (item: NeedItem, e: HTMLElement) => {
    const row = rows.find((r) => r.field === item.field);
    // ★"ADD THEM" OPENS THE EDITOR ON THE LIST WITH THE NEW ENTRIES ADDED, never saves it in one press: a list correction restamps every entry
    // it names as "You told us", so an unreviewed one-press add would turn the guesses already listed into claims the person never made.
    if (item.addList) {
      startEdit(item.field, row?.current ?? [], e, dedupeLabels(item.addList));
      return;
    }
    if (!item.observed) return;
    // The same checks as the editor's Save, with the server's own limits, so a limit is never learned by being refused.
    const spec = specFor(item.field);
    const draft = { value: item.observed, list: [] as string[] };
    if (spec) {
      if (correctionIsNoop(spec, { value: typeof row?.current === "string" ? row.current : "", list: [] }, draft)) {
        toast.info("That's what we already have — nothing to save.");
        return;
      }
      const blocked = correctionBlockedReason(spec, draft);
      if (blocked) {
        toast.error(blocked);
        return;
      }
    }
    correct.mutate([{ field: item.field, to: item.observed }]);
  };
  const busy = refresh.isPending || correct.isPending;
  const sell = groupRows(rows, "sell");
  const buys = groupRows(rows, "buys");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{profile.status === "building" ? "Reading…" : ""}</p>
        {canEdit ? (
          <Button variant="outline" onClick={() => refresh.mutate()} disabled={busy}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refresh.isPending ? "animate-spin" : ""}`} aria-hidden />
            {refresh.isPending ? "Reading…" : "Read my business again"} <span className="ml-1 text-muted-foreground">· free</span>
          </Button>
        ) : null}
      </div>

      {refresh.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive-on-tint">
          <span className="min-w-0 flex-1"><b className="font-semibold">We couldn&apos;t read your business.</b> What you see is the last good answer.</span>
          <Button size="sm" variant="outline" onClick={() => refresh.mutate()}>Try again</Button>
        </div>
      ) : null}
      {closedByRefresh && (
        <p role="status" className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
          <b className="font-medium">This changed while you were editing.</b> We closed your edit so nothing is overwritten. Open it again to see the new answer.
        </p>
      )}
      {!classified && (
        <p role="note" className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
          <b className="font-medium">The closer read isn&apos;t available right now.</b> Style, price level and shopper details may be missing. The rest is up to date.
        </p>
      )}

      {needs.length > 0 ? (
        <section aria-labelledby="biz-needs-h" className="rounded-lg border bg-card">
          <div className="flex items-baseline justify-between gap-2 px-4 py-3">
            <h2 id="biz-needs-h" className="text-sm font-semibold">Needs you</h2>
            <span className="text-xs text-muted-foreground">{needsCount(needs)}</span>
          </div>
          {needs.map((n) => (
            <div key={n.key} className="flex flex-wrap items-center gap-3 border-t px-4 py-3">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-sm">{n.kind === "clash" ? "?" : "+"}</span>
              <span className="min-w-0 flex-1 basis-60">
                <b className="block text-sm font-medium">{n.question}</b>
                <span className="text-xs text-muted-foreground">{n.detail}</span>
              </span>
              {canEdit && n.kind === "clash" && !n.readOnly ? (
                <span className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={busy} onClick={(e) => act(n, e.currentTarget)}>{n.addList ? "Add them" : `Change to ${n.observedLabel ?? n.observed}`}</Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => keep(n.key)}>{n.addList ? "Leave as is" : `Keep ${n.statedLabel ?? n.stated}`}</Button>
                </span>
              ) : canEdit && n.kind === "gap" && correctable.has(n.field) ? (
                <Button size="sm" variant="outline" onClick={(e) => startEdit(n.field, rows.find((r) => r.field === n.field)?.current ?? "", e.currentTarget)}>Add</Button>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      {afterNeeds}

      {editing && (
        <Card>
          <CardContent className="pt-4">
            <CorrectionEditor key={editing.spec.field} editing={editing} setEditing={setEditing} onClose={closeEditor} onSubmit={submitEdit} pending={correct.isPending} />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="biz-sell-h" className="rounded-lg border bg-card p-4">
          <h2 id="biz-sell-h" className="text-sm font-semibold">What you sell</h2>
          <div className="divide-y">{sell.map((r) => <FactRow key={r.field} row={r} canEdit={canEdit} correctable={correctable} onCorrect={startEdit} />)}</div>
        </section>
        <section aria-labelledby="biz-buys-h" className="rounded-lg border bg-card p-4">
          <h2 id="biz-buys-h" className="text-sm font-semibold">Who buys from you</h2>
          <div className="divide-y">{buys.map((r) => <FactRow key={r.field} row={r} canEdit={canEdit} correctable={correctable} onCorrect={startEdit} />)}</div>
        </section>
      </div>
      <p className="text-xs text-muted-foreground">
        When you correct something, it shows as “You told us”. If your content later disagrees, we ask you instead of changing it.
        {profile.corrections.length > 0 ? ` ${profile.corrections.length} recent correction${profile.corrections.length === 1 ? "" : "s"} from you.` : ""}
      </p>
    </div>
  );
}

/**
 * ★MODULE LEVEL ON PURPOSE. Defined inside the panel it was a NEW component type every render, so each re-render remounted every row and the
 * Correct button focus is returned to (`openerRef`) was a detached node: a keyboard user was dropped at the top of the page on close.
 */
function FactRow({ row, canEdit, correctable, onCorrect }: { row: BusinessRow; canEdit: boolean; correctable: ReadonlySet<string>; onCorrect: (field: string, current: string | string[], opener: HTMLElement) => void }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{row.label}</div>
        <div className={row.text ? "text-sm" : "text-sm italic text-muted-foreground"}>{row.text || "Not known yet"}</div>
        {row.source ? <div className="text-xs text-muted-foreground">{row.source}</div> : null}
        {row.basis ? <div className="text-xs text-muted-foreground">{row.basis}</div> : null}
        {row.evidence ? <div className="text-xs text-muted-foreground">{row.evidence}</div> : null}
      </div>
      {canEdit && correctable.has(row.field) ? (
        <Button variant="ghost" size="sm" className="h-7 shrink-0 px-2" onClick={(e) => onCorrect(row.field, row.current, e.currentTarget)} aria-label={`Correct ${row.label}`}>
          Correct
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The correction editor. One field at a time.
 *
 * ★IT RENDERS FROM THE SPEC. Shape decides scalar-vs-list, `values` decides
 * whether it is a select, `maxLength`/`maxItems` are enforced here so the user
 * hits a disabled button rather than a 400 they will read as "my answer was
 * wrong". Every one of those came from the server, so this control cannot
 * offer something the server refuses.
 */
function CorrectionEditor({
  editing,
  setEditing,
  onClose,
  onSubmit,
  pending,
}: {
  editing: NonNullable<Editing>;
  setEditing: (e: Editing) => void;
  /** Closes AND returns focus to the control that opened it — the editor
   *  unmounts, so without this a keyboard user is dropped at `<body>`. */
  onClose: () => void;
  onSubmit: () => void;
  pending: boolean;
}) {
  const { spec, value, list } = editing;
  const [draft, setDraft] = useState("");
  // What was typed into "not in the list", kept apart from the value so typing a word that equals a slug does not
  // clear the box under the cursor.
  const [typed, setTyped] = useState(editing.choices?.choices.some((ch) => ch.value === editing.value) ? "" : editing.value);
  const inputId = useId();
  const hintId = useId();
  const reasonId = useId();
  const firstFieldRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  // ★FOCUS MOVES TO THE EDITOR. It renders BELOW the collapsible while focus
  // stays on the pencil that opened it, so to a keyboard or screen-reader user
  // the pencil appeared to do nothing at all. The component is keyed by field,
  // so this fires once per open rather than on every keystroke.
  useEffect(() => {
    firstFieldRef.current?.focus();
  }, []);
  const label = POSITIONING_FIELD_LABEL[spec.field] ?? FIELD_LABEL[spec.field] ?? spec.field;
  const choiceList = editing.choices?.choices;
  const allowUnlisted = editing.choices?.allowUnlisted ?? false;
  // Deduped, matching the rule Save uses. Counting raw entries meant Add was
  // disabled while Save was enabled on the same screen, at 21 raw / 20 unique.
  const atItemCap = spec.maxItems !== undefined && dedupeLabels(list).length >= spec.maxItems;
  const draftTooLong = draft.trim().length > spec.maxLength;
  const blockedReason = correctionBlockedReason(spec, { value, list });

  const addDraft = () => {
    const v = draft.trim();
    if (!v || draftTooLong || atItemCap) return;
    // Case-insensitive, because the server dedupes that way and a log that
    // disagrees with the field it produced teaches the engine the wrong thing.
    if (list.some((x) => x.toLowerCase() === v.toLowerCase())) {
      setDraft("");
      return;
    }
    setEditing({ ...editing, list: [...list, v] });
    setDraft("");
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={inputId} className="text-sm font-medium">
          Correct: {label}
        </Label>
        <Button
          variant="ghost"
          size="sm"
          onClick={onClose}
          disabled={pending}
          aria-label="Cancel"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {spec.shape === "list" ? (
        <div className="space-y-2">
          {choiceList && (
            // PL-0: pick from the list. Pressing a choice adds or removes it; what is picked shows below.
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Choose ${label}`}>
              {choiceList.map((ch) => {
                const picked = list.some((x) => x.toLowerCase() === ch.value.toLowerCase());
                return (
                  <Button
                    key={ch.value}
                    type="button"
                    size="sm"
                    variant={picked ? "default" : "outline"}
                    aria-pressed={picked}
                    disabled={!picked && atItemCap}
                    onClick={() =>
                      setEditing({
                        ...editing,
                        list: picked ? list.filter((x) => x.toLowerCase() !== ch.value.toLowerCase()) : [...list, ch.value],
                      })
                    }
                  >
                    {ch.label}
                  </Button>
                );
              })}
            </div>
          )}
          <ul className="flex flex-wrap gap-1.5">
            {list.map((item, i) => (
              <li key={`${item}-${i}`}>
                <Badge variant="secondary" className="gap-1 py-1 pr-1">
                  <span className="max-w-[28rem] truncate">{listedLabel(choiceList, item)}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${item}`}
                    className="rounded-sm p-0.5 hover:bg-muted"
                    onClick={() =>
                      setEditing({ ...editing, list: list.filter((_, j) => j !== i) })
                    }
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              </li>
            ))}
          </ul>
          {(!choiceList || allowUnlisted) && (
          <div className="flex gap-2">
            {spec.maxLength > 300 ? (
              <Textarea
                id={inputId}
                ref={firstFieldRef as React.RefObject<HTMLTextAreaElement>}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Add — up to ${spec.maxLength} characters`}
                aria-describedby={blockedReason ? `${hintId} ${reasonId}` : hintId}
                rows={2}
                className="text-sm"
              />
            ) : (
              <Input
                id={inputId}
                ref={firstFieldRef as React.RefObject<HTMLInputElement>}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-describedby={blockedReason ? `${hintId} ${reasonId}` : hintId}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addDraft();
                  }
                }}
                placeholder={allowUnlisted ? "Not in the list? Type it" : "Add"}
              />
            )}
            <Button variant="outline" onClick={addDraft} disabled={!draft.trim() || draftTooLong || atItemCap}>
              Add
            </Button>
          </div>
          )}
          <p id={hintId} className="text-xs text-muted-foreground">
            {draftTooLong
              ? `Too long — keep each one under ${spec.maxLength} characters.`
              : atItemCap
                ? `That's the maximum of ${spec.maxItems}.`
                : list.length > 0
                  ? // The clear case, said plainly: an empty list is a real
                    // answer, not a way of cancelling.
                    "Remove everything and save to tell us none of these apply."
                  : // …and NOT offered when the list is already empty, where
                    // following it would send nothing and leave the user
                    // believing they had made a statement.
                    "Add what we've missed."}
          </p>
        </div>
      ) : choiceList ? (
        <div className="space-y-2">
          <Select
            value={choiceList.some((ch) => ch.value === value) ? value : ""}
            onValueChange={(v) => {
              setTyped("");
              setEditing({ ...editing, value: v });
            }}
          >
            <SelectTrigger
              id={inputId}
              ref={firstFieldRef as unknown as React.RefObject<HTMLButtonElement>}
              aria-label={`Correct ${label}`}
              aria-describedby={blockedReason ? reasonId : undefined}
            >
              <SelectValue placeholder="Choose" />
            </SelectTrigger>
            <SelectContent>
              {choiceList.map((ch) => (
                <SelectItem key={ch.value} value={ch.value}>
                  {ch.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {allowUnlisted && (
            <Input
              aria-label={`${label}: not in the list? Type it`}
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setEditing({ ...editing, value: e.target.value });
              }}
              placeholder="Not in the list? Type it"
            />
          )}
        </div>
      ) : spec.values ? (
        <Select value={value} onValueChange={(v) => setEditing({ ...editing, value: v })}>
          <SelectTrigger
            id={inputId}
            // The market-type editor is the one branch with no text input, so
            // without a ref here the pencil still did nothing for a keyboard
            // user — the a11y fix covered eight of the nine fields.
            ref={firstFieldRef as unknown as React.RefObject<HTMLButtonElement>}
            aria-label={`Correct ${label}`}
            aria-describedby={blockedReason ? reasonId : undefined}
          >
            <SelectValue placeholder="Choose" />
          </SelectTrigger>
          <SelectContent>
            {spec.values.map((v) => (
              <SelectItem key={v} value={v}>
                {MARKET_TYPE_LABEL[v] ?? v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <div className="space-y-1">
          <Input
            id={inputId}
            ref={firstFieldRef as React.RefObject<HTMLInputElement>}
            value={value}
            onChange={(e) => setEditing({ ...editing, value: e.target.value })}
            placeholder={
              spec.csv === "iso2" ? "Two-letter country codes, e.g. IN, SG, AE" : "Your answer"
            }
            // Every reason the value is unusable, not only the length one —
            // a malformed country list was silently valid to assistive tech.
            aria-invalid={blockedReason !== undefined}
            // Only what actually exists: the hint renders for the ISO-2 field
            // alone, and pointing at a missing id is worse than pointing at
            // nothing. The blocked reason is included because a live region's
            // INITIAL content is not announced — and a scalar editor opened on
            // an absent claim is blocked from the first frame.
            aria-describedby={
              [spec.csv === "iso2" ? hintId : null, blockedReason ? reasonId : null]
                .filter(Boolean)
                .join(" ") || undefined
            }
          />
          {spec.csv === "iso2" && (
            <p id={hintId} className="text-xs text-muted-foreground">
              Country codes only{spec.maxCount ? `, up to ${spec.maxCount}` : ""} — this is what we
              target, so it decides where your budget goes.
            </p>
          )}
        </div>
      )}

      {/* The reason is SHOWN, not only used to disable. A disabled button with
          no explanation is a dead end the user cannot reason about — and the
          numbers in it are the server's own, so this is what the server would
          have said. `aria-live` because it appears in response to typing. */}
      {blockedReason && (
        <p id={reasonId} className="text-xs text-destructive" aria-live="polite">
          {blockedReason}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button
          onClick={onSubmit}
          disabled={pending || blockedReason !== undefined}
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
